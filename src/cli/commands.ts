import path from 'node:path';
import { prepareContainedDirectory } from '../storage/safe-path.js';
import {
  readNumberOption,
  readStringOption,
  readStructuredOptions
} from '../cli-options.js';
import type { DocDefinition } from '../domain/contracts.js';
import { FileSystemCacheStore } from '../fetcher/cache-store.js';
import { HttpFetcher } from '../fetcher/http-fetcher.js';
import { LocalFileFetcher } from '../fetcher/local-file-fetcher.js';
import { ResilientFetcher } from '../fetcher/resilient-fetcher.js';
import {
  readBatchRunReport,
  selectFailedDocs,
  type BatchRunReport
} from '../runtime/batch-report.js';
import { debugPage } from '../runtime/debug-page.js';
import { runDoc } from '../runtime/run-doc.js';
import { createFailedRunReport } from '../runtime/run-result.js';
import { writeRunDiagnostic } from '../storage/run-report.js';
import { runDocs } from '../runtime/run-docs.js';
import { createBatchDocRunSummary, createDocRunSummary } from '../runtime/run-summary.js';
import { hydrateDocsWithManifest } from '../scrapers/hydrate-docs.js';
import { getDocDefinition, getDocDefinitions, listDocs } from '../scrapers/registry.js';
import { FileArtifactWriter } from '../storage/file-artifact-writer.js';
import { generateDocsManifest } from '../storage/docs-manifest.js';
import { checkUpdates } from '../updates/check-updates.js';
import { formatUpdateReport, type UpdateReportFormat } from '../updates/format-report.js';
import {
  createCliLogger,
  isDebugEnabled,
  isVerboseEnabled,
  printObservationEvent
} from './runtime.js';

const DEFAULT_CACHE_MAX_AGE_MS = 1000 * 60 * 60;

/**
 * @description 读取抓取缓存有效期。
 * @param args CLI 参数。
 * @returns 缓存有效毫秒数。
 */
function readCacheMaxAgeMs(args: string[]): number {
  return readNumberOption(args, '--cache-max-age-ms', DEFAULT_CACHE_MAX_AGE_MS);
}

/**
 * @description 创建带缓存与重试的 HTTP fetcher。
 * @param args CLI 参数。
 * @param outputDir 产物根目录。
 * @returns HTTP fetcher。
 */
async function createCachedHttpFetcher(args: string[], outputDir: string): Promise<ResilientFetcher> {
  const cacheDir = await prepareContainedDirectory(path.resolve(outputDir), '.cache');
  return new ResilientFetcher(new HttpFetcher(), {
    cacheStore: new FileSystemCacheStore(cacheDir),
    cacheMaxAgeMs: readCacheMaxAgeMs(args),
    retries: 2,
    retryDelayMs: 200
  });
}

/**
 * @description 创建单文档 fetcher，支持用本地镜像对齐原版 FileScraper。
 * @param args CLI 参数。
 * @param doc 文档定义。
 * @param outputDir 产物根目录。
 * @returns 文档 fetcher。
 */
async function createSingleDocFetcher(
  args: string[],
  doc: DocDefinition,
  outputDir: string
): Promise<LocalFileFetcher | ResilientFetcher> {
  const sourceDir = readStringOption(args, '--source-dir');

  if (sourceDir) {
    return new LocalFileFetcher({
      baseUrl: doc.baseUrl,
      sourceDir: path.resolve(sourceDir)
    });
  }

  return createCachedHttpFetcher(args, outputDir);
}

/**
 * @description 执行单页调试命令。
 * 对齐原版 `docs:page`：只生成单页产物，不刷新索引与 manifest。
 * @param args CLI 参数。
 */
export async function runPageCommand(args: string[]): Promise<void> {
  const positionalArgs = args.filter((arg) => !arg.startsWith('--'));
  const [docId, target] = positionalArgs;

  if (!docId) {
    throw new Error('Missing doc id.');
  }

  const doc = getDocDefinition(docId);

  if (!doc) {
    throw new Error(`Unknown doc id: ${docId}`);
  }

  /**
   * @description 采集产物默认继续写入 `.artifacts`，
   * 避免和仓库根目录 `docs/`（项目文档/资料）发生职责混淆。
   */
  const outputDir = readStringOption(args, '--output-dir') ?? '.artifacts';
  const report = await debugPage({
    doc,
    fetcher: await createSingleDocFetcher(args, doc, outputDir),
    writer: new FileArtifactWriter(path.resolve(outputDir)),
    target,
    structured: readStructuredOptions(args)
  });

  if (args.includes('--debug')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (report.skipped) {
    console.log(`Skipped: ${report.skipReason ?? 'Unknown reason'}`);
    return;
  }

  if (args.includes('--verbose')) {
    console.log(
      JSON.stringify(
        {
          docId: report.docId,
          url: report.url,
          page: report.page,
          discoveredLinkCount: report.discoveredLinks.length,
          outputPaths: report.outputPaths
        },
        null,
        2
      )
    );
    return;
  }

  console.log('Done');
}

/**
 * @description 执行 list 子命令。
 */
export function runListCommand(): void {
  for (const doc of listDocs()) {
    console.log(`${doc.id}\t${doc.name}\t${doc.baseUrl}`);
  }
}

/**
 * @description 解析批量运行的目标文档。
 * @param args CLI 参数。
 * @returns 输出目录与文档列表。
 */
function resolveBatchRunTargets(args: string[]): {
  outputDir: string;
  docIds: string[];
  docs: DocDefinition[];
} {
  const positionalArgs = args.filter((arg) => !arg.startsWith('--'));
  const outputDirCandidate = positionalArgs[0];
  const hasCustomOutputDir =
    outputDirCandidate !== undefined &&
    (outputDirCandidate.startsWith('.') ||
      outputDirCandidate.startsWith('/') ||
      outputDirCandidate.includes(path.sep));
  /**
   * @description 批量抓取默认输出目录同样保持为 `.artifacts`，
   * 不占用根目录 `docs`，后者保留给项目文档与整理资料。
   */
  const outputDir = hasCustomOutputDir ? outputDirCandidate : '.artifacts';
  const docIds = hasCustomOutputDir ? positionalArgs.slice(1) : positionalArgs;
  const docs = getDocDefinitions(docIds);

  if (docIds.length > 0 && docs.length !== docIds.length) {
    const knownIds = new Set(docs.map((doc) => doc.id));
    const unknownIds = docIds.filter((id) => !knownIds.has(id));
    throw new Error(`Unknown doc ids: ${unknownIds.join(', ')}`);
  }

  return {
    outputDir,
    docIds,
    docs
  };
}

/**
 * @description 根据恢复模式筛选最终要运行的文档。
 * @param docs CLI 解析出的文档定义。
 * @param outputDir 输出目录。
 * @param reportFile 报告文件路径。
 * @param requestedDocIds 用户显式传入的文档列表。
 * @param resumeFailed 是否仅续跑失败文档。
 * @returns 最终需要运行的文档定义。
 */
async function resolveDocsForRunMany(
  docs: DocDefinition[],
  outputDir: string,
  reportFile: string | undefined,
  requestedDocIds: string[],
  resumeFailed: boolean
): Promise<DocDefinition[]> {
  if (!resumeFailed) {
    return docs;
  }

  let previousReport: BatchRunReport;

  try {
    previousReport = await readBatchRunReport(outputDir, reportFile);
  } catch (error: unknown) {
    throw new Error(
      `Unable to resume failed docs: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return selectFailedDocs(docs, previousReport, requestedDocIds);
}

/**
 * @description 执行 run 子命令。
 * @param args CLI 参数。
 */
export async function runRunCommand(args: string[]): Promise<void> {
  const positionalArgs = args.filter((arg) => !arg.startsWith('--'));
  const [docId, outputDir = '.artifacts'] = positionalArgs;

  if (!docId) {
    throw new Error('Missing doc id.');
  }

  const doc = getDocDefinition(docId);

  if (!doc) {
    throw new Error(`Unknown doc id: ${docId}`);
  }

  const verbose = isVerboseEnabled(args);
  const debug = isDebugEnabled(args);
  const pageConcurrency = readNumberOption(args, '--page-concurrency', 4);
  const startedAt = new Date().toISOString();
  const report = await runDoc({
    doc,
    validateExpectations: true,
    fetcher: await createSingleDocFetcher(args, doc, outputDir),
    writer: new FileArtifactWriter(path.resolve(outputDir)),
    logger: createCliLogger(),
    maxConcurrency: pageConcurrency,
    observer: verbose || debug
      ? (event) => {
          printObservationEvent(event, debug);
        }
      : undefined,
    structured: readStructuredOptions(args)
  }).catch((error: unknown) => createFailedRunReport(doc, startedAt, error));
  const summary = await createDocRunSummary(report, path.resolve(outputDir), doc.runExpectations);
  await writeRunDiagnostic(path.resolve(outputDir), 'run-report.json', report, doc.id);
  await writeRunDiagnostic(path.resolve(outputDir), 'run-summary.json', summary, doc.id);
  console.log(JSON.stringify(args.includes('--summary') ? summary : report, null, 2));
  if (!summary.ok) {
    process.exitCode = 1;
    return;
  }
  await generateDocsManifest(path.resolve(outputDir));
}

/**
 * @description 执行批量抓取命令。
 * @param args CLI 参数。
 */
export async function runManyCommand(args: string[]): Promise<void> {
  const { outputDir, docIds, docs } = resolveBatchRunTargets(args);
  const verbose = isVerboseEnabled(args);
  const debug = isDebugEnabled(args);
  const docConcurrency = readNumberOption(args, '--doc-concurrency', 1);
  const pageConcurrency = readNumberOption(args, '--page-concurrency', 4);
  const cacheMaxAgeMs = readCacheMaxAgeMs(args);
  const reportFile = readStringOption(args, '--report-file');
  const resumeFailed = args.includes('--resume-failed');
  const docsToRun = await resolveDocsForRunMany(
    docs,
    outputDir,
    reportFile,
    docIds,
    resumeFailed
  );

  if (docsToRun.length === 0) {
    throw new Error('No docs selected.');
  }

  const report = await runDocs({
    docs: docsToRun,
    outputDir,
    logger: createCliLogger(),
    maxDocConcurrency: docConcurrency,
    maxPageConcurrency: pageConcurrency,
    cacheMaxAgeMs,
    reportFile,
    observer: verbose || debug
      ? (event) => {
          printObservationEvent(event, debug);
        }
      : undefined,
    structured: readStructuredOptions(args)
  });
  const summary = await createBatchDocRunSummary(report, docsToRun, path.resolve(outputDir));
  await writeRunDiagnostic(path.resolve(outputDir), 'run-summary.json', summary);
  console.log(JSON.stringify(args.includes('--summary') ? summary : report, null, 2));
  if (!summary.ok) {
    process.exitCode = 1;
    return;
  }
  await generateDocsManifest(path.resolve(outputDir));
}

/**
 * @description 执行中央 docs manifest 生成命令。
 * @param args CLI 参数。
 */
export async function runManifestCommand(args: string[]): Promise<void> {
  const [outputDir = '.artifacts'] = args.filter((arg) => !arg.startsWith('--'));
  const result = await generateDocsManifest(path.resolve(outputDir));
  console.log(JSON.stringify(result, null, 2));
}

/**
 * @description 执行版本更新检查命令。
 * @param args CLI 参数。
 */
export async function runCheckUpdatesCommand(args: string[]): Promise<void> {
  const formatArg = args.find((arg) => arg.startsWith('--format='));
  const outputDirArg = args.find((arg) => arg.startsWith('--output-dir='));
  const format = (formatArg?.split('=')[1] as UpdateReportFormat | undefined) ?? 'text';
  const outputDir = outputDirArg?.split('=')[1] ?? '.artifacts';
  const docIds = args.filter((arg) => !arg.startsWith('--'));
  const docs = getDocDefinitions(docIds);

  if (docIds.length > 0 && docs.length !== docIds.length) {
    const knownIds = new Set(docs.map((doc) => doc.id));
    const unknownIds = docIds.filter((id) => !knownIds.has(id));
    throw new Error(`Unknown doc ids: ${unknownIds.join(', ')}`);
  }

  const hydratedDocs = await hydrateDocsWithManifest(docs, path.resolve(outputDir));

  const fetcher = new ResilientFetcher(new HttpFetcher(), {
    cacheStore: new FileSystemCacheStore(await prepareContainedDirectory(path.resolve(outputDir), '.cache/updates')),
    cacheMaxAgeMs: 1000 * 60 * 10,
    retries: 2,
    retryDelayMs: 200
  });

  const report = await checkUpdates(hydratedDocs, fetcher);
  console.log(formatUpdateReport(report, format));
  if (report.results.some(result => result.status === 'Error')) process.exitCode = 1;
}
