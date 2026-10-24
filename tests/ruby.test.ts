import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { rubyDefinition } from '../src/scrapers/ruby.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-ruby-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 RDoc 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns HTML。
 */
function createRdocPage(title: string, body: string): string {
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
 * @description 创建 RDoc 方法块。
 * @param id 方法 DOM id。
 * @param heading 方法标题。
 * @param ruby 是否包含 Ruby 源码标记。
 * @returns 方法 HTML。
 */
function createMethod(id: string, heading: string, ruby = false): string {
  return [
    `<div class="method-detail" id="${id}">`,
    '<div class="method-header">',
    `<h3 class="method-heading">${heading}</h3>`,
    '</div>',
    '<div class="method-controls">controls</div>',
    '<div class="method-source-code">',
    `<pre>${ruby ? '<span class="ruby-keyword">def</span> each' : 'static VALUE rb_ary_s_create(void)'}</pre>`,
    '</div>',
    '</div>'
  ].join('');
}

/**
 * @description 创建测试 fetcher。
 * @param pages 页面映射。
 * @returns Fetcher。
 */
function createFetcher(pages: Map<string, string>): Fetcher {
  return {
    /**
     * @description 返回 fixture HTML。
     * @param url 请求 URL。
     * @returns HTML。
     */
    async fetchText(url: string): Promise<string> {
      const page = pages.get(url);

      if (!page) {
        throw new Error(`Unexpected URL: ${url}`);
      }

      return page;
    },
    /**
     * @description 返回 GitHub tags fixture。
     * @param url 请求 URL。
     * @returns JSON。
     */
    async fetchJson<T>(url: string): Promise<T> {
      if (url !== 'https://api.github.com/repos/ruby/ruby/tags') {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }

      return [{ name: 'v4_0_1' }, { name: 'preview' }] as T;
    }
  };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('rubyDefinition', () => {
  it('should crawl Ruby RDoc pages following the original RDoc scraper design', async () => {
    const outputDir = await createTempDir();
    const rootUrl = 'https://docs.ruby-lang.org/en/4.0/index.html';
    const pages = new Map<string, string>([
      [
        rootUrl,
        [
          '<html><body>',
          '<nav id="navigation">',
          '<a href="./Array.html">Array</a>',
          '<a href="./Hash.html">Hash</a>',
          '<a href="./Addrinfo.html">Addrinfo</a>',
          '<a href="./syntax/control_expressions_rdoc.html">Control Expressions</a>',
          '<a href="./globals_rdoc.html">Globals</a>',
          '<a href="./Gem/Specification.html">Skipped Gem</a>',
          '<a href="./NEWS_md.html">Skipped NEWS</a>',
          '</nav>',
          '<main><h1>Documentation for Ruby 4.0</h1><h2 id="methods">Methods</h2><ul><li>method noise</li></ul></main>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://docs.ruby-lang.org/en/4.0/Array.html',
        createRdocPage(
          'class Array',
          [
            '<div class="description"><p>Array docs.</p></div>',
            '<section class="documentation-section"><p>Details.</p></section>',
            createMethod('method-c-5B-5D', '[] (*args)'),
            createMethod('method-i-each', 'each', true),
            '<p><a href="Hash.html">Hash</a></p>'
          ].join('')
        )
      ],
      [
        'https://docs.ruby-lang.org/en/4.0/Hash.html',
        createRdocPage('class Hash', '<div class="description"><p>Hash docs.</p></div>')
      ],
      [
        'https://docs.ruby-lang.org/en/4.0/Addrinfo.html',
        createRdocPage('class Addrinfo', '<div class="description"><p>Socket address docs.</p></div>')
      ],
      [
        'https://docs.ruby-lang.org/en/4.0/syntax/control_expressions_rdoc.html',
        createRdocPage(
          'Control Expressions',
          '<p>Syntax guide.</p><h2 id="if"><code>if</code></h2><h2 id="unless"><code>unless</code></h2>'
        )
      ],
      [
        'https://docs.ruby-lang.org/en/4.0/globals_rdoc.html',
        createRdocPage('Globals', '<p>Globals guide.</p><dl><dt>$stdin</dt><dd>Input</dd><dt>ENV</dt><dd>Environment</dd></dl>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher = createFetcher(pages);
    const trackingFetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        return fetcher.fetchText(url);
      },
      async fetchJson<T>(url: string): Promise<T> {
        return fetcher.fetchJson<T>(url);
      }
    };

    const report = await runDoc({
      doc: rubyDefinition,
      fetcher: trackingFetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const arrayPage = await readFile(path.join(outputDir, 'ruby', 'pages', 'Array.html'), 'utf8');
    const index = await readFile(path.join(outputDir, 'ruby', 'index.json'), 'utf8');
    const manifest = await readFile(path.join(outputDir, 'ruby', 'manifest.json'), 'utf8');

    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.ruby-lang.org/en/4.0/Gem/Specification.html');
    expect(fetchedUrls).not.toContain('https://docs.ruby-lang.org/en/4.0/NEWS_md.html');
    expect(arrayPage).toContain('data-language="c"');
    expect(arrayPage).toContain('data-language="ruby"');
    expect(arrayPage).toContain('href="Hash.html"');
    expect(index).toContain('"name": "Array::[]"');
    expect(index).toContain('"name": "Array#each"');
    expect(index).toContain('"name": "Addrinfo"');
    expect(index).toContain('"type": "Socket"');
    expect(index).toContain('"name": "if"');
    expect(index).toContain('"type": "Syntax"');
    expect(index).toContain('"name": "$stdin"');
    expect(index).toContain('"type": "Globals"');
    expect(manifest).toContain('"version": "4.0.3"');
    expect(manifest).toContain('"sourceVersionOrigin": "configured"');
  });
});
