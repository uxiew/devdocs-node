import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-esbuild-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 esbuild fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createEsbuildPage(title: string, body: string): string {
  return [
    '<html><body>',
    '<nav><a href="/api/">API</a><a href="/getting-started/">Getting Started</a></nav>',
    '<main>',
    `<h1>${title}</h1>`,
    body,
    '</main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('esbuildDefinition', () => {
  it('should crawl esbuild pages and collect h2/h3 entries like the original scraper', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('esbuild');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('esbuild doc definition is not registered');
    }

    const htmlByUrl = new Map<string, string>([
      [
        'https://esbuild.github.io/',
        createEsbuildPage(
          'esbuild',
          '<h2 id="overview"><a class="permalink">#</a>Overview</h2><figure class="bench">benchmark</figure>'
        )
      ],
      [
        'https://esbuild.github.io/api/',
        createEsbuildPage(
          'API',
          '<div class="switcher">tabs</div><h2 id="build">#Build</h2><h3 id="transform">Transform</h3><pre class="cli">esbuild app.js</pre><pre class="go">api.Build()</pre>'
        )
      ],
      [
        'https://esbuild.github.io/getting-started/',
        createEsbuildPage('Getting Started', '<h2 id="install">Install</h2><pre>npm install esbuild</pre>')
      ]
    ]);
    const fetcher: Fetcher = {
      /**
       * @description 返回 esbuild fixture。
       * @param url 请求 URL。
       * @returns fixture HTML。
       */
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 当前测试不需要 JSON。
       * @returns 永不返回。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Unexpected JSON fetch');
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'esbuild', 'index.json'), 'utf8')) as SearchEntry[];
    const apiPage = await readFile(path.join(outputDir, 'esbuild', 'pages', 'api.html'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Build', path: 'api#build', type: 'API' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Transform', path: 'api#transform', type: 'API' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Install', path: 'getting-started#install', type: 'Getting Started' }));
    expect(apiPage).not.toContain('class="switcher"');
    expect(apiPage).toContain('data-language="sh"');
    expect(apiPage).toContain('data-language="go"');
  });
});
