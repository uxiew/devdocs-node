import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);

/**
 * @description 以真实 Node/tsx 入口运行 CLI，避免帮助文本与脚本行为漂移。
 * @param args CLI 参数。
 * @returns 标准输出文本。
 */
async function runCli(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(
    process.execPath,
    ['--import', 'tsx', 'src/cli.ts', ...args],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        FORCE_COLOR: '0'
      }
    }
  );

  return stdout;
}

describe('cli entrypoint', () => {
  it('prints help without loading command implementations', async () => {
    const guard = fileURLToPath(new URL('./fixtures/reject-cli-runtime.mjs', import.meta.url));
    const { stdout } = await execFileAsync(process.execPath, ['--loader', guard, 'dist/cli.js', '--help']);
    expect(stdout).toContain('Usage:');
  });

  it('should keep help text aligned with supported commands and options', async () => {
    const output = await runCli(['--help']);

    expect(output).toContain('pnpm docs:list');
    expect(output).toContain('pnpm docs:page -- <doc-id> [path-or-url]');
    expect(output).toContain('pnpm docs:run -- <doc-id> [output-dir]');
    expect(output).toContain('pnpm docs:run-many -- [output-dir] [doc-id...]');
    expect(output).toContain('pnpm docs:manifest -- [output-dir]');
    expect(output).toContain('pnpm docs:check-updates -- [doc-id...]');
    expect(output).toContain('--doc-concurrency=2');
    expect(output).toContain('--page-concurrency=4');
    expect(output).toContain('--cache-max-age-ms=3600000');
    expect(output).toContain('--source-dir=docs/php');
    expect(output).toContain('--summary');
    expect(output).toContain('--resume-failed');
    expect(output).toContain('--report-file=run-report.json');
    expect(output).toContain('--max-chars=1200');
    expect(output).toContain('--max-paragraphs=4');
    expect(output).toContain('--max-tokens=320');
    expect(output).toContain('--no-heading-context');
    expect(output).toContain('--format=text|markdown|json');
  });

  it('should print global help from subcommands', async () => {
    const output = await runCli(['run', '--help']);

    expect(output).toContain('Usage:');
    expect(output).toContain('pnpm docs:run -- <doc-id> [output-dir]');
    expect(output).toContain('pnpm docs:run-many -- [output-dir] [doc-id...]');
  });

  it('should list registered docs through the real CLI entrypoint', async () => {
    const output = await runCli(['list']);

    expect(output).toContain('astro\tAstro\thttps://docs.astro.build/en/');
    expect(output).toContain('axios\tAxios\thttps://axios-http.com/docs/');
    expect(output).toContain('babel\tBabel\thttps://babeljs.io/docs/');
    expect(output).toContain('bun\tBun\thttps://bun.com/docs/');
    expect(output).toContain('c\tC\thttps://en.cppreference.com/w/c/');
    expect(output).toContain('dart\tDart\thttps://api.dart.dev/stable/2.18.5/');
    expect(output).toContain('deno\tDeno\thttps://docs.deno.com/');
    expect(output).toContain('django\tDjango\thttps://docs.djangoproject.com/en/6.0/');
    expect(output).toContain('duckdb\tDuckDB\thttps://duckdb.org/docs/current/');
    expect(output).toContain('eslint\tESLint\thttps://eslint.org/docs/latest/');
    expect(output).toContain('express\tExpress\thttps://expressjs.com/en/');
    expect(output).toContain('fastapi\tFastAPI\thttps://fastapi.tiangolo.com/');
    expect(output).toContain('git\tGit\thttps://git-scm.com/docs/');
    expect(output).toContain('go\tGo\thttp://localhost:6060/pkg/');
    expect(output).toContain('htmx\thtmx\thttps://htmx.org/');
    expect(output).toContain('jest\tJest\thttps://jestjs.io/docs/');
    expect(output).toContain('koa\tKoa\thttps://github.com/koajs/koa/blob/v3.0.0/docs/');
    expect(output).toContain('lodash\tlodash\thttps://lodash.com/docs/4.18.1/');
    expect(output).toContain('man\tLinux man pages\thttps://man7.org/linux/man-pages/');
    expect(output).toContain('mdn-css\tMDN CSS Reference\thttps://developer.mozilla.org/en-US/docs/Web/CSS/');
    expect(output).toContain('mdn-dom\tMDN Web APIs\thttps://developer.mozilla.org/en-US/docs/Web/API/');
    expect(output).toContain('mdn-html\tMDN HTML Reference\thttps://developer.mozilla.org/en-US/docs/Web/HTML/');
    expect(output).toContain('nextjs\tNext.js\thttps://nextjs.org/docs/');
    expect(output).toContain('nginx\tnginx\thttps://nginx.org/en/docs/');
    expect(output).toContain('node\tNode.js\thttps://nodejs.org/api/');
    expect(output).toContain('npm\tnpm\thttps://docs.npmjs.com/');
    expect(output).toContain('playwright\tPlaywright\thttps://playwright.dev/docs/');
    expect(output).toContain('postgresql\tPostgreSQL\thttps://www.postgresql.org/docs/18/');
    expect(output).toContain('prettier\tPrettier\thttps://prettier.io/docs/');
    expect(output).toContain('puppeteer\tPuppeteer\thttps://github.com/puppeteer/puppeteer/blob/v7.1.0/docs/api.md');
    expect(output).toContain('python\tPython\thttps://docs.python.org/3.14/');
    expect(output).toContain('redis\tRedis\thttps://redis.io/docs/latest/commands/');
    expect(output).toContain('rust\tRust\thttps://doc.rust-lang.org/');
    expect(output).toContain('rxjs\tRxJS\thttps://rxjs.dev/');
    expect(output).toContain('sass\tSass\thttps://sass-lang.com/documentation/');
    expect(output).toContain('sqlite\tSQLite\thttps://sqlite.org/');
    expect(output).toContain('svelte\tSvelte\thttps://svelte.dev/docs/svelte/');
    expect(output).toContain('tailwindcss\tTailwind CSS\thttps://tailwindcss.com/docs/');
    expect(output).toContain('threejs\tThree.js\thttps://threejs.org/docs/');
    expect(output).toContain('vite~7\tVite\thttps://v7.vite.dev/');
    expect(output).toContain('vueuse\tVueUse\thttps://vueuse.org/');
    expect(output).toContain('webpack\twebpack\thttps://webpack.js.org/');
  });
});
