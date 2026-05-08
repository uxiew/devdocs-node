import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { puppeteerDefinition } from '../src/scrapers/puppeteer.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-puppeteer-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('puppeteerDefinition', () => {
  it('should transform Puppeteer GitHub API markdown and collect class member entries', async () => {
    const outputDir = await createTempDir();
    const apiUrl = 'https://github.com/puppeteer/puppeteer/blob/v7.1.0/docs/api.md';
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/puppeteer/latest', JSON.stringify({ version: '7.1.0' })],
      [
        apiUrl,
        [
          '<html><body><article class="markdown-body">',
          '<h1>Puppeteer API</h1>',
          '<ul><li>v6</li></ul>',
          '<ul><li>v5</li></ul>',
          '<h5>Table of Contents</h5>',
          '<ul><li>toc</li></ul>',
          '<h3 id="class-page">Class: Page</h3>',
          '<p>Page docs.</p>',
          '<h4 id="page-click">click(selector, options)</h4>',
          "<h4 id=\"page-event-request\">event: 'request'</h4>",
          '<h3 id="class-browser">Class: Browser</h3>',
          '<h4 id="browser-close">close()</h4>',
          '</article></body></html>'
        ].join('')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Puppeteer fixture 页面。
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
      doc: puppeteerDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const page = await readFile(path.join(outputDir, 'puppeteer', 'pages', 'index.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'puppeteer', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'puppeteer', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(1);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain(apiUrl);
    expect(page).toContain('<h1>Puppeteer Documentation</h1>');
    expect(page).toContain('<h2 id="class-page">Class: Page</h2>');
    expect(page).toContain('<h3 id="page-click">click(selector, options)</h3>');
    expect(page).not.toContain('Table of Contents');
    expect(indexContent).toContain('"name": "Page"');
    expect(indexContent).toContain('"name": "click()"');
    expect(indexContent).toContain('"name": "Page event: request"');
    expect(indexContent).toContain('"type": "Browser"');
    expect(manifestContent).toContain('"version": "7.1.0"');
  });
});
