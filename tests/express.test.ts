import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { expressDefinition } from '../src/scrapers/express.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-express-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造 Express 站点最小导航。
 * @returns 导航 HTML。
 */
function createNav(): string {
  return [
    '<div id="navmenu">',
    '  <ul class="submenu-content">',
    '    <li><a href="/en/starter/installing.html">Installing</a></li>',
    '    <li><a href="/en/guide/routing.html">Routing</a></li>',
    '    <li><a href="/en/advanced/developing-template-engines.html">Template engines</a></li>',
    '    <li><a href="/en/resources/middleware.html">Middleware resources</a></li>',
    '  </ul>',
    '</div>'
  ].join('');
}

/**
 * @description 构造普通 Express 指南页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createGuidePage(title: string, body: string): string {
  return [
    '<html><body>',
    createNav(),
    '<main class="content">',
    `  <h1>${title}</h1>`,
    body,
    '</main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

describe('expressDefinition', () => {
  it('should crawl complex express docs, classify paths and extract API entries', async () => {
    const outputDir = await createTempDir();
    const apiHtml = [
      '<html><body>',
      createNav(),
      '<main><div id="api-doc">',
      '  <h1>5.x API</h1>',
      '  <header>API header</header>',
      '  <h2 id="express">express()</h2>',
      '  <h3 id="express.methods">Methods</h3>',
      '  <section><h3 id="express.json">express.json([options])</h3><p>JSON middleware.</p></section>',
      '  <h2 id="app">Application</h2>',
      '  <h3 id="app.methods">Methods</h3>',
      '  <section><h3 id="app.all">app.all(path, callback)</h3><p>Register a route.</p></section>',
      '  <h2 id="middleware">Middleware</h2>',
      '  <section><h3 id="router.use">router.use([path], middleware)</h3><p>Skipped under Middleware.</p></section>',
      '  <div class="highlighter-rouge"><pre><code class="language-js">app.get(\'/\', fn)</code></pre></div>',
      '  <a href="/en/4x/api.html#app.all">old api link</a>',
      '</div></main>',
      '</body></html>'
    ].join('');
    const htmlByUrl = new Map<string, string>([
      ['https://expressjs.com/en/5x/api.html', apiHtml],
      [
        'https://expressjs.com/en/starter/installing.html',
        createGuidePage(
          'Installing',
          '<p>Install Express.</p><a href="/en/5x/api.html#app.all">API</a>'
        )
      ],
      [
        'https://expressjs.com/en/guide/routing.html',
        createGuidePage('Routing', '<p>Routing guide.</p>')
      ],
      [
        'https://expressjs.com/en/advanced/developing-template-engines.html',
        createGuidePage('Developing template engines for Express', '<p>Advanced guide.</p>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        return { version: '5.2.1' } as T;
      }
    };

    const report = await runDoc({
      doc: expressDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const apiPage = await readFile(path.join(outputDir, 'express', 'pages', 'index.html'), 'utf8');
    const installingPage = await readFile(
      path.join(outputDir, 'express', 'pages', 'starter', 'installing.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'express', 'index.json'), 'utf8');
    const manifestContent = await readFile(
      path.join(outputDir, 'express', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://expressjs.com/en/resources/middleware.html');
    expect(apiPage).not.toContain('<h1>5.x API</h1>');
    expect(apiPage).toContain('data-language="js"');
    expect(apiPage).toContain('href="#app.all"');
    expect(installingPage).toContain('href="../index.html#app.all"');
    expect(indexContent).toContain('"name": "1. Installing"');
    expect(indexContent).toContain('"type": "Getting started"');
    expect(indexContent).toContain('"name": "2. Routing"');
    expect(indexContent).toContain('"type": "Guide"');
    expect(indexContent).toContain('"type": "Advanced topics"');
    expect(indexContent).toContain('"name": "app.all()"');
    expect(indexContent).toContain('"type": "Application"');
    expect(indexContent).toContain('"name": "Middleware"');
    expect(indexContent).not.toContain('router.use()');
    expect(manifestContent).toContain('"version": "5.2.1"');
  });
});
