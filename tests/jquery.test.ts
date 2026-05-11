import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import {
  jqueryDefinition,
  jqueryMobileDefinition,
  jqueryUiDefinition
} from '../src/scrapers/jquery.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-jquery-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 jQuery API 当前站点形态 fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @param links sidebar 链接。
 * @param categories entry-meta 分类。
 * @returns 完整 HTML。
 */
function createJQueryPage(
  title: string,
  body: string,
  links: string[] = [],
  categories: string[] = []
): string {
  const sidebar = links.map((href) => `<a href="${href}">${href}</a>`).join('');
  const categoryHtml = categories
    .map((category) => `<span class="category"><a href="#">${category}</a></span>`)
    .join('');

  return [
    '<html><body>',
    `<aside id="sidebar">${sidebar}</aside>`,
    '<main id="content"><article>',
    `<header class="entry-header"><h1 class="entry-title"><span>${title}</span></h1></header>`,
    `<div class="entry-meta">${categoryHtml}</div>`,
    body,
    '</article></main>',
    '</body></html>'
  ].join('');
}

/**
 * @description 创建可复用的 fixture fetcher。
 * @param htmlByUrl URL 到 HTML 的映射。
 * @param fetchedUrls 收集实际请求 URL。
 * @returns Fetcher。
 */
function createFixtureFetcher(htmlByUrl: Map<string, string>, fetchedUrls: string[]): Fetcher {
  return {
    /**
     * @description 返回 fixture HTML。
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
     * @description 返回 fixture npm 元数据。
     * @param url npm registry URL。
     * @returns 版本 JSON。
     */
    async fetchJson<T>(url: string): Promise<T> {
      if (url === 'https://registry.npmjs.org/jquery/latest') {
        return { version: '4.0.0' } as T;
      }

      if (url === 'https://registry.npmjs.org/jquery-ui/latest') {
        return { version: '1.14.1' } as T;
      }

      throw new Error(`Unexpected JSON URL: ${url}`);
    }
  };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('jQuery family definitions', () => {
  it('should crawl jQuery core docs, clean syntaxhighlighter blocks and classify entries', async () => {
    const outputDir = await createTempDir();
    const fetchedUrls: string[] = [];
    const htmlByUrl = new Map<string, string>([
      [
        'https://api.jquery.com/',
        createJQueryPage(
          'jQuery API',
          '<h1 class="page-title">jQuery API</h1><p>Root.</p>',
          ['/addClass/', '/category/ajax/', '/category/version/1.0/', '/deprecated/foo/', '/index/index']
        )
      ],
      [
        'https://api.jquery.com/index/index',
        createJQueryPage('.index()', '<p>Index API.</p>', [], ['Miscellaneous'])
      ],
      [
        'https://api.jquery.com/addClass',
        createJQueryPage(
          '.addClass()',
          [
            '<div class="syntaxhighlighter javascript"><table><td class="code"><div class="line">$( "p" ).addClass( "x" );</div></td></table></div>',
            '<p><a href="/category/ajax/">Ajax category</a></p>'
          ].join(''),
          [],
          ['Manipulation']
        )
      ],
      [
        'https://api.jquery.com/category/ajax',
        createJQueryPage('Category: Ajax', '<p>Ajax APIs.</p>', [], ['Ajax'])
      ]
    ]);

    const report = await runDoc({
      doc: jqueryDefinition,
      fetcher: createFixtureFetcher(htmlByUrl, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'jquery', 'pages', 'index.html'), 'utf8');
    const addClassPage = await readFile(path.join(outputDir, 'jquery', 'pages', 'addClass.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'jquery', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'jquery', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://api.jquery.com/category/version/1.0');
    expect(fetchedUrls).not.toContain('https://api.jquery.com/deprecated/foo');
    expect(rootPage).not.toContain('page-title');
    expect(addClassPage).not.toContain('entry-meta');
    expect(addClassPage).toContain('data-language="javascript"');
    expect(addClassPage).toContain('href="category/ajax.html"');
    expect(indexContent).toContain('"name": ".addClass()"');
    expect(indexContent).toContain('"type": "Manipulation"');
    expect(indexContent).toContain('"type": "Categories"');
    expect(manifestContent).toContain('"version": "4.0.0"');
  });

  it('should crawl jQuery UI docs and keep widget/effect precedence', async () => {
    const outputDir = await createTempDir();
    const fetchedUrls: string[] = [];
    const htmlByUrl = new Map<string, string>([
      [
        'https://api.jqueryui.com/category/all',
        createJQueryPage('Category: All', '<p>All UI APIs.</p>', ['/accordion/', '/addClass/', '/theming', '/1.12/accordion'], ['Widgets'])
      ],
      [
        'https://api.jqueryui.com/accordion',
        createJQueryPage('Accordion Widget', '<p>Accordion.</p>', [], ['Widgets'])
      ],
      [
        'https://api.jqueryui.com/addClass',
        createJQueryPage('addClass', '<p>Effect method.</p>', [], ['Effects', 'Methods'])
      ]
    ]);

    const report = await runDoc({
      doc: jqueryUiDefinition,
      fetcher: createFixtureFetcher(htmlByUrl, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });

    const indexContent = await readFile(path.join(outputDir, 'jqueryui', 'index.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://api.jqueryui.com/theming');
    expect(fetchedUrls).not.toContain('https://api.jqueryui.com/1.12/accordion');
    expect(indexContent).toContain('"name": "Accordion"');
    expect(indexContent).toContain('"type": "Widgets"');
    expect(indexContent).toContain('"type": "Effects"');
  });

  it('should crawl jQuery Mobile docs, replace select path and normalize event names', async () => {
    const outputDir = await createTempDir();
    const fetchedUrls: string[] = [];
    const htmlByUrl = new Map<string, string>([
      ['https://jquerymobile.com/', '<html><body><span>Version 1.4.5</span></body></html>'],
      [
        'https://api.jquerymobile.com/category/all',
        createJQueryPage('Category: All', '<p>All mobile APIs.</p>', ['/button/', '/tap/', '/select/', '/tabs', '/icons/foo'], ['Widgets'])
      ],
      [
        'https://api.jquerymobile.com/button',
        createJQueryPage('Button Widget', '<p>Button.</p>', [], ['Widgets'])
      ],
      [
        'https://api.jquerymobile.com/tap',
        createJQueryPage('tap', '<p>Tap event.</p>', [], ['Events'])
      ],
      [
        'https://api.jquerymobile.com/selectmenu',
        createJQueryPage('Selectmenu Widget', '<p>Selectmenu.</p>', [], ['Widgets'])
      ]
    ]);

    const report = await runDoc({
      doc: jqueryMobileDefinition,
      fetcher: createFixtureFetcher(htmlByUrl, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });

    const indexContent = await readFile(path.join(outputDir, 'jquerymobile', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'jquerymobile', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://api.jquerymobile.com/selectmenu');
    expect(fetchedUrls).not.toContain('https://api.jquerymobile.com/tabs');
    expect(fetchedUrls).not.toContain('https://api.jquerymobile.com/icons/foo');
    expect(jqueryMobileDefinition.shouldVisit?.('https://api.jquerymobile.com/buttonMarkup')).toBe(false);
    expect(jqueryMobileDefinition.canonicalizeUrl?.('https://api.jquerymobile.com/theming/css-framework')).toBe(
      'https://api.jquerymobile.com/classes'
    );
    expect(indexContent).toContain('"name": "Button"');
    expect(indexContent).toContain('"name": "tap event"');
    expect(indexContent).toContain('"type": "Events"');
    expect(manifestContent).toContain('"version": "1.4.5"');
  });
});
