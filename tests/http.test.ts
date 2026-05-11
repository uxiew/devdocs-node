import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];
const RFC_URLS = [
  'https://datatracker.ietf.org/doc/html/rfc4918',
  'https://datatracker.ietf.org/doc/html/rfc9110',
  'https://datatracker.ietf.org/doc/html/rfc9111',
  'https://datatracker.ietf.org/doc/html/rfc9112',
  'https://datatracker.ietf.org/doc/html/rfc9113',
  'https://datatracker.ietf.org/doc/html/rfc9114',
  'https://datatracker.ietf.org/doc/html/rfc5023'
];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-http-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 MDN HTTP fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createMdnHttpPage(title: string, body: string): string {
  return [
    '<html><head><meta name="description" content="HTTP docs"></head><body>',
    '<main id="content">',
    `<h1>${title}</h1>`,
    body,
    '<footer class="article-footer"><time datetime="2026-05-11">May 11, 2026</time></footer>',
    '</main>',
    '</body></html>'
  ].join('');
}

/**
 * @description 创建 datatracker RFC fixture 页面。
 * @param rfc RFC 编号。
 * @returns 完整 HTML。
 */
function createRfcPage(rfc: string): string {
  return [
    '<html><body>',
    '<div id="content"><div class="rfchtml">',
    `<h1>RFC ${rfc}: HTTP Semantics</h1>`,
    `<section id="section-1"><h2>1. Introduction</h2><p>Intro ${rfc}.</p></section>`,
    `<section id="section-5"><h2>5. Header Fields</h2><p>Headers.</p></section>`,
    `<section id="section-5.1"><h3>5.1. Field Names</h3><p>Field names.</p></section>`,
    '<a href="/doc/html/rfc9999">external rfc</a>',
    '</div></div>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('httpDefinition', () => {
  it('should crawl MDN HTTP and datatracker RFC pages with original entry semantics', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('http');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('http doc definition is not registered');
    }

    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTTP/',
        createMdnHttpPage(
          'HTTP: Hypertext Transfer Protocol',
          [
            '<a href="/en-US/docs/Web/HTTP/Status/404_Not_Found">404</a>',
            '<a href="/en-US/docs/Web/HTTP/Methods/GET">GET</a>',
            '<a href="/en-US/docs/Web/HTTP/Headers/Content-Security-Policy">CSP</a>'
          ].join('')
        )
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/404',
        createMdnHttpPage('404 Not Found', '<p><code>404</code> Not Found.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods/GET',
        createMdnHttpPage('GET request method', '<p>GET.</p>')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy',
        createMdnHttpPage('Content-Security-Policy (CSP) header', '<p>CSP.</p>')
      ],
      ...RFC_URLS.map((url) => [url, createRfcPage(url.split('rfc').pop() ?? '0000')] as const)
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 HTTP fixture 页面。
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

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'http', 'index.json'), 'utf8')) as SearchEntry[];
    const rfcPage = await readFile(path.join(outputDir, 'http', 'pages', 'rfc9110.html'), 'utf8');

    expect(report.pageCount).toBe(11);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://datatracker.ietf.org/doc/html/rfc9999');
    expect(rfcPage).toContain('<h1>RFC 9110: HTTP Semantics</h1>');
    expect(entries).toContainEqual(expect.objectContaining({ name: '404', path: 'Reference/Status/404', type: 'Status' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'GET request method', path: 'Reference/Methods/GET', type: 'Methods' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'CSP: Content-Security-Policy (CSP) header', path: 'Reference/Headers/Content-Security-Policy', type: 'CSP' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'RFC 9110: HTTP Semantics', path: 'rfc9110', type: 'RFC 9110: HTTP Semantics' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Field Names (RFC 9110)', path: 'rfc9110#section-5.1', type: 'Headers' }));
  });
});
