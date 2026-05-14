import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const COUCHDB_BASE_URL = 'https://docs.couchdb.org/en/3.5.1/';
const COUCHDB_HOME_URL = 'https://couchdb.apache.org/';
const tempDirs: string[] = [];

/**
 * @description 创建 CouchDB 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-couchdb-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Sphinx 风格 CouchDB 页面。
 * @param title 页面标题。
 * @param body articleBody 主体。
 * @param links 页面链接。
 * @returns HTML fixture。
 */
function createCouchDbPage(title: string, body: string, links: string[] = []): string {
  return [
    '<!doctype html><html><head>',
    `<title>${title} — Apache CouchDB® 3.5 Documentation</title><meta name="description" content="${title}">`,
    '</head><body><nav>',
    links.map((href) => `<a href="${href}">${href}</a>`).join(''),
    '</nav><main><div itemprop="articleBody">',
    body,
    '</div></main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('couchDbDefinition', () => {
  it('should register CouchDB docs with original metadata', () => {
    const doc = getDocDefinition('couchdb');

    expect(doc).toBeDefined();
    expect(doc?.baseUrl).toBe(COUCHDB_BASE_URL);
    expect(doc?.runExpectations?.requiredPaths).toContain('api/server/common');
    expect(doc?.runExpectations?.requiredTypes).toContain('JSON Structures');
  });

  it('should crawl CouchDB docs, classify original sections and clean Sphinx HTML', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('couchdb');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('couchdb doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [
        `${COUCHDB_BASE_URL}index.html`,
        createCouchDbPage(
          'Overview',
          '<h1>Apache CouchDB® 3.5.1 Documentation</h1>',
          [
            'api/index.html',
            'cluster/index.html',
            'ddocs/ddocs.html',
            'json-structure.html',
            'maintenance/index.html',
            'partitioned-dbs/index.html',
            'replication/intro.html',
            'intro/index.html',
            'config/index.html'
          ]
        )
      ],
      [
        `${COUCHDB_BASE_URL}api/index.html`,
        createCouchDbPage(
          'API Reference',
          '<h1><span class="section-number">1. </span>API Reference<a class="headerlink" href="#">¶</a></h1><p><a href="server/common.html">server</a></p>'
        )
      ],
      [
        `${COUCHDB_BASE_URL}api/server/common.html`,
        createCouchDbPage(
          '/',
          [
            '<h1><span class="section-number">1.2.1. </span>/<a class="headerlink" href="#">¶</a></h1>',
            '<dl><dt><span class="sig-name">GET /</span></dt></dl>',
            '<div class="highlight-bash"><div><pre> curl http://127.0.0.1:5984/ </pre></div></div>'
          ].join('')
        )
      ],
      [
        `${COUCHDB_BASE_URL}cluster/index.html`,
        createCouchDbPage('Cluster', '<h1><span class="section-number">4. </span>Cluster Management</h1>')
      ],
      [
        `${COUCHDB_BASE_URL}ddocs/ddocs.html`,
        createCouchDbPage(
          'Design Documents',
          [
            '<h1><span class="section-number">3.1. </span>Design Documents</h1>',
            '<section><section id="creation-and-structure"><h2><span class="section-number">3.1.1. </span>Creation and Structure</h2></section></section>'
          ].join(''),
          ['views/intro.html']
        )
      ],
      [
        `${COUCHDB_BASE_URL}ddocs/views/intro.html`,
        createCouchDbPage('Views', '<h1><span class="section-number">3.2. </span>Introduction to Views</h1>')
      ],
      [
        `${COUCHDB_BASE_URL}json-structure.html`,
        createCouchDbPage(
          'JSON Structure Reference',
          [
            '<h1><span class="section-number">2. </span>JSON Structure Reference</h1>',
            '<section><section id="bulk-documents"><h2><span class="section-number">2.3. </span>Bulk Documents</h2></section></section>',
            '<div class="highlight-json"><div><pre> { "ok": true } </pre></div></div>'
          ].join('')
        )
      ],
      [
        `${COUCHDB_BASE_URL}maintenance/index.html`,
        createCouchDbPage('Maintenance', '<h1><span class="section-number">5. </span>Maintenance</h1>')
      ],
      [
        `${COUCHDB_BASE_URL}partitioned-dbs/index.html`,
        createCouchDbPage(
          'Partitioned Databases',
          [
            '<h1><span class="section-number">7. </span>Partitioned Databases</h1>',
            '<section><section id="what-is-a-partition"><h2><span class="section-number">7.1. </span>What is a partition?</h2></section></section>'
          ].join('')
        )
      ],
      [
        `${COUCHDB_BASE_URL}replication/intro.html`,
        createCouchDbPage('Replication', '<h1><span class="section-number">2. </span>Replication</h1>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 CouchDB HTML fixture。
       * @param url 请求 URL。
       * @returns fixture HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);

        if (url === COUCHDB_HOME_URL) {
          return '<html><body><div class="download-pane"><h2>Download CouchDB 3.5.1</h2></div></body></html>';
        }

        const html = pages.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description CouchDB scraper 不应请求 JSON。
       * @param url 请求 URL。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'couchdb', 'index.json'), 'utf8')) as SearchEntry[];
    const apiPage = await readFile(path.join(outputDir, 'couchdb', 'pages', 'api', 'server', 'common.html'), 'utf8');
    const jsonPage = await readFile(path.join(outputDir, 'couchdb', 'pages', 'json-structure.html'), 'utf8');

    expect(report.pageCount).toBe(10);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain(`${COUCHDB_BASE_URL}intro/index.html`);
    expect(fetchedUrls).not.toContain(`${COUCHDB_BASE_URL}config/index.html`);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'API Reference', path: 'api/index', type: 'API' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: '/', path: 'api/server/common', type: 'API' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Cluster Management', path: 'cluster/index', type: 'Cluster Management' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Design Documents', path: 'ddocs/ddocs', type: 'Design Documents' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Creation and Structure', path: 'ddocs/ddocs#creation-and-structure', type: 'Design Documents' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Introduction to Views', path: 'ddocs/views/intro', type: 'Views' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Bulk Documents', path: 'json-structure#bulk-documents', type: 'JSON Structures' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Partitioned Databases', path: 'partitioned-dbs/index', type: 'Partitioned Databases' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Replication', path: 'replication/intro', type: 'Replication' }));
    expect(apiPage).toContain('<code class="sig-name">GET /</code>');
    expect(apiPage).toContain('<pre data-language="bash">curl http://127.0.0.1:5984/</pre>');
    expect(apiPage).not.toContain('section-number');
    expect(apiPage).not.toContain('headerlink');
    expect(jsonPage).toContain('<pre data-language="javascript">{ "ok": true }</pre>');
  });
});
