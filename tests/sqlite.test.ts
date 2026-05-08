import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { sqliteDefinition } from '../src/scrapers/sqlite.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-sqlite-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 SQLite fixture 页面。
 * @param title 页面 title。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createSqlitePage(title: string, body: string): string {
  return [
    '<!doctype html><html><head>',
    `<title>${title}</title>`,
    '</head><body>',
    '<div class="nosearch"><a href="/index.html">home</a><a href="/download.html">download</a></div>',
    body,
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('sqliteDefinition', () => {
  it('should crawl SQLite docs, clean pages and build keyword entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://sqlite.org/chronology.html',
        createSqlitePage(
          'History Of SQLite Releases',
          '<table id="chrontab"><tbody><tr><td>2026-05-05</td><td><a>3.53.1</a></td></tr></tbody></table>'
        )
      ],
      [
        'https://sqlite.org/docs.html',
        createSqlitePage(
          'SQLite Documentation',
          [
            '<div class="rightsidebar">Common Links</div>',
            '<h2 align="center">Documentation</h2>',
            '<div id="docsearch">Search</div>',
            '<table id="generated"></table><script>var list=[{"u":"lang_select.html","x":"SELECT","s":0},{"x":"draft","s":2},{"u":"pragma.html","x":"PRAGMA","s":1}]</script>',
            '<a href="lang_select.html">SELECT</a>',
            '<a href="c3ref/open.html">open</a>',
            '<a href="pragma.html">pragma</a>',
            '<a href="releaselog/3_53_1.html">release</a>',
            '<a href="download.html">download</a>'
          ].join('')
        )
      ],
      [
        'https://sqlite.org/keyword_index.html',
        createSqlitePage(
          'Website Keyword Index',
          [
            '<h2>Keyword Index</h2>',
            '<ul>',
            '<li><a href="lang_corefunc.html#abs">abs() SQL function</a></li>',
            '<li><a href="lang_select.html#orderby">order by</a></li>',
            '<li><a href="testing.html#3pfuzz">3rd-party fuzzers</a></li>',
            '<li><a href="pragma.html#pragma_auto_vacuum">auto vacuum</a></li>',
            '</ul>'
          ].join('')
        )
      ],
      [
        'https://sqlite.org/lang_select.html',
        createSqlitePage(
          'SQLite Query Language: SELECT.',
          [
            '<div class="fancy"><div class="fancy_title">SELECT</div><div id="toc">toc</div>',
            '<blockquote><b>select-stmt:</b><br>SELECT * FROM table</blockquote>',
            '<pre>SELECT 1;</pre><a href="pragma.html#pragma_auto_vacuum">pragma</a></div>'
          ].join('')
        )
      ],
      [
        'https://sqlite.org/c3ref/open.html',
        createSqlitePage(
          'Opening A New Database Connection',
          [
            '<div id="document_title">Opening A New Database Connection</div>',
            '<p>See <tt>sqlite3_open</tt>.</p>',
            '<a name="sqlite3_open"></a><p>anchor target</p>'
          ].join('')
        )
      ],
      [
        'https://sqlite.org/pragma.html',
        createSqlitePage(
          'Pragma statements supported by SQLite',
          [
            '<h1>PRAGMA Statements</h1>',
            '<button onclick=\'hideorshow("x","pragma_auto_vacuum")\'>show</button>',
            '<div class="imgcontainer"><svg><path style="fill:rgb(0,0,0)"></path></svg></div>'
          ].join('')
        )
      ],
      [
        'https://sqlite.org/lang_corefunc.html',
        createSqlitePage('Built-In Scalar SQL Functions', '<h1>Built-In Scalar SQL Functions</h1>')
      ],
      [
        'https://sqlite.org/testing.html',
        createSqlitePage('How SQLite Is Tested', '<h1>How SQLite Is Tested</h1>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 SQLite fixture 页面。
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
       * @description SQLite scraper 不使用 JSON 获取。
       * @param url JSON URL。
       * @returns 永不返回。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc: sqliteDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const docsPage = await readFile(path.join(outputDir, 'sqlite', 'pages', 'docs.html'), 'utf8');
    const selectPage = await readFile(path.join(outputDir, 'sqlite', 'pages', 'lang_select.html'), 'utf8');
    const openPage = await readFile(path.join(outputDir, 'sqlite', 'pages', 'c3ref', 'open.html'), 'utf8');
    const pragmaPage = await readFile(path.join(outputDir, 'sqlite', 'pages', 'pragma.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'sqlite', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'sqlite', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(7);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://sqlite.org/releaselog/3_53_1.html');
    expect(fetchedUrls).not.toContain('https://sqlite.org/download.html');
    expect(docsPage).toContain('<h1>SQLite Documentation</h1>');
    expect(docsPage).not.toContain('rightsidebar');
    expect(docsPage).toContain('<li><a href="lang_select.html">SELECT</a></li>');
    expect(selectPage).toContain('data-language="sql"');
    expect(selectPage).toContain('href="pragma.html#pragma_auto_vacuum"');
    expect(openPage).toContain('<code>sqlite3_open</code>');
    expect(openPage).toContain('id="sqlite3_open"');
    expect(pragmaPage).toContain('class="_btn"');
    expect(pragmaPage).toContain('data-toggle="pragma_auto_vacuum"');
    expect(pragmaPage).toContain('class="fill"');
    expect(indexContent).toContain('"name": "abs()"');
    expect(indexContent).toContain('"path": "lang_corefunc#abs"');
    expect(indexContent).toContain('"name": "ORDER BY"');
    expect(indexContent).toContain('"type": "Language"');
    expect(indexContent).toContain('"name": "Auto vacuum"');
    expect(indexContent).not.toContain('3rd-party fuzzers');
    expect(indexContent).not.toContain('"name": "Keyword Index"');
    expect(manifestContent).toContain('"version": "3.53.1"');
  });
});
