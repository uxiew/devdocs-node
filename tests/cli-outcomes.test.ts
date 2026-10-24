import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
const preload = fileURLToPath(new URL('./fixtures/cli-fetch.mjs', import.meta.url));
async function directory() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-cli-outcome-'));
  dirs.push(dir);
  return dir;
}
function execute(entry: string, args: string[], mode: string) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    execFile(process.execPath, ['--import', 'tsx', entry, ...args], {
      env: { ...process.env, NODE_OPTIONS: `--import=${JSON.stringify(preload)}`, DEVDOCS_TEST_MODE: mode },
      timeout: 20_000,
      maxBuffer: 4 * 1024 * 1024
    }, (error, stdout, stderr) => {
      if (error && (error.killed || typeof error.code !== 'number')) { reject(error); return; }
      resolve({ code: error?.code as number ?? 0, stdout, stderr });
    });
  });
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

describe('CLI outcomes through real child processes with offline fixtures', () => {
  it.each(['partial', 'insufficient', 'empty'])('fails a %s run with and without --summary and preserves diagnostics', async mode => {
    for (const summary of [false, true]) {
      const dir = await directory();
      await writeFile(path.join(dir, 'docs.json'), 'previous-catalog');
      const result = await execute('src/cli.ts', ['run', 'koa', dir, ...(summary ? ['--summary'] : [])], mode);
      expect(result.code).toBe(1);
      const saved = JSON.parse(await readFile(path.join(dir, 'koa/run-summary.json'), 'utf8'));
      expect(saved.ok).toBe(false);
      expect(await readFile(path.join(dir, 'docs.json'), 'utf8')).toBe('previous-catalog');
      expect(JSON.parse(result.stdout)).toBeTruthy();
    }
  }, 30_000);

  it('does not write diagnostics outside the output root after a document symlink is rejected', async () => {
    const dir = await directory();
    const outside = await directory();
    await symlink(outside, path.join(dir, 'koa'));
    const result = await execute('src/cli.ts', ['run', 'koa', dir], 'success');
    expect(result.code).toBe(1);
    expect(await readdir(outside)).toEqual([]);
  });

  it('rejects an escaping cache directory before making requests', async () => {
    const dir = await directory();
    const outside = await directory();
    await symlink(outside, path.join(dir, '.cache'));
    const result = await execute('src/cli.ts', ['run', 'koa', dir], 'success');
    expect(result.code).toBe(1);
    expect(await readdir(outside)).toEqual([]);
  });

  it('returns zero and writes a summary for a successful run', async () => {
    const dir = await directory();
    const result = await execute('src/cli.ts', ['run', 'koa', dir, '--summary'], 'success');
    expect(result.code, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, failureCount: 0, validation: { ok: true } });
    expect(JSON.parse(await readFile(path.join(dir, 'docs.json'), 'utf8'))).toHaveLength(1);
  });

  it('builds pinned sources even when latest resolution is unavailable', async () => {
    const dir = await directory();
    const result = await execute('src/cli.ts', ['run', 'koa', dir, '--summary'], 'version-error');
    expect(result.code, result.stderr).toBe(0);
    const saved = JSON.parse(await readFile(path.join(dir, 'koa/run-report.json'), 'utf8'));
    expect(saved.failureCount).toBe(0);
    expect(JSON.parse(result.stdout).version).toBe('3.0.0');
  });

  it('records quality-only batch failures so resume-failed selects them', async () => {
    const dir = await directory();
    const result = await execute('src/cli.ts', ['run-many', dir, 'koa'], 'insufficient');
    expect(result.code).toBe(1);
    expect(JSON.parse(await readFile(path.join(dir, 'run-report.json'), 'utf8')))
      .toMatchObject({ failedDocIds: ['koa'], failedDocCount: 1, successDocCount: 0 });
  });

  it.each(['partial', 'summary:missing', 'summary:malformed', 'summary:incomplete'])('smoke fails closed for %s', async mode => {
    const dir = await directory();
    const result = await execute('src/live-smoke.ts', ['--docs=koa', `--output-dir=${dir}`], mode);
    expect(result.code).toBe(1);
    expect(JSON.parse(await readFile(path.join(dir, 'smoke-report.json'), 'utf8')))
      .toMatchObject({ successCount: 0, failureCount: 1 });
  });

  it('makes update-check errors visible to automation', async () => {
    const dir = await directory();
    const result = await execute('src/cli.ts', ['check-updates', 'koa', `--output-dir=${dir}`, '--format=json'], 'version-error');
    expect(result.code).toBe(1);
    expect(JSON.parse(result.stdout).results[0].status).toBe('Error');
  });

  it('smoke succeeds only for a validated complete run', async () => {
    const dir = await directory();
    const result = await execute('src/live-smoke.ts', ['--docs=koa', `--output-dir=${dir}`], 'success');
    expect(result.code, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ successCount: 1, failureCount: 0 });
  });
});
