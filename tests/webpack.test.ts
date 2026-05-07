import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { webpackDefinition } from '../src/scrapers/webpack.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-webpack-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造 Webpack 文档导航。
 * @returns 导航 HTML。
 */
function createNav(): string {
  return [
    '<nav>',
    '  <a href="/concepts/">Concepts</a>',
    '  <a href="/guides/">Guides</a>',
    '  <a href="/api/">API</a>',
    '  <a href="/api/module-methods/">Module Methods</a>',
    '  <a href="/api/parser/">Parser</a>',
    '  <a href="/configuration/">Configuration</a>',
    '  <a href="/configuration/devtool/">Devtool</a>',
    '  <a href="/loaders/">Loaders</a>',
    '  <a href="/plugins/">Plugins</a>',
    '  <a href="/guides/printable/">Printable</a>',
    '  <a href="/migrate/5/">Migrate</a>',
    '</nav>'
  ].join('');
}

/**
 * @description 构造 Webpack markdown 页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createPage(title: string, body: string): string {
  return [
    '<html><body>',
    createNav(),
    '<main><div class="markdown">',
    `  <h1>${title}</h1>`,
    '  <div id="md-content">',
    body,
    '  </div>',
    '</div></main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

describe('webpackDefinition', () => {
  it('should crawl multi-section docs, clean pages and collect complex entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://webpack.js.org/guides/',
        createPage('Guides', '<p>Guides root.</p><a href="/guides/getting-started/">Start</a>')
      ],
      ['https://webpack.js.org/concepts/', createPage('Concepts', '<p>Concepts root.</p>')],
      ['https://webpack.js.org/api/', createPage('Introduction', '<p>API root.</p>')],
      [
        'https://webpack.js.org/api/module-methods/',
        createPage(
          'Module Methods',
          [
            '<h2><span id="es6-recommended"></span>ES6</h2>',
            '<h3><span id="import"></span>import</h3>',
            '<h3><span id="import-1"></span>import()</h3>',
            '<pre><code class="language-js">import value from \'x\'</code></pre>'
          ].join('')
        )
      ],
      [
        'https://webpack.js.org/api/parser/',
        createPage('JavascriptParser Hooks', '<h3><span id="evaluate"></span>evaluate</h3>')
      ],
      [
        'https://webpack.js.org/configuration/',
        createPage('Configuration', '<p>Configuration root.</p>')
      ],
      [
        'https://webpack.js.org/configuration/devtool/',
        createPage(
          'Devtool',
          [
            '<h2><span id="devtool"></span>devtool<a href="#devtool"><span class="header-link"></span></a></h2>',
            '<div class="tip-content"><p>Tip wrapper.</p></div>',
            '<p class="page__edit">Edit this page</p>',
            '<h2 class="!font-sans">8 Contributors</h2>',
            '<pre><code class="language-jsx">export default {}</code></pre>'
          ].join('')
        )
      ],
      ['https://webpack.js.org/loaders/', createPage('Loaders', '<p>Loaders root.</p>')],
      ['https://webpack.js.org/plugins/', createPage('Plugins', '<p>Plugins root.</p>')],
      [
        'https://webpack.js.org/guides/getting-started/',
        createPage('Getting Started', '<p>Getting started.</p>')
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
        return { version: '5.106.2' } as T;
      }
    };

    const report = await runDoc({
      doc: webpackDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const guidesPage = await readFile(path.join(outputDir, 'webpack', 'pages', 'guides.html'), 'utf8');
    const devtoolPage = await readFile(
      path.join(outputDir, 'webpack', 'pages', 'configuration', 'devtool.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'webpack', 'index.json'), 'utf8');
    const manifestContent = await readFile(
      path.join(outputDir, 'webpack', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(10);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://webpack.js.org/guides/printable/');
    expect(fetchedUrls).not.toContain('https://webpack.js.org/migrate/5/');
    expect(guidesPage).toContain('<h1>webpack</h1>');
    expect(devtoolPage).toContain('data-language="js"');
    expect(devtoolPage).not.toContain('page__edit');
    expect(devtoolPage).not.toContain('Contributors');
    expect(indexContent).toContain('"name": "webpack"');
    expect(indexContent).toContain('"type": "Guides"');
    expect(indexContent).toContain('"name": "devtool"');
    expect(indexContent).toContain('"path": "configuration/devtool#devtool"');
    expect(indexContent).toContain('"name": "Module Methods: import()"');
    expect(indexContent).toContain('"path": "api/module-methods#import-1"');
    expect(indexContent).not.toContain('JavascriptParser Hooks: evaluate');
    expect(manifestContent).toContain('"version": "5.106.2"');
  });
});
