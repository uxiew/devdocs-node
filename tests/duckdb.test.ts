import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { duckDbDefinition } from '../src/scrapers/duckdb.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-duckdb-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 DuckDB fixture 页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createDuckDbPage(title: string, body: string): string {
  return [
    '<!doctype html><html><head>',
    `<title>${title} – DuckDB</title>`,
    '</head><body><main><div id="main_content_wrap">',
    `<div class="headlinebar"><span>Documentation</span><div class="title">${title}</div></div>`,
    '<div id="sidebar">Navigation</div><div class="toc_menu">TOC</div>',
    body,
    '</div></main><script>window.search = true</script></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('duckDbDefinition', () => {
  it('should crawl DuckDB docs, clean pages and collect heading entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://duckdb.org/docs/current/index',
        createDuckDbPage(
          'Documentation',
          [
            '<a href="sql/introduction.html">SQL Introduction</a>',
            '<a href="data/csv/overview">CSV</a>',
            '<a href="guides/meta/explain">EXPLAIN</a>',
            '<a href="clients/c/api">C API</a>',
            '<a href="archive/old">Archive</a>',
            '<a href="reference/configuration">Reference</a>'
          ].join('')
        )
      ],
      [
        'https://duckdb.org/docs/current/sql/introduction',
        createDuckDbPage(
          'SQL Introduction',
          [
            '<h2 id="concepts">Concepts</h2>',
            '<div class="language-sql highlighter-rouge"><pre class="highlight"><code>SELECT 42;\n</code></pre></div>',
            '<p class="lead" style="color:red">See <a href="../data/csv/overview.html#examples">CSV</a>.</p>'
          ].join('')
        )
      ],
      [
        'https://duckdb.org/docs/current/data/csv/overview',
        createDuckDbPage(
          'CSV Import',
          [
            '<h2 id="examples">Examples</h2><h3 id="read-csv">Read CSV</h3>',
            '<div class="language-python highlighter-rouge"><pre><code>duckdb.sql("SELECT * FROM read_csv(\'x.csv\')")</code></pre></div>'
          ].join('')
        )
      ],
      [
        'https://duckdb.org/docs/current/guides/meta/explain',
        createDuckDbPage(
          'EXPLAIN: Inspect Query Plans',
          '<h2 id="physical-plan">Physical Plan</h2><div class="section-nav">next</div>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 DuckDB fixture 页面。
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
       * @description 返回 DuckDB release fixture。
       * @param url JSON URL。
       * @returns JSON 响应。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== 'https://api.github.com/repos/duckdb/duckdb/releases/latest') {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { tag_name: 'v1.5.2' } as T;
      }
    };

    const report = await runDoc({
      doc: duckDbDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'duckdb', 'pages', 'index.html'), 'utf8');
    const sqlPage = await readFile(path.join(outputDir, 'duckdb', 'pages', 'sql', 'introduction.html'), 'utf8');
    const csvPage = await readFile(path.join(outputDir, 'duckdb', 'pages', 'data', 'csv', 'overview.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'duckdb', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'duckdb', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://duckdb.org/docs/current/clients/c/api');
    expect(fetchedUrls).not.toContain('https://duckdb.org/docs/current/archive/old');
    expect(fetchedUrls).not.toContain('https://duckdb.org/docs/current/reference/configuration');
    expect(rootPage).toContain('<h1>Documentation</h1>');
    expect(rootPage).not.toContain('sidebar');
    expect(rootPage).not.toContain('toc_menu');
    expect(sqlPage).toContain('data-language="sql"');
    expect(sqlPage).toContain('href="../data/csv/overview.html#examples"');
    expect(sqlPage).not.toContain('style=');
    expect(csvPage).toContain('data-language="python"');
    expect(indexContent).toContain('"name": "SQL Introduction"');
    expect(indexContent).toContain('"type": "SQL Reference"');
    expect(indexContent).toContain('"name": "Concepts"');
    expect(indexContent).toContain('"name": "CSV Import"');
    expect(indexContent).toContain('"type": "Data Import"');
    expect(indexContent).toContain('"name": "Physical Plan"');
    expect(indexContent).toContain('"type": "How-to Guides"');
    expect(manifestContent).toContain('"version": "1.5.2"');
  });
});
