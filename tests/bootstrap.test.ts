import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { bootstrapDefinition } from '../src/scrapers/bootstrap.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-bootstrap-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Bootstrap v5 fixture 页面。
 * @param title 页面标题。
 * @param body `.bd-content` 主体。
 * @param sidebarLinks sidebar 链接。
 * @returns 完整 HTML。
 */
function createBootstrapPage(title: string, body: string, sidebarLinks: string[]): string {
  return [
    '<html><head><meta name="description" content="Bootstrap docs"></head><body>',
    '<main class="bd-main">',
    `<div class="bd-intro"><a class="btn" href="https://github.com/twbs/bootstrap">View on GitHub</a><h1 class="bd-title">${title}</h1></div>`,
    '<nav class="bd-sidebar">',
    sidebarLinks.map((href) => `<a href="${href}">${href}</a>`).join(''),
    '</nav>',
    '<div class="bd-toc"><a href="#local">Local toc</a></div>',
    `<div class="bd-content">${body}</div>`,
    '</main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('bootstrapDefinition', () => {
  it('should crawl Bootstrap v5 docs, clean examples and collect component entries', async () => {
    const outputDir = await createTempDir();
    const sidebarLinks = [
      '/docs/5.3/components/modal',
      '/docs/5.3/utilities/text/',
      '/docs/5.3/about/overview/'
    ];
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/bootstrap/latest', JSON.stringify({ version: '5.3.8' })],
      [
        'https://getbootstrap.com/docs/5.3/getting-started/introduction/',
        createBootstrapPage(
          'Get started with Bootstrap',
          [
            '<h2 id="quick-start">Quick start<a class="anchor-link" href="#quick-start"> #</a></h2>',
            '<div class="bd-code-snippet"><button class="btn-clipboard">Copy</button><div class="highlight"><pre class="language-html"><code class="language-html">&lt;div&gt;Hello&lt;/div&gt;</code></pre></div></div>'
          ].join(''),
          sidebarLinks
        )
      ],
      [
        'https://getbootstrap.com/docs/5.3/components/modal/',
        createBootstrapPage(
          'Modal',
          [
            '<div class="bd-example">visual demo</div>',
            '<h2 id="methods">Methods<a class="anchor-link" href="#methods"> #</a></h2>',
            '<h3 id="events">Events</h3>',
            '<p><a href="/docs/5.3/utilities/text/">Text utilities</a></p>',
            '<table><thead><tr><th>Method</th><th>Description</th></tr></thead><tbody><tr><td><code>dispose</code></td><td>Destroy</td></tr></tbody></table>',
            '<table><thead><tr><th>Event</th><th>Description</th></tr></thead><tbody><tr><td><code>shown.bs.modal</code></td><td>Shown</td></tr></tbody></table>'
          ].join(''),
          sidebarLinks
        )
      ],
      [
        'https://getbootstrap.com/docs/5.3/utilities/text/',
        createBootstrapPage('Text', '<h2 id="font-size">Font size</h2>', sidebarLinks)
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Bootstrap fixture 页面。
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
       * @description 返回 npm latest fixture。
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
      doc: bootstrapDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(
      path.join(outputDir, 'bootstrap', 'pages', 'getting-started', 'introduction.html'),
      'utf8'
    );
    const modalPage = await readFile(path.join(outputDir, 'bootstrap', 'pages', 'components', 'modal.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'bootstrap', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'bootstrap', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://getbootstrap.com/docs/5.3/about/overview/');
    expect(rootPage).toContain('<h1>Bootstrap</h1>');
    expect(rootPage).toContain('data-language="html"');
    expect(rootPage).not.toContain('btn-clipboard');
    expect(modalPage).not.toContain('bd-example');
    expect(modalPage).toContain('href="../utilities/text.html"');
    expect(modalPage).toContain('id="dispose-method"');
    expect(indexContent).toContain('"name": "Modal"');
    expect(indexContent).toContain('"type": "Components: Modal"');
    expect(indexContent).toContain('"name": "dispose (Method)"');
    expect(indexContent).toContain('"name": "shown.bs.modal (Event)"');
    expect(manifestContent).toContain('"version": "5.3.8"');
  });
});
