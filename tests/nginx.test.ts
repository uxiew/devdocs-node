import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { nginxDefinition } from '../src/scrapers/nginx.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-nginx-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 nginx fixture 页面。
 * @param body content HTML。
 * @returns 完整 HTML。
 */
function createNginxPage(body: string): string {
  return `<html><body><div id="content">${body}</div></body></html>`;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('nginxDefinition', () => {
  it('should crawl nginx docs, normalize modules and collect directive entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://nginx.org/en/download.html', '<html><body><div id="content"><table><tr><td>nginx-1.30.0<</td></tr></table></div></body></html>'],
      [
        'https://nginx.org/en/docs/',
        createNginxPage(
          [
            '<h2>nginx documentation</h2>',
            '<center><a href="ngx_core_module.html">Core</a></center>',
            '<a href="http/ngx_http_core_module.html">HTTP Core</a>',
            '<a href="faq/debugging.html">FAQ</a>',
            '<a href="dirindex.html">Index</a>'
          ].join('')
        )
      ],
      [
        'https://nginx.org/en/docs/ngx_core_module.html',
        createNginxPage(
          [
            '<h2>Module ngx_core_module</h2>',
            '<table><tr><td><a href="#daemon">daemon</a><a href="#error_log">error_log</a><a href="#Example">Example</a></td></tr></table>',
            '<a name="daemon"></a><p>daemon directive.</p>',
            '<blockquote><pre>daemon off;</pre></blockquote>'
          ].join('')
        )
      ],
      [
        'https://nginx.org/en/docs/http/ngx_http_core_module.html',
        createNginxPage(
          [
            '<h2>Module ngx_http_core_module</h2>',
            '<table><tr><td><a href="#listen">listen</a></td></tr></table>',
            '<a name="listen"></a><p>listen directive.</p>',
            '<pre>listen 80;</pre>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 nginx fixture 页面。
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
       * @description nginx fixture 不需要 JSON。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: nginxDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'nginx', 'pages', 'index.html'), 'utf8');
    const corePage = await readFile(path.join(outputDir, 'nginx', 'pages', 'ngx_core_module.html'), 'utf8');
    const httpPage = await readFile(path.join(outputDir, 'nginx', 'pages', 'http', 'ngx_http_core_module.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'nginx', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'nginx', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://nginx.org/en/docs/faq/debugging.html');
    expect(fetchedUrls).not.toContain('https://nginx.org/en/docs/dirindex.html');
    expect(rootPage).toContain('<h1>nginx documentation</h1>');
    expect(rootPage).toContain('href="ngx_core_module.html"');
    expect(corePage).toContain('<p id="daemon">daemon directive.</p>');
    expect(corePage).toContain('data-language="nginx"');
    expect(httpPage).toContain('listen directive.');
    expect(indexContent).toContain('"name": "ngx_core_module"');
    expect(indexContent).toContain('"name": "daemon (ngx_core_module)"');
    expect(indexContent).toContain('"name": "listen"');
    expect(manifestContent).toContain('"version": "1.30.0"');
  });
});
