import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { playwrightDefinition } from '../src/scrapers/playwright.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-playwright-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Docusaurus 风格 Playwright 页面。
 * @param title 页面标题。
 * @param active 当前侧边栏文本。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createPlaywrightPage(title: string, active: string, body: string): string {
  return [
    '<html><body>',
    `<nav><a class="menu__link menu__link--active">${active}</a></nav>`,
    '<article><div class="markdown">',
    `<h1>${title}<a class="hash-link" href="#">#</a></h1>`,
    body,
    '</div></article>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('playwrightDefinition', () => {
  it('should crawl Playwright Docusaurus pages and clean token-line code blocks', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/@playwright/test/latest', JSON.stringify({ version: '1.59.1' })],
      [
        'https://playwright.dev/docs/intro',
        createPlaywrightPage(
          'Installation',
          'Getting Started',
          [
            '<a class="menu__link" href="/docs/writing-tests">Writing tests</a>',
            '<a class="menu__link" href="/docs/api/class-page">Page</a>',
            '<h2 id="install">Install<a class="hash-link" href="#install">#</a></h2>',
            '<div class="theme-code-block"><pre class="language-js"><code><span class="token-line">npm init playwright@latest</span></code></pre></div>'
          ].join('')
        )
      ],
      [
        'https://playwright.dev/docs/writing-tests',
        createPlaywrightPage(
          'Writing tests',
          'Writing tests',
          [
            '<div class="alert"><svg></svg><p>Tip</p></div>',
            '<pre><span class="token-line">&lt;button&gt;Submit&lt;/button&gt;</span></pre>',
            '<a href="/docs/intro#install">Install</a>'
          ].join('')
        )
      ],
      [
        'https://playwright.dev/docs/api/class-page',
        createPlaywrightPage(
          'Page',
          'API',
          [
            '<font>Added in: v1.9</font>',
            '<x-search>page.click</x-search>',
            '<h2 id="click">click</h2>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 Playwright fixture 页面。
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
      doc: playwrightDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const introPage = await readFile(path.join(outputDir, 'playwright', 'pages', 'intro.html'), 'utf8');
    const writingPage = await readFile(path.join(outputDir, 'playwright', 'pages', 'writing-tests.html'), 'utf8');
    const apiPage = await readFile(path.join(outputDir, 'playwright', 'pages', 'api', 'class-page.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'playwright', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'playwright', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://playwright.dev/docs/api/class-page');
    expect(introPage).toContain('data-language="js"');
    expect(introPage).toContain('href="writing-tests.html"');
    expect(writingPage).toContain('<blockquote><p>Tip</p></blockquote>');
    expect(writingPage).toContain('data-language="html"');
    expect(writingPage).toContain('href="intro.html#install"');
    expect(apiPage).not.toContain('Added in');
    expect(apiPage).not.toContain('x-search');
    expect(indexContent).toContain('"name": "click"');
    expect(indexContent).toContain('"type": "API: Page"');
    expect(manifestContent).toContain('"version": "1.59.1"');
  });
});
