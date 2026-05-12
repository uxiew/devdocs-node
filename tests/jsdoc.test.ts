import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const JSDOC_ROOT_URL = 'https://jsdoc.app/';
const JSDOC_NPM_URL = 'https://registry.npmjs.org/jsdoc/latest';
const tempDirs: string[] = [];

/**
 * @description 创建 JSDoc 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-jsdoc-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('jsdocDefinition', () => {
  it('should crawl JSDoc pages with original entry categories and HTML cleanup', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('jsdoc');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('jsdoc doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [
        JSDOC_ROOT_URL,
        [
          '<html><body><article>',
          '<h1>Index</h1>',
          '<a href="/about-getting-started">Getting Started</a>',
          '<a href="/plugins-markdown">Markdown plugin</a>',
          '<a href="/tags-param">@param</a>',
          '<a href="/tags-inline-link">{@link}</a>',
          '<a href="/about-license-jsdoc3">License</a>',
          '</article></body></html>'
        ].join('')
      ],
      [
        'https://jsdoc.app/about-getting-started',
        [
          '<html><body><article>',
          '<h1>Getting Started with JSDoc 3</h1>',
          '<pre class="prettyprint lang-js"><span>jsdoc book.js</span></pre>',
          '</article></body></html>'
        ].join('')
      ],
      [
        'https://jsdoc.app/plugins-markdown',
        [
          '<html><body><article>',
          '<h1>Using the Markdown plugin</h1>',
          '<figure><figcaption>Enable the plugin</figcaption><pre><code class="hljs language-js">plugins: ["plugins/markdown"]</code></pre></figure>',
          '</article></body></html>'
        ].join('')
      ],
      [
        'https://jsdoc.app/tags-param',
        [
          '<html><head><meta name="description" content="Document the parameter to a function."></head><body><article>',
          '<h2>Syntax</h2><p><code>@param</code></p>',
          '</article></body></html>'
        ].join('')
      ],
      [
        'https://jsdoc.app/tags-inline-link',
        [
          '<html><head><meta name="description" content="Link to another item in the documentation."></head><body><article>',
          '<h2>Overview</h2><p><code>{@link}</code></p>',
          '</article></body></html>'
        ].join('')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 JSDoc HTML fixture。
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
       * @description 返回 JSDoc npm 版本 fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== JSDOC_NPM_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { version: '4.0.5' } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'jsdoc', 'index.json'), 'utf8')) as SearchEntry[];
    const rootPage = await readFile(path.join(outputDir, 'jsdoc', 'pages', 'index.html'), 'utf8');
    const aboutPage = await readFile(path.join(outputDir, 'jsdoc', 'pages', 'about-getting-started.html'), 'utf8');
    const pluginPage = await readFile(path.join(outputDir, 'jsdoc', 'pages', 'plugins-markdown.html'), 'utf8');

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://jsdoc.app/about-license-jsdoc3');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'JSDoc', path: 'index', type: 'Miscellaneous' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Getting Started with JSDoc 3', path: 'about-getting-started', type: 'Getting Started' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'JSDoc: Using the Markdown plugin', path: 'plugins-markdown', type: 'Plugins' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: '@param', path: 'tags-param', type: 'Tags' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: '{@link}', path: 'tags-inline-link', type: 'Inline Tags' }));
    expect(rootPage).toContain('<h1>JSDoc</h1>');
    expect(aboutPage).toContain('<pre data-language="js">jsdoc book.js</pre>');
    expect(pluginPage).toContain('<div class="_pre-heading">Enable the plugin</div>');
    expect(pluginPage).toContain('<pre data-language="js">plugins: ["plugins/markdown"]</pre>');
    expect(pluginPage).not.toContain('<figure>');
  });
});
