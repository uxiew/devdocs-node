import path from 'node:path';
import { prepareContainedDirectory, validateRelativePath } from '../storage/safe-path.js';
import { createFailedRunReport } from './run-result.js';
import { createBatchDocRunSummary } from './run-summary.js';
import type {
  CrawlObserver,
  DocDefinition,
  Logger,
  RunReport,
  StructuredContentOptions
} from '../domain/contracts.js';
import { FileSystemCacheStore } from '../fetcher/cache-store.js';
import { HttpFetcher } from '../fetcher/http-fetcher.js';
import { ResilientFetcher } from '../fetcher/resilient-fetcher.js';
import { runDoc } from './run-doc.js';
import { FileArtifactWriter } from '../storage/file-artifact-writer.js';
import { createConsoleLogger } from './run-doc.js';
import { type BatchRunReport, writeBatchRunReport } from './batch-report.js';

/**
 * @description 批量运行配置。
 */
export interface RunDocsOptions {
  docs: DocDefinition[];
  outputDir: string;
  logger?: Logger;
  observer?: CrawlObserver;
  maxPageConcurrency?: number;
  maxDocConcurrency?: number;
  cacheMaxAgeMs?: number;
  reportFile?: string;
  structured?: StructuredContentOptions;
}

/**
 * @description 执行单个文档抓取。
 * @param doc 文档定义。
 * @param outputDir 输出目录。
 * @param logger 日志实现。
 * @param maxPageConcurrency 页面级并发数。
 * @returns 单个文档运行报告。
 */
async function runSingleDoc(
  doc: DocDefinition,
  outputDir: string,
  logger: Logger,
  observer?: CrawlObserver,
  maxPageConcurrency?: number,
  cacheMaxAgeMs?: number,
  structured?: StructuredContentOptions
): Promise<RunReport> {
  const startedAt = new Date().toISOString();

  try {
    validateRelativePath(doc.id, false);
    const cacheDir = await prepareContainedDirectory(outputDir, `.cache/${doc.id}`);
    return await runDoc({
      doc,
      validateExpectations: true,
      fetcher: new ResilientFetcher(new HttpFetcher(), {
        cacheStore: new FileSystemCacheStore(cacheDir),
        cacheMaxAgeMs: cacheMaxAgeMs ?? 1000 * 60 * 60,
        retries: 2,
        retryDelayMs: 200
      }),
      writer: new FileArtifactWriter(outputDir),
      logger,
      observer,
      maxConcurrency: maxPageConcurrency,
      structured
    });
  } catch (error: unknown) {
    logger.warn('doc run failed', {
      docId: doc.id,
      error: error instanceof Error ? error.message : String(error)
    });
    return createFailedRunReport(doc, startedAt, error);
  }
}

/**
 * @description 依次运行多个文档抓取任务，并聚合报告。
 * @param options 批量运行配置。
 * @returns 聚合后的批量报告。
 */
export async function runDocs(options: RunDocsOptions): Promise<BatchRunReport> {
  const logger = options.logger ?? createConsoleLogger();
  const startedAt = new Date().toISOString();
  const outputDir = path.resolve(options.outputDir);
  const reports: RunReport[] = new Array(options.docs.length);
  const workerCount = Math.max(
    1,
    Math.min(options.maxDocConcurrency ?? 1, options.docs.length || 1)
  );
  let cursor = 0;

  /**
   * @description 批量 worker，按索引消费文档列表并保持结果有序。
   */
  async function worker(): Promise<void> {
    while (cursor < options.docs.length) {
      const currentIndex = cursor;
      cursor += 1;
      reports[currentIndex] = await runSingleDoc(
        options.docs[currentIndex],
        outputDir,
        logger,
        options.observer,
        options.maxPageConcurrency,
        options.cacheMaxAgeMs,
        options.structured
      );
    }
  }

  await Promise.all(Array.from({ length: workerCount }, async () => worker()));

  const failedDocIds = reports
    .filter((report) => report.failureCount > 0)
    .map((report) => report.docId);
  const batchReport: BatchRunReport = {
    startedAt,
    finishedAt: new Date().toISOString(),
    docIds: options.docs.map((doc) => doc.id),
    failedDocIds,
    docCount: reports.length,
    successDocCount: reports.filter((report) => report.failureCount === 0).length,
    failedDocCount: failedDocIds.length,
    totalVisitedCount: reports.reduce((sum, report) => sum + report.visitedCount, 0),
    totalPageCount: reports.reduce((sum, report) => sum + report.pageCount, 0),
    totalFailureCount: reports.reduce((sum, report) => sum + report.failureCount, 0),
    docs: reports
  };

  const summary = await createBatchDocRunSummary(batchReport, options.docs, outputDir);
  batchReport.failedDocIds = summary.failedDocIds;
  batchReport.failedDocCount = summary.failedDocCount;
  batchReport.successDocCount = summary.successDocCount;
  await writeBatchRunReport(batchReport, outputDir, options.reportFile);
  return batchReport;
}
