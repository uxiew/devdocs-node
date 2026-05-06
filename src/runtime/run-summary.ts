import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  DocRunExpectations,
  ManifestArtifact,
  MetaArtifact,
  RunReport,
  SearchEntry
} from '../domain/contracts.js';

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
 * @description 统计索引条目的 type 分布。
 * @param entries 搜索索引条目。
 * @returns type 到条目数量的映射。
 */
export function summarizeEntryTypes(entries: SearchEntry[]): Record<string, number> {
  const types: Record<string, number> = {};

  for (const entry of entries) {
    const type = entry.type ?? 'unknown';
    types[type] = (types[type] ?? 0) + 1;
  }

  return Object.fromEntries(
    Object.entries(types).sort(([left], [right]) => left.localeCompare(right))
  );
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
  const docDir = path.join(outputDir, report.docId);
  const [indexContent, manifestContent, metaContent] = await Promise.all([
    readFile(path.join(docDir, 'index.json'), 'utf8'),
    readFile(path.join(docDir, 'manifest.json'), 'utf8'),
    readFile(path.join(docDir, 'meta.json'), 'utf8')
  ]);
  const entries = JSON.parse(indexContent) as SearchEntry[];
  const manifest = JSON.parse(manifestContent) as ManifestArtifact;
  const meta = JSON.parse(metaContent) as MetaArtifact;
  const summary: Omit<DocRunSummary, 'validation'> = {
    docId: report.docId,
    outputDir: docDir,
    ok: report.failureCount === 0,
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

  return {
    ...summary,
    validation: expectations ? validateDocRunSummary(summary, expectations) : undefined
  };
}
