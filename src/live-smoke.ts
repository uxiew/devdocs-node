import { mkdtemp, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { prepareContainedDirectory, writeContainedText } from './storage/safe-path.js';
import { readNumberOption, readStringOption } from './cli-options.js';
import { getDocDefinition } from './scrapers/registry.js';
import { isSuccessfulSmokeSummary } from './runtime/smoke-result.js';

/**
 * @description 单个 smoke 校验结果。
 */
interface SmokeDocResult {
  docId: string;
  ok: boolean;
  exitCode: number | null;
  durationMs: number;
  summary?: unknown;
  error?: string;
  stdoutPath: string;
}

/**
 * @description smoke 总报告。
 */
interface SmokeReport {
  startedAt: string;
  finishedAt: string;
  outputDir: string;
  docIds: string[];
  successCount: number;
  failureCount: number;
  results: SmokeDocResult[];
}

const DEFAULT_SMOKE_DOC_IDS = [
  'babel',
  'eslint',
  'react',
  'typescript',
  'vite',
  'vite~7',
  'vitest',
  'vitest~2',
  'vueuse',
  'mdn-javascript',
  'prettier'
];

const DEFAULT_TIMEOUT_MS = 1000 * 60 * 35;

/**
 * @description 解析命令输出中的最后一个 JSON 对象。
 * @param content 命令标准输出。
 * @returns 解析后的 JSON；未找到时返回 `undefined`。
 */
function parseTrailingJson(content: string): unknown | undefined {
  const start = content.lastIndexOf('\n{');
  const candidate = (start >= 0 ? content.slice(start + 1) : content).trim();

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * @description 运行单个文档的真实 smoke 校验。
 * @param docId 文档 ID。
 * @param outputDir 统一 smoke 输出目录。
 * @param timeoutMs 单文档超时。
 * @returns 单文档 smoke 结果。
 */
async function runSmokeDoc(
  docId: string,
  outputDir: string,
  timeoutMs: number
): Promise<SmokeDocResult> {
  const docOutputDir = await prepareContainedDirectory(outputDir, docId.replace(/~/g, '_'));
  const stdoutPath = path.join(outputDir, 'logs', `${docId.replace(/~/g, '_')}.log`);
  const startedAt = Date.now();

  return new Promise<SmokeDocResult>((resolve, reject) => {
    // 编译产物启动同目录的 JS；源码开发入口仍使用 tsx，不依赖调用方 cwd。
    const source = import.meta.url.endsWith('.ts');
    const cli = fileURLToPath(new URL(source ? './cli.ts' : './cli.js', import.meta.url));
    const child = spawn(
      process.execPath,
      [
        ...(source ? ['--import', import.meta.resolve('tsx')] : []),
        cli,
        'run',
        '--',
        docId,
        docOutputDir,
        '--summary',
        '--max-chars=500',
        '--max-tokens=160'
      ],
      {
        cwd: process.cwd(),
        stdio: ['ignore', 'pipe', 'pipe']
      }
    );

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on('close', async (code) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      const output = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ''}`;
      try { await writeContainedText(outputDir, `logs/${docId.replace(/~/g, '_')}.log`, output); }
      catch (error) { reject(error); return; }
      const summary = parseTrailingJson(stdout);
      const ok = code === 0 && isSuccessfulSmokeSummary(summary, docId);

      resolve({
        docId,
        ok,
        exitCode: code,
        durationMs,
        summary,
        error: ok ? undefined : stderr.trim() || 'Missing, invalid or unsuccessful run summary',
        stdoutPath
      });
    });

    child.on('error', async (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      const output = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ''}`;
      try { await writeContainedText(outputDir, `logs/${docId.replace(/~/g, '_')}.log`, output); }
      catch (error) { reject(error); return; }
      resolve({
        docId,
        ok: false,
        exitCode: null,
        durationMs,
        error: error.message,
        stdoutPath
      });
    });
  });
}

/**
 * @description 解析需要执行 smoke 的文档列表。
 * @param args CLI 参数。
 * @returns 文档 ID 列表。
 */
function resolveSmokeDocIds(args: string[]): string[] {
  const docsOption = readStringOption(args, '--docs');

  if (!docsOption) {
    return DEFAULT_SMOKE_DOC_IDS;
  }

  return docsOption
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * @description 执行真实网络 smoke 校验。
 * @param args CLI 参数。
 */
async function main(args: string[]): Promise<void> {
  const docIds = resolveSmokeDocIds(args);
  if (docIds.length === 0 || docIds.some(id => !getDocDefinition(id))) {
    throw new Error('Smoke requires at least one known doc id');
  }
  const timeoutMs = readNumberOption(args, '--timeout-ms', DEFAULT_TIMEOUT_MS);
  const explicitOutputDir = readStringOption(args, '--output-dir');
  const outputDir =
    explicitOutputDir ??
    (await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-live-smoke-')));

  await mkdir(outputDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const results: SmokeDocResult[] = [];

  for (const docId of docIds) {
    // 顺序执行，避免 CI 上同时打太多外部站点。
    results.push(await runSmokeDoc(docId, outputDir, timeoutMs));
  }

  const report: SmokeReport = {
    startedAt,
    finishedAt: new Date().toISOString(),
    outputDir,
    docIds,
    successCount: results.filter((result) => result.ok).length,
    failureCount: results.filter((result) => !result.ok).length,
    results
  };

  await writeContainedText(outputDir, 'smoke-report.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  if (report.failureCount > 0) {
    process.exitCode = 1;
  }
}

await main(process.argv.slice(2).filter((arg) => arg !== '--'));
