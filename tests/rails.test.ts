import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { railsDefinition } from '../src/scrapers/rails.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-rails-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Rails API 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns HTML。
 */
function createApiPage(title: string, body: string): string {
  return [
    '<html><body>',
    '<main role="main">',
    `<h1>${title}<span>¶</span></h1>`,
    body,
    '</main>',
    '</body></html>'
  ].join('');
}

/**
 * @description 创建 Rails Guide 页面。
 * @param title 页面标题。
 * @param body guide 主体。
 * @returns HTML。
 */
function createGuidePage(title: string, body: string): string {
  return [
    '<html><body><main id="main">',
    `<section id="feature"><div class="wrapper"><h1>${title}</h1><p>Guide intro.</p></div></section>`,
    `<section id="column-main"><h2>Chapters</h2>${body}</section>`,
    '</main></body></html>'
  ].join('');
}

/**
 * @description 创建 Rails search_index.js fixture。
 * @returns JS 文本。
 */
function createSearchIndex(): string {
  return `var search_data = ${JSON.stringify({
    index: {
      info: [
        ['ActiveRecord::Base', '', 'classes/ActiveRecord/Base.html', '', ''],
        ['ActiveRecord::Relation', '', 'classes/ActiveRecord/Relation.html#method-i-where', '', ''],
        ['ActionController::Base', '', 'classes/ActionController/Base.html', '', ''],
        ['ActiveRecord::ConnectionAdapters::Mysql2Adapter', '', 'classes/ActiveRecord/ConnectionAdapters/Mysql2Adapter.html', '', ''],
        ['Rails::API', '', 'classes/Rails/API.html', '', '']
      ]
    }
  })};`;
}

/**
 * @description 创建测试 fetcher。
 * @param pages 页面映射。
 * @param fetchedUrls 请求记录。
 * @returns Fetcher。
 */
function createFetcher(pages: Map<string, string>, fetchedUrls: string[]): Fetcher {
  return {
    /**
     * @description 返回 fixture 页面。
     * @param url 请求 URL。
     * @returns 页面内容。
     */
    async fetchText(url: string): Promise<string> {
      fetchedUrls.push(url);
      const page = pages.get(url);

      if (!page) {
        throw new Error(`Unexpected URL: ${url}`);
      }

      return page;
    },
    /**
     * @description Rails fixture 不使用 JSON。
     * @param url 请求 URL。
     * @returns 永不返回。
     */
    async fetchJson<T>(url: string): Promise<T> {
      throw new Error(`Unexpected JSON URL: ${url}`);
    }
  };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('railsDefinition', () => {
  it('should crawl Rails API and Guides using the original RDoc scraper design', async () => {
    const outputDir = await createTempDir();
    const fetchedUrls: string[] = [];
    const pages = new Map<string, string>([
      ['https://rubyonrails.org/', '<html><body><span>Rails 8.1.3 — released March 24, 2026</span></body></html>'],
      [
        'https://api.rubyonrails.org/index.html',
        createApiPage(
          'Welcome to Rails',
          '<p>Rails intro.</p><a href="https://guides.rubyonrails.org/getting_started.html">Guide</a>'
        )
      ],
      ['https://api.rubyonrails.org/js/search_index.js', createSearchIndex()],
      [
        'https://api.rubyonrails.org/classes/ActiveRecord/Base.html',
        createApiPage('Active Record', '<p>Base docs.</p>')
      ],
      [
        'https://api.rubyonrails.org/classes/ActiveRecord/Relation.html',
        createApiPage(
          'Active Record Relation',
          [
            '<p>Relation docs.</p>',
            '<h3 class="title method-title" id="method-i-where">where</h3>',
            '<div class="dyn-source"><pre>def where(*args)\nend</pre></div>'
          ].join('')
        )
      ],
      [
        'https://api.rubyonrails.org/classes/ActionController/Base.html',
        createApiPage('Action Controller Base', '<p>Controller docs.</p>')
      ],
      [
        'https://api.rubyonrails.org/classes/ActiveRecord/ConnectionAdapters/Mysql2Adapter.html',
        createApiPage('MySQL adapter', '<p>MySQL docs.</p>')
      ],
      [
        'https://guides.rubyonrails.org/v8.1/index.html',
        createGuidePage(
          'Ruby on Rails Guides (v8.1.3)',
          '<p><a href="getting_started.html">Getting Started</a></p><p><a href="release_notes.html">Skipped release notes</a></p>'
        )
      ],
      [
        'https://guides.rubyonrails.org/v8.1/getting_started.html',
        createGuidePage(
          'Getting Started with Rails',
          '<div class="code_container"><pre><code class="highlight ruby">rails new blog</code></pre></div>'
        )
      ]
    ]);

    const report = await runDoc({
      doc: railsDefinition,
      fetcher: createFetcher(pages, fetchedUrls),
      writer: new FileArtifactWriter(outputDir)
    });

    const relationPage = await readFile(path.join(outputDir, 'rails', 'pages', 'classes/ActiveRecord/Relation.html'), 'utf8');
    const guidePage = await readFile(path.join(outputDir, 'rails', 'pages', 'guides/getting_started.html'), 'utf8');
    const index = await readFile(path.join(outputDir, 'rails', 'index.json'), 'utf8');
    const manifest = await readFile(path.join(outputDir, 'rails', 'manifest.json'), 'utf8');

    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://api.rubyonrails.org/classes/Rails/API.html');
    expect(fetchedUrls).not.toContain('https://guides.rubyonrails.org/v8.1/release_notes.html');
    expect(relationPage).toContain('data-language="ruby"');
    expect(guidePage).toContain('data-language="ruby"');
    expect(index).toContain('"name": "ActiveRecord::Relation"');
    expect(index).toContain('"name": "ActiveRecord::Relation#where"');
    expect(index).toContain('"type": "ActiveRecord/Relation"');
    expect(index).toContain('"type": "ActiveRecord/MySQL"');
    expect(index).toContain('"name": "Getting Started with Rails"');
    expect(index).toContain('"type": "Guides"');
    expect(manifest).toContain('"version": "8.1.3"');
  });
});
