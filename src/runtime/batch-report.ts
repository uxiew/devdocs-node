import { readContainedText, writeContainedText } from '../storage/safe-path.js';
import path from 'node:path';
import type { DocDefinition, RunReport } from '../domain/contracts.js';

/**
 * @description 默认的批量运行报告文件名。
 */
export const DEFAULT_BATCH_REPORT_FILE = 'run-report.json';

/**
 * @description 批量运行报告。
 */
export interface BatchRunReport {
  startedAt: string;
  finishedAt: string;
  docIds: string[];
  failedDocIds: string[];
  docCount: number;
  successDocCount: number;
  failedDocCount: number;
  totalVisitedCount: number;
  totalPageCount: number;
  totalFailureCount: number;
  docs: RunReport[];
}

/**
 * @description 解析批量报告文件路径。
 * @param outputDir 输出根目录。
 * @param reportFile 可选的报告文件路径。
 * @returns 绝对路径。
 */
export function resolveBatchReportPath(outputDir: string, reportFile?: string): string {
  const resolvedOutputDir = path.resolve(outputDir);

  if (!reportFile) {
    return path.join(resolvedOutputDir, DEFAULT_BATCH_REPORT_FILE);
  }

  return path.isAbsolute(reportFile)
    ? reportFile
    : path.resolve(resolvedOutputDir, reportFile);
}

/**
 * @description 将批量报告写入文件。
 * @param report 批量报告。
 * @param outputDir 输出根目录。
 * @param reportFile 可选的报告文件路径。
 * @returns 实际写入的绝对路径。
 */
export async function writeBatchRunReport(
  report: BatchRunReport,
  outputDir: string,
  reportFile?: string
): Promise<string> {
  const targetPath = resolveBatchReportPath(outputDir, reportFile);
  await writeContainedText(reportFile ? path.dirname(targetPath) : outputDir, path.basename(targetPath), JSON.stringify(report, null, 2));
  return targetPath;
}

/**
 * @description 读取批量报告文件。
 * @param outputDir 输出根目录。
 * @param reportFile 可选的报告文件路径。
 * @returns 解析后的批量报告。
 */
export async function readBatchRunReport(
  outputDir: string,
  reportFile?: string
): Promise<BatchRunReport> {
  const targetPath = resolveBatchReportPath(outputDir, reportFile);
  const content = await readContainedText(reportFile ? path.dirname(targetPath) : outputDir, path.basename(targetPath));
  return JSON.parse(content) as BatchRunReport;
}

/**
 * @description 根据上一次批量报告筛选需要续跑的文档。
 * @param docs 当前可用的文档定义。
 * @param report 上一次批量运行报告。
 * @param requestedDocIds 用户显式指定的文档列表。
 * @returns 需要续跑的文档定义。
 */
export function selectFailedDocs(
  docs: DocDefinition[],
  report: BatchRunReport,
  requestedDocIds: string[] = []
): DocDefinition[] {
  const requestedSet = requestedDocIds.length > 0 ? new Set(requestedDocIds) : undefined;
  const failedSet = new Set(report.failedDocIds);

  return docs.filter((doc) => {
    if (!failedSet.has(doc.id)) {
      return false;
    }

    if (!requestedSet) {
      return true;
    }

    return requestedSet.has(doc.id);
  });
}
