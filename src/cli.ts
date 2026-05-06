import path from 'node:path';
import {
  readNumberOption,
  readStringOption,
  readStructuredOptions
} from './cli-options.js';
import type { CrawlObservationEvent, DocDefinition } from './domain/contracts.js';
import { hydrateDocsWithManifest } from './scrapers/hydrate-docs.js';
import { FileSystemCacheStore } from './fetcher/cache-store.js';
import { HttpFetcher } from './fetcher/http-fetcher.js';
import { ResilientFetcher } from './fetcher/resilient-fetcher.js';
import { getDocDefinition, getDocDefinitions, listDocs } from './scrapers/registry.js';
import {
  readBatchRunReport,
  selectFailedDocs,
  type BatchRunReport
} from './runtime/batch-report.js';
import { runDoc } from './runtime/run-doc.js';
import { runDocs } from './runtime/run-docs.js';
import { createDocRunSummary } from './runtime/run-summary.js';
import { debugPage } from './runtime/debug-page.js';
import { generateDocsManifest } from './storage/docs-manifest.js';
import { FileArtifactWriter } from './storage/file-artifact-writer.js';
import { checkUpdates } from './updates/check-updates.js';
import { formatUpdateReport, type UpdateReportFormat } from './updates/format-report.js';

/**
 * @description 输出 CLI 帮助信息。
 */
function printHelp(): void {
  console.log(
    [
      'Usage:',
      '  pnpm docs:list',
      '  pnpm docs:page -- <doc-id> [path-or-url] [--output-dir=.artifacts] [--verbose] [--debug] [--max-chars=1200] [--max-paragraphs=4] [--max-tokens=320] [--no-heading-context]',
      '  pnpm docs:run -- <doc-id> [output-dir] [--verbose] [--debug] [--summary] [--max-chars=1200] [--max-paragraphs=4] [--max-tokens=320] [--no-heading-context]',
      '  pnpm docs:run-many -- [output-dir] [doc-id...] [--verbose] [--debug] [--doc-concurrency=2] [--page-concurrency=4] [--resume-failed] [--report-file=run-report.json] [--max-chars=1200] [--max-paragraphs=4] [--max-tokens=320] [--no-heading-context]',
      '  pnpm docs:manifest -- [output-dir]',
      '  pnpm docs:check-updates -- [doc-id...] [--format=text|markdown|json] [--output-dir=.artifacts]',
      '',
      'Examples:',
      '  pnpm docs:list',
      '  pnpm docs:page -- react /docs/hello-world.html --debug',
      '  pnpm docs:run -- babel .artifacts',
      '  pnpm docs:run-many -- .artifacts react babel --doc-concurrency=2',
      '  pnpm docs:run -- babel .artifacts --max-chars=900 --max-tokens=240',
      '  pnpm docs:manifest -- .artifacts',
      '  pnpm docs:run-many -- .artifacts --resume-failed',
      '  pnpm docs:check-updates -- react babel',
      '  pnpm docs:check-updates -- --format=markdown --output-dir=.artifacts'
    ].join('\n')
  );
}

/**
 * @description 判断当前命令是否启用详细输出。
 * @param args CLI 参数。
 * @returns 是否启用 verbose。
 */
function isVerboseEnabled(args: string[]): boolean {
  return args.includes('--verbose');
}

/**
 * @description 判断当前命令是否启用调试输出。
 * @param args CLI 参数。
 * @returns 是否启用 debug。
 */
function isDebugEnabled(args: string[]): boolean {
  return args.includes('--debug');
}

/**
 * @description 将抓取观测事件渲染为控制台文本。
 * - verbose 只关心结果型事件（写盘 / skipped）
 * - debug 会额外输出请求与队列流转
 * @param event 观测事件。
 * @param debug 是否启用 debug。
 */
function printObservationEvent(
  event: CrawlObservationEvent,
  debug: boolean
): void {
  if (event.type === 'page:written') {
    console.log(
      `[write] ${event.docId} ${event.pagePath} entries=${event.entryCount} -> ${event.outputPaths.join(', ')}`
    );
    return;
  }

  if (event.type === 'artifact:written') {
    console.log(`[artifact] ${event.docId} ${event.artifact} -> ${event.outputPath}`);
    return;
  }

  if (event.type === 'page:skipped') {
    console.log(`[skip] ${event.docId} ${event.url} (${event.reason})`);
    return;
  }

  if (!debug) {
    return;
  }

  if (event.type === 'fetch:start') {
    console.log(`[fetch] ${event.docId} ${event.url}`);
    return;
  }

  if (event.type === 'fetch:error') {
    console.log(`[error] ${event.docId} ${event.url} ${event.message}`);
    return;
  }

  if (event.type === 'queue:add') {
    console.log(`[queue:add] ${event.docId} ${event.url} <= ${event.referrer}`);
    return;
  }

  if (event.type === 'queue:skip') {
    console.log(
      `[queue:skip] ${event.docId} ${event.url} <= ${event.referrer} (${event.reason})`
    );
  }
}

/**
 * @description 执行单页调试命令。
 * 对齐原版 `docs:page`：只生成单页产物，不刷新索引与 manifest。
 * @param args CLI 参数。
 */
async function runPageCommand(args: string[]): Promise<void> {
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
    fetcher: new ResilientFetcher(new HttpFetcher(), {
      cacheStore: new FileSystemCacheStore(path.resolve(outputDir, '.cache')),
      cacheMaxAgeMs: 1000 * 60 * 60,
      retries: 2,
      retryDelayMs: 200
    }),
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
function runListCommand(): void {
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
   * 不占用根目录 `docs/`，后者保留给项目文档与整理资料。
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
async function runRunCommand(args: string[]): Promise<void> {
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
  const report = await runDoc({
    doc,
    fetcher: new ResilientFetcher(new HttpFetcher(), {
      cacheStore: new FileSystemCacheStore(path.resolve(outputDir, '.cache')),
      cacheMaxAgeMs: 1000 * 60 * 60,
      retries: 2,
      retryDelayMs: 200
    }),
    writer: new FileArtifactWriter(path.resolve(outputDir)),
    maxConcurrency: 4,
    observer: verbose || debug
      ? (event) => {
          printObservationEvent(event, debug);
        }
      : undefined,
    structured: readStructuredOptions(args)
  });
  await generateDocsManifest(path.resolve(outputDir));

  if (args.includes('--summary')) {
    const summary = await createDocRunSummary(report, path.resolve(outputDir), doc.runExpectations);
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  console.log(JSON.stringify(report, null, 2));
}

/**
 * @description 执行批量抓取命令。
 * @param args CLI 参数。
 */
async function runManyCommand(args: string[]): Promise<void> {
  const { outputDir, docIds, docs } = resolveBatchRunTargets(args);
  const verbose = isVerboseEnabled(args);
  const debug = isDebugEnabled(args);
  const docConcurrency = readNumberOption(args, '--doc-concurrency', 1);
  const pageConcurrency = readNumberOption(args, '--page-concurrency', 4);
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
    maxDocConcurrency: docConcurrency,
    maxPageConcurrency: pageConcurrency,
    reportFile,
    observer: verbose || debug
      ? (event) => {
          printObservationEvent(event, debug);
        }
      : undefined,
    structured: readStructuredOptions(args)
  });
  await generateDocsManifest(path.resolve(outputDir));

  console.log(JSON.stringify(report, null, 2));
}

/**
 * @description 执行中央 docs manifest 生成命令。
 * @param args CLI 参数。
 */
async function runManifestCommand(args: string[]): Promise<void> {
  const [outputDir = '.artifacts'] = args.filter((arg) => !arg.startsWith('--'));
  const result = await generateDocsManifest(path.resolve(outputDir));
  console.log(JSON.stringify(result, null, 2));
}

/**
 * @description 执行版本更新检查命令。
 * @param args CLI 参数。
 */
async function runCheckUpdatesCommand(args: string[]): Promise<void> {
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
    cacheStore: new FileSystemCacheStore(path.resolve(outputDir, '.cache', 'updates')),
    cacheMaxAgeMs: 1000 * 60 * 10,
    retries: 2,
    retryDelayMs: 200
  });

  const report = await checkUpdates(hydratedDocs, fetcher);
  console.log(formatUpdateReport(report, format));
}

/**
 * @description CLI 主入口。
 */
async function main(): Promise<void> {
  const [command, ...rawArgs] = process.argv.slice(2);
  const args = rawArgs.filter((arg) => arg !== '--');

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (command === 'list') {
    runListCommand();
    return;
  }

  if (command === 'run') {
    await runRunCommand(args);
    return;
  }

  if (command === 'page') {
    await runPageCommand(args);
    return;
  }

  if (command === 'run-many') {
    await runManyCommand(args);
    return;
  }

  if (command === 'manifest') {
    await runManifestCommand(args);
    return;
  }

  if (command === 'check-updates') {
    await runCheckUpdatesCommand(args);
    return;
  }

  throw new Error(`Unsupported command: ${command}`);
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
