import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const LIT_ROOT_URL = 'https://lit.dev/docs/';
const LIT_NPM_URL = 'https://registry.npmjs.org/lit/latest';
const tempDirs: string[] = [];

/**
 * @description 创建 Lit 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-lit-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建带 Lit docs 导航的 HTML fixture。
 * @param activeHref 当前激活导航链接。
 * @param body article 内容。
 * @returns HTML fixture。
 */
function createLitPage(activeHref: string, body: string): string {
  const activeClass = (href: string) => (href === activeHref ? ' class="active"' : '');

  return [
    '<!doctype html><html><head><meta name="description" content="Lit docs"></head><body>',
    '<nav id="docsNav"><details><summary><span aria-hidden="true">x</span>Introduction</summary><ul>',
    `<li${activeClass('/docs/')}><a href="/docs/">What is Lit?</a></li>`,
    '</ul></details><details><summary>Components</summary><ul>',
    `<li${activeClass('/docs/components/overview/')}><a href="/docs/components/overview/">Components overview</a></li>`,
    '</ul></details><details><summary>Templates</summary><ul>',
    `<li${activeClass('/docs/templates/directives/')}><a href="/docs/templates/directives/">Built-in directives</a></li>`,
    '</ul></details><details><summary>API</summary><ul>',
    `<li${activeClass('/docs/api/LitElement/')}><a href="/docs/api/LitElement/">LitElement</a></li>`,
    '</ul></details></nav>',
    '<main><div id="articleWrapper"><article id="content">',
    body,
    '</article></div></main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('litDefinition', () => {
  it('should register current and historical Lit versions', () => {
    const current = getDocDefinition('lit');
    const v2 = getDocDefinition('lit~2');
    const v1 = getDocDefinition('lit~1');

    expect(current).toBeDefined();
    expect(v2?.release).toBe('2.8.0');
    expect(v1?.release).toBe('1.0.1');
    expect(current?.runExpectations?.requiredPaths).toContain('api/LitElement');
    expect(v1?.runExpectations?.requiredPaths).toContain('api/lit-element/LitElement');
  });

  it('should crawl Lit docs, clean custom HTML and collect API/directive entries', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('lit');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('lit doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [
        LIT_ROOT_URL,
        createLitPage(
          '/docs/',
          [
            '<h1>What is Lit?</h1>',
            '<div id="inlineToc">toc</div>',
            '<p><a href="/docs/components/overview/">Components overview</a></p>',
            '<p><a href="/docs/api/LitElement">LitElement API without slash</a></p>',
            '<p><a href="/docs/templates/directives/">Directives</a></p>',
            '<p><a href="/docs/v2/">Old version</a></p>',
            '<litdev-example>live example</litdev-example>',
            '<div id="prevAndNextLinks">prev next</div>'
          ].join('')
        )
      ],
      [
        'https://lit.dev/docs/components/overview/',
        createLitPage(
          '/docs/components/overview/',
          [
            '<h1>Components overview</h1>',
            '<p>Components guide.</p>'
          ].join('')
        )
      ],
      [
        'https://lit.dev/docs/api/LitElement/',
        createLitPage(
          '/docs/api/LitElement/',
          [
            '<h1>LitElement</h1>',
            '<div class="heading h2"><h2 id="LitElement">LitElement</h2><span class="kindTag class">class </span><a class="anchor" href="#LitElement"><span aria-hidden="true">#</span><span class="offscreen">Permalink</span></a><a class="viewSourceLink" href="https://github.com/lit/lit/blob/main/lit-element.ts">View source</a></div>',
            '<div class="heading h3"><h3 id="LitElement/lifecycle">Lifecycle<a class="anchor" href="#LitElement/lifecycle"><span aria-hidden="true">#</span></a></h3></div>',
            '<div class="heading h4 property"><h4 id="LitElement.connectedCallback"><span class="functionName">connectedCallback</span>(): <span class="type">void</span></h4><a class="viewSourceLink" href="https://github.com/lit/lit/blob/main/lit-element.ts#L1">View source</a></div>',
            '<div class="heading h4 property"><h4 id="LitElement.observedAttributes"><span class="propertyName">observedAttributes</span>: <span class="type">Array&lt;string&gt;</span></h4></div>',
            '<pre><code class="language-ts"><span class="cm-line">connectedCallback() {</span><span class="cm-line">  super.connectedCallback();</span><span class="cm-line">}</span></code></pre>',
            '<div class="import"><figure><div class="cm-line">import { LitElement } from \'lit\';</div></figure></div>'
          ].join('')
        )
      ],
      [
        'https://lit.dev/docs/templates/directives/',
        createLitPage(
          '/docs/templates/directives/',
          [
            '<h1>Built-in directives</h1>',
            '<div class="directory"><a href="#classmap">classMap</a><a href="#repeat">repeat</a></div>',
            '<h2 id="styling">Styling</h2><h3 id="classmap">classMap</h3><h3 id="repeat">repeat</h3>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Lit HTML fixture。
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
       * @description 返回 Lit npm 版本 fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== LIT_NPM_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { version: '3.3.1' } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'lit', 'index.json'), 'utf8')) as SearchEntry[];
    const rootPage = await readFile(path.join(outputDir, 'lit', 'pages', 'index.html'), 'utf8');
    const apiPage = await readFile(path.join(outputDir, 'lit', 'pages', 'api', 'LitElement.html'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://lit.dev/docs/api/LitElement/');
    expect(fetchedUrls).not.toContain('https://lit.dev/docs/v2/');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'What is Lit?', path: 'index', type: 'Introduction' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Components overview', path: 'components/overview', type: 'Components' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'LitElement', path: 'api/LitElement', type: 'API' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'class LitElement', path: 'api/LitElement#LitElement', type: 'class' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'LitElement.connectedCallback', path: 'api/LitElement#LitElement.connectedCallback', type: 'method' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'LitElement.observedAttributes', path: 'api/LitElement#LitElement.observedAttributes', type: 'property' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'classMap', path: 'templates/directives#classmap', type: 'Built-in directives' }));
    expect(rootPage).toContain('href="api/LitElement.html"');
    expect(rootPage).not.toContain('inlineToc');
    expect(rootPage).not.toContain('litdev-example');
    expect(rootPage).not.toContain('prevAndNextLinks');
    expect(apiPage).toContain('<pre data-language="ts">connectedCallback() {\n  super.connectedCallback();\n}</pre>');
    expect(apiPage).toContain('<pre data-language="javascript">import { LitElement } from \'lit\';</pre>');
    expect(apiPage).toContain('class="view-source"');
    expect(apiPage).toContain('>Source</a>');
    expect(apiPage).not.toContain('class="anchor"');
    expect(apiPage).not.toContain('tabindex=');
    expect(apiPage).not.toContain('id="content"');
  });
});
