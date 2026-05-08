import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition, Fetcher } from '../src/domain/contracts.js';
import { mdnCssDefinition, mdnDomDefinition, mdnHtmlDefinition } from '../src/scrapers/mdn-web.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-mdn-web-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建带 MDN 页脚版本信息的页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createMdnPage(title: string, body: string): string {
  return [
    '<html>',
    `<head><meta name="description" content="${title} docs"></head>`,
    '<body><main id="content">',
    `<h1>${title}</h1>`,
    body,
    '<iframe src="https://example.com/interactive"></iframe>',
    '<section class="Quick_links"><a href="#">Quick</a></section>',
    '<p class="article-footer__last-modified"><time datetime="2026-04-02T00:00:00.000Z">Apr 2, 2026</time></p>',
    '</main></body></html>'
  ].join('');
}

/**
 * @description 基于 URL 到 HTML 的映射创建 fixture fetcher。
 * @param htmlByUrl fixture 页面映射。
 * @param fetchedUrls 记录实际拉取 URL。
 * @returns Fetcher 实现。
 */
function createFixtureFetcher(htmlByUrl: Map<string, string>, fetchedUrls: string[]): Fetcher {
  return {
    /**
     * @description 返回指定 fixture 页面。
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
     * @description MDN fixture 不需要 JSON 请求。
     */
    async fetchJson<T>(): Promise<T> {
      throw new Error('fetchJson should not be called');
    }
  };
}

/**
 * @description 运行单个 MDN fixture 文档。
 * @param doc 文档定义。
 * @param htmlByUrl fixture 页面映射。
 * @returns 输出目录和已请求 URL。
 */
async function runMdnFixture(doc: DocDefinition, htmlByUrl: Map<string, string>) {
  const outputDir = await createTempDir();
  const fetchedUrls: string[] = [];

  const report = await runDoc({
    doc,
    fetcher: createFixtureFetcher(htmlByUrl, fetchedUrls),
    writer: new FileArtifactWriter(outputDir)
  });

  return { outputDir, fetchedUrls, report };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('MDN Web family definitions', () => {
  it('should crawl Web APIs pages and classify interface members', async () => {
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/API/',
        createMdnPage(
          'Web APIs',
          [
            '<a href="/en-US/docs/Web/API/Document">Document</a>',
            '<a href="/en-US/docs/Web/API/Element">Element</a>',
            '<a href="/en-US/docs/Web/API/Window">Window</a>'
          ].join('')
        )
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/API/Document',
        createMdnPage('Document', '<a href="/en-US/docs/Web/API/Document/querySelector">querySelector</a><a href="/en-US/docs/Web/CSS/color">CSS</a>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/API/Document/querySelector',
        createMdnPage('Document: querySelector() method', '<section><p>Selects an element.</p></section>')
      ],
      ['https://developer.mozilla.org/en-US/docs/Web/API/Element', createMdnPage('Element', '<p>Element API.</p>')],
      ['https://developer.mozilla.org/en-US/docs/Web/API/Window', createMdnPage('Window', '<p>Window API.</p>')]
    ]);

    const { outputDir, fetchedUrls, report } = await runMdnFixture(mdnDomDefinition, htmlByUrl);
    const indexContent = await readFile(path.join(outputDir, 'mdn-dom', 'index.json'), 'utf8');
    const documentPage = await readFile(path.join(outputDir, 'mdn-dom', 'pages', 'Document.html'), 'utf8');

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://developer.mozilla.org/en-US/docs/Web/CSS/color');
    expect(documentPage).toContain('href="Document/querySelector.html"');
    expect(documentPage).toContain('View example');
    expect(documentPage).not.toContain('Quick_links');
    expect(indexContent).toContain('"name": "Document.querySelector()"');
    expect(indexContent).toContain('"type": "Document"');
  });

  it('should crawl CSS Reference pages and normalize legacy property URLs', async () => {
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/CSS/Reference',
        createMdnPage(
          'CSS reference',
          [
            '<a href="/en-US/docs/Web/CSS/color">color</a>',
            '<a href="/en-US/docs/Web/CSS/Reference/At-rules/@media">@media</a>',
            '<a href="/en-US/docs/Web/CSS/Reference/Selectors/:hover">:hover</a>',
            '<a href="/en-US/docs/Web/CSS">CSS root</a>'
          ].join('')
        )
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/color',
        createMdnPage('color CSS property', '<p>Sets foreground color.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media',
        createMdnPage('@media CSS at-rule', '<p>Media query rule.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/:hover',
        createMdnPage(':hover CSS pseudo-class', '<p>Hover state.</p>')
      ]
    ]);

    const { outputDir, fetchedUrls, report } = await runMdnFixture(mdnCssDefinition, htmlByUrl);
    const rootPage = await readFile(path.join(outputDir, 'mdn-css', 'pages', 'Reference.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'mdn-css', 'index.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://developer.mozilla.org/en-US/docs/Web/CSS');
    expect(rootPage).toContain('href="Reference/Properties/color.html"');
    expect(indexContent).toContain('"name": "color"');
    expect(indexContent).toContain('"type": "At-rules"');
    expect(indexContent).toContain('"type": "Pseudo-classes"');
  });

  it('should crawl HTML Reference pages and add heading element aliases', async () => {
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference',
        createMdnPage(
          'HTML reference',
          [
            '<a href="/en-US/docs/Web/HTML/Reference/Elements/a">a</a>',
            '<a href="/en-US/docs/Web/HTML/Element/h1">h1</a>',
            '<a href="/en-US/docs/Web/HTML/Reference/Global_attributes/class">class</a>',
            '<a href="/en-US/docs/Web/HTML">HTML root</a>'
          ].join('')
        )
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a',
        createMdnPage('&lt;a&gt; HTML anchor element', '<section><p>Anchor element.</p></section>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/Heading_Elements',
        createMdnPage('Heading elements', '<p>h1 through h6.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/class',
        createMdnPage('class global attribute', '<p>CSS class names.</p>')
      ]
    ]);

    const { outputDir, fetchedUrls, report } = await runMdnFixture(mdnHtmlDefinition, htmlByUrl);
    const rootPage = await readFile(path.join(outputDir, 'mdn-html', 'pages', 'Reference.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'mdn-html', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'mdn-html', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://developer.mozilla.org/en-US/docs/Web/HTML');
    expect(rootPage).toContain('href="Reference/Elements/a.html"');
    expect(rootPage).toContain('href="Reference/Elements/Heading_Elements.html"');
    expect(indexContent).toContain('"name": "<a>"');
    expect(indexContent).toContain('"name": "<h1>"');
    expect(indexContent).toContain('"name": "class (attribute)"');
    expect(manifestContent).toContain('"version": "2026-04-02T00:00:00.000Z"');
  });
});
