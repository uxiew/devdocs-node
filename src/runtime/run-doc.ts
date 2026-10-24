import type {
  ArtifactWriter,
  CrawlObserver,
  Fetcher,
  Logger,
  RunReport,
  StructuredContentOptions
} from '../domain/contracts.js';
import type { DocDefinition } from '../domain/contracts.js';
import { CrawlRunner } from './crawl-runner.js';
import { isRunSuccessful } from './run-result.js';
import { validateDocRunSummary } from './run-summary.js';

/**
 * @description 单次运行参数。
 */
export interface RunDocOptions {
  doc: DocDefinition;
  fetcher: Fetcher;
  writer: ArtifactWriter;
  logger?: Logger;
  observer?: CrawlObserver;
  maxConcurrency?: number;
  structured?: StructuredContentOptions;
  /** 保持库调用默认行为；CLI/批量运行显式启用，在提交前检查质量基线。 */
  validateExpectations?: boolean;
}

/**
 * @description 创建默认控制台日志器。
 * @returns 日志实现。
 */
export function createConsoleLogger(): Logger {
  return {
    /**
     * @description 输出普通日志。
     * @param message 日志文本。
     * @param metadata 附加元数据。
     */
    info(message: string, metadata?: Record<string, unknown>): void {
      console.info(message, metadata ?? {});
    },
    /**
     * @description 输出警告日志。
     * @param message 日志文本。
     * @param metadata 附加元数据。
     */
    warn(message: string, metadata?: Record<string, unknown>): void {
      console.warn(message, metadata ?? {});
    }
  };
}

/**
 * @description 执行单个文档的抓取与产物输出。
 * @param options 运行参数。
 * @returns 运行报告。
 */
export async function runDoc(options: RunDocOptions): Promise<RunReport> {
  const session = await options.writer.beginRun?.(options.doc.id);
  try {
    const runner = new CrawlRunner({
      ...options,
      writer: session?.writer ?? options.writer,
      logger: options.logger ?? createConsoleLogger()
    });
    const report = await runner.run();
    if (!session) return report;
    let accepted = isRunSuccessful(report);
    if (options.validateExpectations && options.doc.runExpectations && report.content) {
      const validation = validateDocRunSummary({
        ...report.content, docId: report.docId, outputDir: '', ok: accepted,
        pageCount: report.pageCount, failureCount: report.failureCount,
        skippedCount: report.skippedCount, failures: report.failures
      }, options.doc.runExpectations);
      accepted &&= validation.ok;
    }
    if (!accepted) {
      await session.rollback();
      return { ...report, outputPaths: [], build: { id: session.id, status: 'discarded' } };
    }
    const outputPaths = report.outputPaths.map(target => session.publishedPath?.(target) ?? target);
    await session.commit();
    return { ...report, outputPaths, build: { id: session.id, status: 'committed' } };
  } catch (error) {
    try { await session?.rollback(); }
    catch (rollbackError) { throw new AggregateError([error, rollbackError], 'Snapshot rollback failed'); }
    throw error;
  }
}
