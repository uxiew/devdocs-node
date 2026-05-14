import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const RETHINKDB_BASE_URL = 'https://rethinkdb.com/';
const RETHINKDB_RELEASE_URL = 'https://api.github.com/repos/rethinkdb/rethinkdb/releases/latest';
const tempDirs: string[] = [];

/**
 * @description 创建 RethinkDB 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-rethinkdb-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 RethinkDB 文档页面 fixture。
 * @param title 页面标题。
 * @param body docs article 主体。
 * @param links 导航链接。
 * @param active 当前导航项。
 * @param section 当前分区。
 * @returns HTML fixture。
 */
function createRethinkDbPage(
  title: string,
  body: string,
  links: string[] = [],
  active = '',
  section = 'The ReQL query language'
): string {
  return [
    '<!doctype html><html><head>',
    `<title>${title} - RethinkDB</title><meta name="description" content="${title}">`,
    '</head><body><div class="documentation"><nav class="docs-nav">',
    `<a>${section}</a><ul class="expanded"><li><a class="active">${active}</a></li></ul>`,
    links.map((href) => `<a href="${href}">${href}</a>`).join(''),
    '</nav><article class="docs-article">',
    body,
    '</article></div></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('rethinkDbDefinition', () => {
  it('should register RethinkDB docs and language variants with original metadata', () => {
    const doc = getDocDefinition('rethinkdb');
    const rubyDoc = getDocDefinition('rethinkdb~ruby');

    expect(doc).toBeDefined();
    expect(doc?.baseUrl).toBe(RETHINKDB_BASE_URL);
    expect(doc?.runExpectations?.requiredPaths).toContain('api/javascript/table');
    expect(doc?.runExpectations?.requiredTypes).toContain('Selecting Data');
    expect(rubyDoc).toBeDefined();
    expect(rubyDoc?.startUrls).toContain(`${RETHINKDB_BASE_URL}api/ruby/`);
  });

  it('should crawl JavaScript docs, normalize multilingual links and clean legacy HTML', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('rethinkdb');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('rethinkdb doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [
        `${RETHINKDB_BASE_URL}docs/`,
        createRethinkDbPage(
          'RethinkDB Documentation',
          '<h1 class="title">RethinkDB Documentation</h1><p>Start here.</p>',
          [
            '/docs/guide/',
            '/docs/changefeeds/python/',
            '/docs/install/unix/',
            '/docs/build/',
            '/api/table/',
            '/api/python/table/'
          ],
          'Thirty-second quickstart',
          'Getting started'
        )
      ],
      [
        `${RETHINKDB_BASE_URL}docs/guide/javascript/`,
        createRethinkDbPage(
          'Ten-minute guide with RethinkDB and JavaScript',
          [
            '<header><h1 class="title">Ten-minute guide with RethinkDB and JavaScript</h1></header>',
            '<div class="lang-selector">JavaScript</div>',
            '<h1>Overview</h1><h2 id="connect">Connect</h2>',
            '<pre>r.connect()</pre><div class="infobox">Tip</div><div class="additional-help">help</div>',
            '<div class="infobox">Contribute: edit this page</div>'
          ].join(''),
          ['/docs/changefeeds/ruby/'],
          'Ten-minute guide'
        )
      ],
      [
        `${RETHINKDB_BASE_URL}docs/changefeeds/javascript/`,
        createRethinkDbPage(
          'Changefeeds in RethinkDB',
          '<h1 class="title">Changefeeds in RethinkDB</h1><p>Feed.</p>',
          [],
          'Changefeeds'
        )
      ],
      [
        `${RETHINKDB_BASE_URL}api/javascript/`,
        createRethinkDbPage(
          'JavaScript ReQL command reference',
          [
            '<h1 class="title">JavaScript ReQL command reference</h1><p>Language:</p>',
            '<a href="https://github.com/rethinkdb/docs/blob/master/api/javascript/index.md">source</a>',
            '<a href="/api/javascript/table/">table</a>'
          ].join(''),
          ['/api/table/', '/api/ruby/table/']
        )
      ],
      [
        `${RETHINKDB_BASE_URL}api/javascript/table/`,
        createRethinkDbPage(
          'ReQL command reference',
          [
            '<h1 class="title">ReQL command: table, db.table</h1>',
            '<p>Fetch table.</p>',
            '<a href="https://github.com/rethinkdb/docs/blob/master/api/javascript/selecting-data/table.md">source</a>',
            '<div class="command-syntax"><p>db.table(name) → table</p></div>',
            '<hr><div id="in-this-article">toc</div><img class="platform-buttons" src="x.png">'
          ].join(''),
          [],
          'table'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 RethinkDB HTML fixture。
       * @param url 请求 URL。
       * @returns fixture HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = pages.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 返回 RethinkDB GitHub release fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== RETHINKDB_RELEASE_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { tag_name: 'v2.4.4' } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'rethinkdb', 'index.json'), 'utf8')) as SearchEntry[];
    const guidePage = await readFile(path.join(outputDir, 'rethinkdb', 'pages', 'docs', 'guide', 'javascript.html'), 'utf8');
    const tablePage = await readFile(path.join(outputDir, 'rethinkdb', 'pages', 'api', 'javascript', 'table.html'), 'utf8');

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain(`${RETHINKDB_BASE_URL}docs/changefeeds/javascript/`);
    expect(fetchedUrls).toContain(`${RETHINKDB_BASE_URL}api/javascript/table/`);
    expect(fetchedUrls).not.toContain(`${RETHINKDB_BASE_URL}docs/changefeeds/ruby/`);
    expect(fetchedUrls).not.toContain(`${RETHINKDB_BASE_URL}docs/install/unix/`);
    expect(fetchedUrls).not.toContain(`${RETHINKDB_BASE_URL}api/python/table/`);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Ten-minute guide', path: 'docs/guide/javascript', type: 'Guides: The ReQL query language' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Changefeeds', path: 'docs/changefeeds/javascript', type: 'Guides: The ReQL query language' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'JavaScript ReQL command reference', path: 'api/javascript', type: 'Reference' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'table', path: 'api/javascript/table', type: 'Selecting Data' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'db.table', path: 'api/javascript/table', type: 'Selecting Data' }));
    expect(guidePage).toContain('<h3 id="connect">Connect</h3>');
    expect(guidePage).toContain('<blockquote>Tip</blockquote>');
    expect(guidePage).not.toContain('lang-selector');
    expect(guidePage).not.toContain('additional-help');
    expect(guidePage).not.toContain('Contribute:');
    expect(tablePage).toContain('<pre data-language="javascript">db.table(name) → table</pre>');
    expect(tablePage).not.toContain('in-this-article');
  });
});
