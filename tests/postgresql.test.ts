import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { postgresqlDefinition } from '../src/scrapers/postgresql.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-postgresql-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 PostgreSQL fixture 页面。
 * @param title 页面 title。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createPostgresPage(title: string, body: string): string {
  return [
    '<!doctype html><html><head>',
    `<title>PostgreSQL: Documentation: 18: ${title}</title>`,
    '</head><body><main id="docContent">',
    body,
    '</main></body></html>'
  ].join('');
}

/**
 * @description 创建 PostgreSQL navheader。
 * @param upPath 上级路径。
 * @param center 中间章节文本。
 * @returns navheader HTML。
 */
function createNav(upPath: string, center: string): string {
  return [
    '<div class="navheader"><table><tr>',
    `<td><a accesskey="p" href="prev.html">Prev</a></td><td align="center">${center}</td>`,
    `<td><a accesskey="U" href="${upPath}">Up</a></td>`,
    '</tr></table></div>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('postgresqlDefinition', () => {
  it('should crawl PostgreSQL initial pages, clean HTML and collect complex entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.postgresql.org/docs/current/index.html',
        createPostgresPage('PostgreSQL 18.3 Documentation', '<h1>PostgreSQL 18.3 Documentation</h1>')
      ],
      [
        'https://www.postgresql.org/docs/18/reference.html',
        createPostgresPage(
          'Part VI. Reference',
          [
            '<h1>Reference</h1>',
            '<a href="sql-select.html">SELECT</a>',
            '<a href="install-short.html">skip install</a>'
          ].join('')
        )
      ],
      [
        'https://www.postgresql.org/docs/18/sql.html',
        createPostgresPage(
          'Part II. The SQL Language',
          [
            '<h1>SQL Language</h1>',
            '<a href="functions-string.html">String functions</a>',
            '<a href="datatype.html">Data Types</a>'
          ].join('')
        )
      ],
      [
        'https://www.postgresql.org/docs/18/admin.html',
        createPostgresPage('Part III. Server Administration', '<h1>Admin</h1><a href="runtime-config.html">Config</a>')
      ],
      [
        'https://www.postgresql.org/docs/18/internals.html',
        createPostgresPage('Part VII. Internals', '<h1>Internals</h1><a href="storage-page.html">Storage</a>')
      ],
      [
        'https://www.postgresql.org/docs/18/appendixes.html',
        createPostgresPage('Part VIII. Appendixes', '<h1>Appendixes</h1><a href="errcodes-appendix.html">Errors</a>')
      ],
      [
        'https://www.postgresql.org/docs/18/tutorial.html',
        createPostgresPage('Part I. Tutorial', '<h1>Tutorial</h1><a href="tutorial-start.html">Start</a>')
      ],
      [
        'https://www.postgresql.org/docs/18/sql-select.html',
        createPostgresPage(
          'SELECT',
          [
            createNav('sql-commands.html', 'Part VI. Reference'),
            '<div class="refentry"><div class="refnamediv"><h2>SELECT</h2></div>',
            '<pre class="synopsis"><code>SELECT * FROM table</code></pre>',
            '<div class="refsect2" id="SQL-WHERE"><h3><code class="literal">WHERE</code> Clause</h3></div>',
            '<a href="functions-string.html#FUNCTIONS-STRING">String functions</a>',
            '</div><div class="navfooter"><a accesskey="H">Home</a></div>'
          ].join('')
        )
      ],
      [
        'https://www.postgresql.org/docs/18/functions-string.html',
        createPostgresPage(
          '9.4. String Functions and Operators',
          [
            createNav('functions.html', 'Chapter 9. Functions and Operators'),
            '<div class="sect1"><div class="titlepage"><h2>9.4. String Functions and Operators</h2></div>',
            '<div class="sect2" id="FUNCTIONS-STRING-FORMAT"><h3>9.4.1. format</h3></div>',
            '<div class="table"><table border="1" width="100%"><tr><td valign="top"><code class="function">lower</code>(text)</td></tr></table></div>',
            '<pre class="programlisting"><code>SELECT lower(\'A\');</code></pre>',
            '<a name="legacy-anchor"></a><p>anchor target</p>',
            '<div class="note"><p>Read carefully.</p></div>',
            '</div>'
          ].join('')
        )
      ],
      [
        'https://www.postgresql.org/docs/18/runtime-config.html',
        createPostgresPage(
          'Chapter 19. Server Configuration',
          [
            createNav('admin.html', 'Chapter 19. Server Configuration'),
            '<div class="chapter"><div class="titlepage"><h2>Chapter 19. Server Configuration</h2></div>',
            '<dl class="variablelist"><dt id="GUC-WORK-MEM"><span class="varname">work_mem</span></dt><dd>Memory.</dd></dl>',
            '</div>'
          ].join('')
        )
      ],
      [
        'https://www.postgresql.org/docs/18/datatype.html',
        createPostgresPage(
          'Chapter 8. Data Types',
          [
            createNav('sql.html', 'Chapter 8. Data Types'),
            '<div class="chapter"><div class="titlepage"><h2>Chapter 8. Data Types</h2></div>',
            '<div class="table-contents"><table><tr><td><code class="type">integer</code></td></tr></table></div>',
            '</div>'
          ].join('')
        )
      ],
      [
        'https://www.postgresql.org/docs/18/storage-page.html',
        createPostgresPage(
          'Chapter 73. Database Physical Storage',
          `${createNav('internals.html', 'Chapter 73. Database Physical Storage')}<div class="chapter"><div class="titlepage"><h2>Chapter 73. Database Physical Storage</h2></div></div>`
        )
      ],
      [
        'https://www.postgresql.org/docs/18/errcodes-appendix.html',
        createPostgresPage(
          'Appendix A. PostgreSQL Error Codes',
          `${createNav('appendixes.html', 'Appendix A. PostgreSQL Error Codes')}<div class="appendix"><div class="titlepage"><h2>Appendix A. PostgreSQL Error Codes</h2></div></div>`
        )
      ],
      [
        'https://www.postgresql.org/docs/18/tutorial-start.html',
        createPostgresPage(
          '2.1. Introduction',
          `${createNav('tutorial.html', 'Chapter 2. The SQL Language')}<div class="sect1"><div class="titlepage"><h2>2.1. Introduction</h2></div></div>`
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 PostgreSQL fixture 页面。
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
       * @description PostgreSQL scraper 不使用 JSON 获取。
       * @param url JSON URL。
       * @returns 永不返回。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc: postgresqlDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const referencePage = await readFile(path.join(outputDir, 'postgresql', 'pages', 'reference.html'), 'utf8');
    const selectPage = await readFile(path.join(outputDir, 'postgresql', 'pages', 'sql-select.html'), 'utf8');
    const functionPage = await readFile(path.join(outputDir, 'postgresql', 'pages', 'functions-string.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'postgresql', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'postgresql', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(13);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://www.postgresql.org/docs/18/install-short.html');
    expect(referencePage).toContain('<h1>PostgreSQL</h1>');
    expect(selectPage).toContain('data-language="sql"');
    expect(selectPage).toContain('href="functions-string.html#FUNCTIONS-STRING"');
    expect(functionPage).toContain('<blockquote class="note"><p>Read carefully.</p></blockquote>');
    expect(functionPage).toContain('id="legacy-anchor"');
    expect(functionPage).not.toContain('border="1"');
    expect(indexContent).toContain('"name": "SELECT"');
    expect(indexContent).toContain('"type": "Commands"');
    expect(indexContent).toContain('"name": "SELECT ... WHERE"');
    expect(indexContent).toContain('"type": "Functions: String"');
    expect(indexContent).toContain('"name": "String Functions and Operators: lower"');
    expect(indexContent).toContain('"name": "Config: work_mem"');
    expect(indexContent).toContain('"name": "Data Types: integer"');
    expect(indexContent).toContain('"type": "Internals: Physical Storage"');
    expect(indexContent).toContain('"type": "Appendixes"');
    expect(manifestContent).toContain('"version": "18.3"');
  });
});
