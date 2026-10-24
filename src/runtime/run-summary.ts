import path from 'node:path';
import { summarizeEntryTypes } from './entry-summary.js';
export { summarizeEntryTypes } from './entry-summary.js';
import { withCatalogLock } from '../storage/snapshots/lock.js';
import { readCommittedSnapshot } from '../storage/snapshots/receipt.js';
import { isRunSuccessful } from './run-result.js';
import { readManifest } from '../storage/read-manifest.js';
import { readDocMeta } from '../storage/docs-manifest.js';
import { isSearchIndex, readOptionalArtifact } from '../storage/artifact-json.js';
import { validateRelativePath } from '../storage/safe-path.js';
import type {
  DocDefinition,
  DocRunExpectations,
  RunReport
} from '../domain/contracts.js';
import type { BatchRunReport } from './batch-report.js';

/**
 * @description 单条运行基线校验结果。
 */
export interface DocRunExpectationCheck {
  name: string;
  ok: boolean;
  actual: unknown;
  expected: unknown;
}

/**
 * @description 单文档抓取后的紧凑摘要，用于快速判断 scraper 是否真实可用。
 */
export interface DocRunSummary {
  docId: string;
  outputDir: string;
  ok: boolean;
  pageCount: number;
  entryCount: number;
  failureCount: number;
  skippedCount: number;
  version?: string;
  attribution?: string;
  types: Record<string, number>;
  paths: string[];
  failures: RunReport['failures'];
  validation?: {
    ok: boolean;
    checks: DocRunExpectationCheck[];
  };
}

/**
 * @description 批量抓取中的单文档紧凑摘要。
 * 批量压测时避免输出上千条路径；完整路径仍可通过单文档 `docs:run --summary` 获取。
 */
export type BatchDocRunItemSummary = Omit<DocRunSummary, 'paths'> & {
  pathCount: number;
  samplePaths: string[];
};

/**
 * @description 批量抓取后的紧凑摘要，适合压测多文档时快速定位失败与质量基线漂移。
 */
export interface BatchDocRunSummary {
  docIds: string[];
  ok: boolean;
  docCount: number;
  successDocCount: number;
  failedDocCount: number;
  failedDocIds: string[];
  totalPageCount: number;
  totalEntryCount: number;
  totalFailureCount: number;
  docs: BatchDocRunItemSummary[];
}

/**
 * @description 校验运行摘要是否满足文档定义的轻量质量基线。
 * @param summary 单文档运行摘要。
 * @param expectations 质量基线。
 * @returns 校验结果。
 */
export function validateDocRunSummary(
  summary: Omit<DocRunSummary, 'validation'>,
  expectations: DocRunExpectations
): NonNullable<DocRunSummary['validation']> {
  const checks: DocRunExpectationCheck[] = [];

  if (expectations.minPageCount !== undefined) {
    checks.push({
      name: 'minPageCount',
      ok: summary.pageCount >= expectations.minPageCount,
      actual: summary.pageCount,
      expected: expectations.minPageCount
    });
  }

  if (expectations.minEntryCount !== undefined) {
    checks.push({
      name: 'minEntryCount',
      ok: summary.entryCount >= expectations.minEntryCount,
      actual: summary.entryCount,
      expected: expectations.minEntryCount
    });
  }

  for (const requiredPath of expectations.requiredPaths ?? []) {
    checks.push({
      name: `requiredPath:${requiredPath}`,
      ok: summary.paths.includes(requiredPath),
      actual: summary.paths.includes(requiredPath),
      expected: true
    });
  }

  for (const requiredType of expectations.requiredTypes ?? []) {
    checks.push({
      name: `requiredType:${requiredType}`,
      ok: summary.types[requiredType] !== undefined,
      actual: summary.types[requiredType] ?? 0,
      expected: '> 0'
    });
  }

  for (const text of expectations.requiredAttributionIncludes ?? []) {
    checks.push({
      name: `requiredAttribution:${text}`,
      ok: summary.attribution?.includes(text) ?? false,
      actual: summary.attribution ?? null,
      expected: `includes ${text}`
    });
  }

  return {
    ok: checks.every((check) => check.ok),
    checks
  };
}

/**
 * @description 从已落盘产物和运行报告生成紧凑摘要。
 * @param report 抓取运行报告。
 * @param outputDir 文档输出根目录。
 * @param expectations 可选质量基线。
 * @returns 单文档运行摘要。
 */
export async function createDocRunSummary(
  report: RunReport,
  outputDir: string,
  expectations?: DocRunExpectations
): Promise<DocRunSummary> {
  if (report.build?.status === 'discarded' && report.content) {
    const summary: Omit<DocRunSummary, 'validation'> = {
      ...report.content, docId: report.docId, outputDir: path.join(outputDir, report.docId),
      ok: false, pageCount: report.pageCount, failureCount: report.failureCount,
      skippedCount: report.skippedCount, failures: report.failures
    };
    return { ...summary, validation: expectations ? validateDocRunSummary(summary, expectations) : undefined };
  }
  try {
    return await withCatalogLock(outputDir, async () => {
      const docDir = path.join(outputDir, report.docId);
      validateRelativePath(report.docId, false);
      if (report.build) {
        const snapshot = await readCommittedSnapshot(outputDir, report.docId);
        if (!snapshot || snapshot.buildId !== report.build.id) throw new Error('Snapshot does not match this run');
      }
      const [entries, manifest, meta] = await Promise.all([
        readOptionalArtifact(outputDir, `${report.docId}/index.json`, isSearchIndex),
        readManifest(outputDir, report.docId),
        readDocMeta(outputDir, report.docId)
      ]);
      if (!entries || !manifest || !meta) throw new Error('Missing summary artifacts');
      if (manifest.id !== report.docId || manifest.pageCount !== report.pageCount || manifest.entryCount !== entries.length) {
        throw new Error('Summary artifacts do not match this run');
      }
      const summary: Omit<DocRunSummary, 'validation'> = {
        docId: report.docId,
        outputDir: docDir,
        ok: isRunSuccessful(report),
        pageCount: report.pageCount,
        entryCount: entries.length,
        failureCount: report.failureCount,
        skippedCount: report.skippedCount,
        version: manifest.version,
        attribution: meta.attribution ?? manifest.attribution,
        types: summarizeEntryTypes(entries),
        paths: entries.map((entry) => entry.path).sort((left, right) => left.localeCompare(right)),
        failures: report.failures
      };

      const validation = expectations ? validateDocRunSummary(summary, expectations) : undefined;
      return {
        ...summary,
        ok: summary.ok && validation?.ok !== false,
        validation
      };
    });
  } catch (error: unknown) {
    return createFallbackDocRunSummary(report, outputDir, expectations, error);
  }
}

/**
 * @description 在单个文档未能写出完整产物时创建兜底摘要。
 * @param report 单文档运行报告。
 * @param outputDir 文档输出根目录。
 * @param expectations 可选质量基线。
 * @param error 读取产物时捕获到的错误。
 * @returns 兜底单文档摘要。
 */
function createFallbackDocRunSummary(
  report: RunReport,
  outputDir: string,
  expectations: DocRunExpectations | undefined,
  error: unknown
): DocRunSummary {
  const message = error instanceof Error ? error.message : String(error);
  const summary: Omit<DocRunSummary, 'validation'> = {
    docId: report.docId,
    outputDir: path.join(outputDir, report.docId),
    ok: false,
    pageCount: report.pageCount,
    entryCount: 0,
    failureCount: Math.max(report.failureCount, 1),
    skippedCount: report.skippedCount,
    types: {},
    paths: [],
    failures: [
      ...report.failures,
      {
        url: report.docId,
        message: `Unable to read summary artifacts: ${message}`
      }
    ]
  };

  return {
    ...summary,
    validation: expectations ? validateDocRunSummary(summary, expectations) : undefined
  };
}

/**
 * @description 压缩单文档摘要，避免批量压测输出完整路径列表。
 * @param summary 单文档完整摘要。
 * @returns 批量输出使用的紧凑摘要。
 */
function compactDocRunSummary(summary: DocRunSummary): BatchDocRunItemSummary {
  const { paths, ...rest } = summary;

  return {
    ...rest,
    pathCount: paths.length,
    samplePaths: paths.slice(0, 20)
  };
}

/**
 * @description 从批量运行报告生成紧凑摘要，并对每个文档执行 runExpectations 校验。
 * @param report 批量抓取报告。
 * @param docs 本次批量运行对应的文档定义。
 * @param outputDir 文档输出根目录。
 * @returns 批量紧凑摘要。
 */
export async function createBatchDocRunSummary(
  report: BatchRunReport,
  docs: DocDefinition[],
  outputDir: string
): Promise<BatchDocRunSummary> {
  const expectationsByDocId = new Map(
    docs.map((doc) => [doc.id, doc.runExpectations] as const)
  );
  const fullSummaries = await Promise.all(
    report.docs.map(async (docReport) => {
      const expectations = expectationsByDocId.get(docReport.docId);

      return createDocRunSummary(docReport, outputDir, expectations);
    })
  );
  const failedDocIds = fullSummaries
    .filter((summary) => !summary.ok || summary.validation?.ok === false)
    .map((summary) => summary.docId);
  const summaries = fullSummaries.map((summary) => compactDocRunSummary(summary));

  return {
    docIds: report.docIds,
    ok: failedDocIds.length === 0,
    docCount: summaries.length,
    successDocCount: summaries.length - failedDocIds.length,
    failedDocCount: failedDocIds.length,
    failedDocIds,
    totalPageCount: summaries.reduce((sum, summary) => sum + summary.pageCount, 0),
    totalEntryCount: summaries.reduce((sum, summary) => sum + summary.entryCount, 0),
    totalFailureCount: summaries.reduce((sum, summary) => sum + summary.failureCount, 0),
    docs: summaries
  };
}
