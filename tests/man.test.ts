import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { manDefinition } from '../src/scrapers/man.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-man-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('manDefinition', () => {
  it('should crawl Linux man-pages directory and map pages to project types', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://man7.org/linux/man-pages/dir_by_project.html',
        [
          '<html><body>',
          '<div class="page-top">top</div>',
          '<h1>Linux manual pages</h1>',
          '<h2>System calls</h2>',
          '<a href="man2/open.2.html">open(2)</a>',
          '<h2>Library calls</h2>',
          '<a href="man3/printf.3.html">printf(3)</a>',
          '<a href="download.html">download</a>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://man7.org/linux/man-pages/man2/open.2.html',
        '<html><body><div class="nav-bar">nav</div><h1>open(2) — Linux manual page</h1><a href="../man3/printf.3.html">printf</a></body></html>'
      ],
      [
        'https://man7.org/linux/man-pages/man3/printf.3.html',
        '<html><body><h1>printf(3) — Linux manual page</h1><form action="https://www.google.com/search"></form></body></html>'
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 man-pages fixture 页面。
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
       * @description man fixture 不需要 JSON。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: manDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const dirPage = await readFile(path.join(outputDir, 'man', 'pages', 'dir_by_project.html'), 'utf8');
    const openPage = await readFile(path.join(outputDir, 'man', 'pages', 'man2', 'open.2.html'), 'utf8');
    const printfPage = await readFile(path.join(outputDir, 'man', 'pages', 'man3', 'printf.3.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'man', 'index.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://man7.org/linux/man-pages/download.html');
    expect(dirPage).not.toContain('page-top');
    expect(openPage).not.toContain('nav-bar');
    expect(openPage).toContain('href="../man3/printf.3.html"');
    expect(printfPage).not.toContain('google.com/search');
    expect(indexContent).toContain('"name": "open (2)"');
    expect(indexContent).toContain('"type": "System calls"');
    expect(indexContent).toContain('"name": "printf (3)"');
    expect(indexContent).toContain('"type": "Library calls"');
  });
});
