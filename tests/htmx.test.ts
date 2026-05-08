import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { htmxDefinition } from '../src/scrapers/htmx.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-htmx-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 htmx fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createHtmxPage(title: string, body: string): string {
  return `<html><body><main class="content"><h1>${title}</h1>${body}</main></body></html>`;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('htmxDefinition', () => {
  it('should crawl htmx docs, skip essays and collect code heading entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/htmx.org/latest', JSON.stringify({ version: '2.0.7' })],
      [
        'https://htmx.org/reference/',
        createHtmxPage(
          'Reference',
          [
            '<div class="ad">ad</div>',
            '<a href="/attributes/hx-get/">hx-get</a>',
            '<a href="/events/">Events</a>',
            '<a href="/essays/hateoas/">Essay</a>'
          ].join('')
        )
      ],
      [
        'https://htmx.org/attributes/hx-get/',
        createHtmxPage(
          'hx-get',
          '<h3 id="hx-get"><a class="zola-anchor">#</a><code>hx-get</code></h3><a href="/reference/">Reference</a>'
        )
      ],
      [
        'https://htmx.org/events/',
        createHtmxPage('Events', '<h3 id="htmx-after-swap"><code>htmx:afterSwap</code></h3>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 htmx fixture 页面。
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
      doc: htmxDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const referencePage = await readFile(path.join(outputDir, 'htmx', 'pages', 'reference.html'), 'utf8');
    const attributePage = await readFile(path.join(outputDir, 'htmx', 'pages', 'attributes', 'hx-get.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'htmx', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'htmx', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://htmx.org/essays/hateoas/');
    expect(referencePage).not.toContain('class="ad"');
    expect(attributePage).not.toContain('zola-anchor');
    expect(attributePage).toContain('href="../reference.html"');
    expect(indexContent).toContain('"name": "hx-get"');
    expect(indexContent).toContain('"type": "Attributes"');
    expect(indexContent).toContain('"name": "htmx:afterSwap"');
    expect(indexContent).toContain('"type": "Events"');
    expect(manifestContent).toContain('"version": "2.0.7"');
  });
});
