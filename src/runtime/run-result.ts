import type { DocDefinition, RunReport } from '../domain/contracts.js';

/**
 * @description 创建兜底运行报告，确保单个文档崩溃时批量任务仍可继续。
 * @param doc 文档定义。
 * @param startedAt 文档开始时间。
 * @param error 捕获到的异常。
 * @returns 兜底报告。
 */
export function createFailedRunReport(doc: DocDefinition, startedAt: string, error: unknown): RunReport {
  const message = error instanceof Error ? error.message : String(error);

  return {
    docId: doc.id,
    startedAt,
    finishedAt: new Date().toISOString(),
    visitedCount: 0,
    pageCount: 0,
    successCount: 0,
    failureCount: 1,
    skippedCount: 0,
    discoveredCount: 0,
    cacheHitCount: 0,
    retryCount: 0,
    failures: [
      {
        url: doc.startUrls[0] ?? doc.baseUrl,
        message
      }
    ],
    outputPaths: []
  };
}

/** 零页面不是成功构建；failureCount 仍保留原有的处理失败计数含义。 */
export function isRunSuccessful(report: Pick<RunReport, 'pageCount' | 'failureCount' | 'failures'>): boolean {
  return report.pageCount > 0 && report.failureCount === 0 && report.failures.length === 0;
}
