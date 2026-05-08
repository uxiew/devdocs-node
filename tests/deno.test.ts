import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { denoDefinition } from '../src/scrapers/deno.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-deno-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Deno Runtime 文档 fixture。
 * @param title 页面标题。
 * @param navType 导航类型文本。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createDenoRuntimePage(title: string, navType: string, body: string): string {
  return [
    '<html><body><main><article>',
    `<nav><ul><li><span>${navType}</span></li></ul></nav>`,
    '<div class="markdown-body">',
    `<h1>${title}<a class="header-anchor" href="#">#</a></h1>`,
    body,
    '</div>',
    '</article></main></body></html>'
  ].join('');
}

/**
 * @description 创建 Deno API 文档 fixture。
 * @param symbol API symbol。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createDenoApiPage(symbol: string, body: string): string {
  return [
    `<html><body><main id="symbol_${symbol}">`,
    '<article>',
    `<div class="text-2xl">${symbol}</div>`,
    body,
    '</article>',
    '</main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('denoDefinition', () => {
  it('should crawl Deno runtime and API docs while enforcing only/skip patterns', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://api.github.com/repos/denoland/deno/releases/latest', JSON.stringify({ tag_name: 'v2.4.4' })],
      [
        'https://docs.deno.com/runtime',
        createDenoRuntimePage(
          'Deno Runtime',
          'Runtime',
          [
            '<a href="/runtime/reference/cli">CLI</a>',
            '<a href="/api/deno/~/Deno.readTextFile">readTextFile</a>',
            '<a href="/runtime/manual/old">Old manual</a>',
            '<pre><code class="language-ts">Deno.cwd()</code></pre>'
          ].join('')
        )
      ],
      [
        'https://docs.deno.com/runtime/reference/cli',
        createDenoRuntimePage('Command line interface', 'Runtime', '<a href="/runtime">Runtime</a>')
      ],
      [
        'https://docs.deno.com/api/deno/~/Deno.readTextFile',
        createDenoApiPage(
          'Deno.readTextFile',
          [
            '<div><code class="language-ts">await Deno.readTextFile("README.md")</code></div>',
            '<a class="breadcrumbs">Deno</a>',
            '<a href="/api/deno/~/Deno.Reader.prototype">prototype</a>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Deno fixture 页面。
       * @param url 页面 URL。
       * @returns 页面 HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 返回 GitHub release fixture。
       * @param url JSON URL。
       * @returns JSON 数据。
       */
      async fetchJson<T>(url: string): Promise<T> {
        fetchedUrls.push(url);
        const json = htmlByUrl.get(url);

        if (!json) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return JSON.parse(json) as T;
      }
    };

    const report = await runDoc({
      doc: denoDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const runtimePage = await readFile(path.join(outputDir, 'deno', 'pages', 'runtime.html'), 'utf8');
    const apiPage = await readFile(path.join(outputDir, 'deno', 'pages', 'api', 'deno', '~', 'Deno.readTextFile.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'deno', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'deno', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.deno.com/runtime/manual/old');
    expect(fetchedUrls).not.toContain('https://docs.deno.com/api/deno/~/Deno.Reader.prototype');
    expect(runtimePage).toContain('data-language="ts"');
    expect(runtimePage).toContain('href="runtime/reference/cli.html"');
    expect(apiPage).toContain('<h1>Deno.readTextFile</h1>');
    expect(apiPage).not.toContain('breadcrumbs');
    expect(indexContent).toContain('"name": "Deno.readTextFile"');
    expect(indexContent).toContain('"type": "API"');
    expect(indexContent).toContain('"type": "CLI"');
    expect(manifestContent).toContain('"version": "2.4.4"');
  });
});
