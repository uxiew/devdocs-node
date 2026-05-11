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
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-mdn-extended-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 MDN fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createMdnPage(title: string, body: string): string {
  return [
    '<html><head><meta name="description" content="MDN fixture"></head><body>',
    '<main id="content">',
    `<h1>${title}</h1>`,
    body,
    '<footer class="article-footer"><time datetime="2026-05-11">May 11, 2026</time></footer>',
    '</main>',
    '</body></html>'
  ].join('');
}

/**
 * @description 创建 fixture fetcher。
 * @param htmlByUrl URL 到 HTML 的映射。
 * @param fetchedUrls 记录已抓取 URL。
 * @returns fetcher。
 */
function createFetcher(htmlByUrl: Map<string, string>, fetchedUrls: string[]): Fetcher {
  return {
    /**
     * @description 返回 fixture HTML。
     * @param url 页面 URL。
     * @returns HTML。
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
     * @description 当前测试不需要 JSON。
     * @returns 永不返回。
     */
    async fetchJson<T>(): Promise<T> {
      throw new Error('Unexpected JSON fetch');
    }
  };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('extended MDN family definitions', () => {
  it('should crawl SVG pages with original SVG entry semantics', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('mdn-svg');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('mdn-svg doc definition is not registered');
    }

    const fetchedUrls: string[] = [];
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/SVG/',
        createMdnPage(
          'SVG: Scalable Vector Graphics',
          [
            '<a href="/en-US/docs/Web/SVG/Reference/Element/circle">circle</a>',
            '<a href="/en-US/docs/Web/SVG/Reference/Attribute/fill">fill</a>',
            '<a href="/en-US/docs/Web/SVG/Guides/Content_type">Content type</a>',
            '<a href="/en-US/docs/Web/SVG">SVG duplicate root</a>'
          ].join('')
        )
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/circle',
        createMdnPage('<circle>', '<p>Circle element.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/fill',
        createMdnPage('fill', '<p>Fill attribute.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/Content_type',
        createMdnPage('Content type', '<h2 id="angle"><span>Angle</span></h2><dl><dt>&lt;angle&gt;</dt><dd>Angle value.</dd></dl>')
      ]
    ]);

    const report = await runDoc({
      doc,
      fetcher: createFetcher(htmlByUrl, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'mdn-svg', 'index.json'), 'utf8')) as SearchEntry[];

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls.filter((url) => url === 'https://developer.mozilla.org/en-US/docs/Web/SVG/')).toHaveLength(2);
    expect(fetchedUrls).not.toContain('https://developer.mozilla.org/en-US/docs/Web/SVG/en-US/docs/Web/SVG');
    expect(entries).toContainEqual(expect.objectContaining({ name: '<circle>', path: 'Reference/Element/circle', type: 'Elements' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'fill', path: 'Reference/Attribute/fill', type: 'Attributes' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'angle', path: 'Guides/Content_type#angle', type: 'Guides' }));
  });

  it('should crawl WebExtensions pages and classify manifest/API namespaces', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('mdn-web-extensions');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('mdn-web-extensions doc definition is not registered');
    }

    const fetchedUrls: string[] = [];
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/',
        createMdnPage(
          'Browser extensions',
          [
            '<a href="/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/content_scripts">content_scripts</a>',
            '<a href="/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest">webRequest</a>',
            '<a href="/en-US/docs/Mozilla/Add-ons/WebExtensions/contributors.txt">contributors</a>'
          ].join('')
        )
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/content_scripts',
        createMdnPage('content_scripts', '<p>Manifest key.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest',
        createMdnPage('webRequest', '<p>webRequest API.</p>')
      ]
    ]);

    const report = await runDoc({
      doc,
      fetcher: createFetcher(htmlByUrl, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'mdn-web-extensions', 'index.json'), 'utf8')) as SearchEntry[];

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/contributors.txt');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'content_scripts', path: 'manifest.json/content_scripts', type: 'manifest.json' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'webRequest', path: 'API/webRequest', type: 'webRequest' }));
  });

  it('should crawl XSLT and XPath pages with original name/type rules', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('mdn-xslt-xpath');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('mdn-xslt-xpath doc definition is not registered');
    }

    const fetchedUrls: string[] = [];
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/XML/XSLT',
        createMdnPage('XSLT', '<a href="/en-US/docs/Web/XML/XSLT/Reference/Element/apply-templates">apply templates</a>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/XML/XPath',
        createMdnPage('XPath', '<a href="/en-US/docs/Web/XML/XPath/Reference/Functions/contains">contains</a>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/XML/XSLT/Reference/Element/apply-templates',
        createMdnPage('<xsl:apply-templates>', '<h3 id="usage">Usage</h3><p>Apply templates.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/XML/XPath/Reference/Functions/contains',
        createMdnPage('contains', '<p>XPath function.</p>')
      ]
    ]);

    const report = await runDoc({
      doc,
      fetcher: createFetcher(htmlByUrl, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'mdn-xslt-xpath', 'index.json'), 'utf8')) as SearchEntry[];
    const xsltPage = await readFile(path.join(outputDir, 'mdn-xslt-xpath', 'pages', 'XSLT', 'Reference', 'Element', 'apply-templates.html'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(xsltPage).toContain('<h2 id="usage">Usage</h2>');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'xsl:apply-templates', path: 'XSLT/Reference/Element/apply-templates', type: 'XSLT Elements' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'contains()', path: 'XPath/Reference/Functions/contains', type: 'XPath Functions' }));
  });
});
