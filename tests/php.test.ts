import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { phpDefinition } from '../src/scrapers/php.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-php-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 PHP 手册 fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @param links 主体链接。
 * @param breadcrumbs 面包屑文本。
 * @returns 完整 HTML。
 */
function createPhpPage(
  title: string,
  body: string,
  links: string[] = [],
  breadcrumbs: string[] = []
): string {
  const linkHtml = links.map((href) => `<a href="${href}">${href}</a>`).join('');
  const breadcrumbHtml = breadcrumbs.map((item) => `<li>${item}</li>`).join('');

  return [
    '<html><body>',
    '<main id="layout-content">',
    `<div id="breadcrumbs"><ul>${breadcrumbHtml}</ul></div>`,
    `<h1><a href="#top">${title}</a></h1>`,
    '<div class="nav">nav</div>',
    body,
    linkHtml,
    '</main>',
    '</body></html>'
  ].join('');
}

/**
 * @description 创建 PHP 初始索引页。
 * @param title 标题。
 * @param links 待发现链接。
 * @returns HTML。
 */
function createPhpInitialPage(title: string, links: string[] = []): string {
  return createPhpPage(
    title,
    `<div class="reference"><div class="chunklist">${links.map((href) => `<a href="${href}">${href}</a> item`).join('')}</div></div>`
  );
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('phpDefinition', () => {
  it('should crawl PHP manual pages, keep scoped links and clean legacy markup', async () => {
    const outputDir = await createTempDir();
    const initialUrls = [
      'funcref',
      'langref',
      'refs.database',
      'set.mysqlinfo',
      'language.control-structures',
      'reference.pcre.pattern.syntax',
      'reserved.exceptions',
      'reserved.interfaces',
      'reserved.variables'
    ];
    const htmlByUrl = new Map<string, string>([
      ['https://www.php.net/supported-versions.php', '<html><body><table><tbody><tr class="stable"><td><a>8.5</a></td></tr></tbody></table></body></html>'],
      ['https://www.php.net/manual/en/index.php', createPhpInitialPage('PHP Manual')],
      ...initialUrls.map((page) => [
        `https://www.php.net/manual/en/${page}.php`,
        createPhpInitialPage(page, page === 'funcref'
          ? ['book.array.php', 'book.mysqlnd.php', 'class.datetime.php', 'https://']
          : page === 'langref'
            ? ['language.oop5.traits.php', 'function.mssql-select-db.php']
            : [])
      ] as const),
      [
        'https://www.php.net/manual/en/book.array.php',
        createPhpPage(
          'Arrays',
          '<div class="book"><a href="function.array-map.php">array_map</a> item<a href="function.array-extra.php">extra</a><span>not an item</span><a href="ref.pdo-skip.php">pdo</a> item</div>',
          [],
          ['Preface', 'Function Reference', 'Variable and Type Related Extensions', 'Arrays']
        )
      ],
      [
        'https://www.php.net/manual/en/function.array-map.php',
        createPhpPage(
          'array_map',
          [
            '<div class="refentry"><h3>Description</h3></div>',
            '<div class="phpcode"><span>&lt;?php echo "x"; ?&gt;</span><br>next</div>',
            '<div class="methodsynopsis"><span>array_map</span><br><span>()</span></div>',
            '<p><a href="language.types.array.html">Array type</a></p>'
          ].join(''),
          [],
          ['Preface', 'Function Reference', 'Variable and Type Related Extensions', 'Arrays', 'Array Functions']
        )
      ],
      [
        'https://www.php.net/manual/en/class.datetime.php',
        createPhpPage(
          'The DateTime class',
          '<div class="reference"></div><div class="chunklist"><a href="datetime.modify.php">modify</a> item</div>',
          [],
          ['Preface', 'Function Reference', 'Date and Time Related Extensions', 'Date/Time']
        )
      ],
      [
        'https://www.php.net/manual/en/datetime.modify.php',
        createPhpPage(
          'DateTime::modify',
          '<div class="refentry"><p class="para">Modify date.</p></div>',
          [],
          ['Preface', 'Function Reference', 'Date and Time Related Extensions', 'Date/Time']
        )
      ],
      [
        'https://www.php.net/manual/en/language.oop5.traits.php',
        createPhpPage(
          'Traits',
          '<div class="sect1"><p class="para">Traits.</p></div>',
          [],
          ['Preface', 'Language Reference']
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 PHP fixture 页面。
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
       * @description PHP fixture 不需要 JSON。
       * @param url JSON URL。
       * @returns 永不返回。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc: phpDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const arrayMapPage = await readFile(path.join(outputDir, 'php', 'pages', 'function.array-map.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'php', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'php', 'manifest.json'), 'utf8');

    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://www.php.net/manual/en/datetime.modify.php');
    expect(fetchedUrls).not.toContain('https://www.php.net/manual/en/book.mysqlnd.php');
    expect(fetchedUrls).not.toContain('https://www.php.net/manual/en/function.mssql-select-db.php');
    expect(fetchedUrls).not.toContain('https://www.php.net/manual/en/function.array-extra.php');
    expect(fetchedUrls).not.toContain('https://');
    expect(arrayMapPage).not.toContain('breadcrumbs');
    expect(arrayMapPage).not.toContain('class="nav"');
    expect(arrayMapPage).toContain('data-language="php"');
    expect(arrayMapPage).toContain('href="language.types.array.html"');
    expect(indexContent).toContain('"name": "array_map"');
    expect(indexContent).toContain('"type": "Array"');
    expect(indexContent).toContain('"name": "DateTime (class)"');
    expect(indexContent).toContain('"type": "Date and Time"');
    expect(indexContent).toContain('"name": "trait"');
    expect(manifestContent).toContain('"version": "8.5"');
  });
});
