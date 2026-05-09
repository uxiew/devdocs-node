import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { jestDefinition } from '../src/scrapers/jest.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-jest-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Jest Docusaurus sidebar fixture。
 * @param activePath 当前激活页面路径。
 * @param activeCategory 当前激活分类。
 * @returns sidebar HTML。
 */
function createJestSidebar(activePath: string, activeCategory?: string): string {
  const activeClass = (pathName: string): string =>
    activePath === pathName ? ' menu__link--active' : '';
  const sublistClass = (category: string): string =>
    activeCategory === category ? ' menu__link--active' : '';

  return [
    '<nav class="menu"><ul class="theme-doc-sidebar-menu">',
    '  <li>',
    `    <a class="menu__link menu__link--sublist${sublistClass('Introduction')}" href="/docs/getting-started">Introduction</a>`,
    `    <a class="menu__link${activeClass('/docs/getting-started')}" href="/docs/getting-started">Getting Started</a>`,
    `    <a class="menu__link${activeClass('/docs/using-matchers')}" href="/docs/using-matchers">Using Matchers</a>`,
    '  </li>',
    '  <li>',
    '    <a class="menu__link" href="/docs/api">Globals</a>',
    `    <a class="menu__link${activeClass('/docs/expect')}" href="/docs/expect">Expect</a>`,
    `    <a class="menu__link${activeClass('/docs/configuration')}" href="/docs/configuration">Configuring Jest</a>`,
    `    <a class="menu__link${activeClass('/docs/cli')}" href="/docs/cli">Jest CLI Options</a>`,
    '    <a class="menu__link" href="/docs/environment-variables">Environment Variables</a>',
    '    <a class="menu__link" href="/docs/code-transformation">Code Transformation</a>',
    '  </li>',
    '  <li>',
    '    <a class="menu__link" href="/docs/next/getting-started">Next</a>',
    '    <a class="menu__link" href="/docs/29.7/getting-started">Old Version</a>',
    '    <a class="menu__link" href="/docs/upgrading-to-jest30">Upgrade Guide</a>',
    '  </li>',
    '</ul></nav>'
  ].join('');
}

/**
 * @description 创建 Jest Docusaurus 页面 fixture。
 * @param title 页面标题。
 * @param activePath 激活路径。
 * @param body 主体 HTML。
 * @param activeCategory 激活分类。
 * @returns 完整页面 HTML。
 */
function createJestPage(
  title: string,
  activePath: string,
  body: string,
  activeCategory?: string
): string {
  return [
    '<html>',
    `  <head><meta name="description" content="${title} docs"></head>`,
    '  <body>',
    createJestSidebar(activePath, activeCategory),
    '    <main><article><div class="theme-doc-markdown markdown">',
    `      <h1>${title}<a class="hash-link" href="#">#</a></h1>`,
    body,
    '    </div></article></main>',
    '  </body>',
    '</html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('jestDefinition', () => {
  it('should crawl Jest Docusaurus pages, clean code blocks and index API h3 code entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/jest/latest', JSON.stringify({ version: '30.4.2' })],
      [
        'https://jestjs.io/docs/getting-started',
        createJestPage(
          'Getting Started',
          '/docs/getting-started',
          [
            '<p>Install Jest and write your first test.</p>',
            '<button>Copy</button><span class="badge">New</span><hr>',
            '<pre class="prism-code language-bash" tabindex="0" style="color:red"><code>',
            '<span class="token-line">npm install --save-dev jest</span>',
            '</code></pre>',
            '<a href="/docs/expect#tobevalue" target="_blank">Expect</a>'
          ].join(''),
          'Introduction'
        )
      ],
      [
        'https://jestjs.io/docs/using-matchers',
        createJestPage(
          'Using Matchers',
          '/docs/using-matchers',
          '<p>Use matchers to test values.</p>',
          'Introduction'
        )
      ],
      [
        'https://jestjs.io/docs/api',
        createJestPage('Globals', '/docs/api', '<h3 id="testname-fn"><code>test(name, fn)</code></h3>')
      ],
      [
        'https://jestjs.io/docs/expect',
        createJestPage(
          'Expect',
          '/docs/expect',
          [
            '<h3 id="expectvalue"><code>expect(value)</code></h3>',
            '<h3 id="tobevalue"><code>.toBe(value)</code></h3>',
            '<a href="/docs/configuration#automock-boolean">Configuration</a>'
          ].join('')
        )
      ],
      [
        'https://jestjs.io/docs/configuration',
        createJestPage(
          'Configuring Jest',
          '/docs/configuration',
          '<h3 id="automock-boolean"><code>automock [boolean]</code></h3>'
        )
      ],
      [
        'https://jestjs.io/docs/cli',
        createJestPage(
          'Jest CLI Options',
          '/docs/cli',
          '<h3 id="runinband"><code>--runInBand</code></h3>'
        )
      ],
      [
        'https://jestjs.io/docs/environment-variables',
        createJestPage(
          'Environment Variables',
          '/docs/environment-variables',
          '<h3 id="node-env"><code>NODE_ENV</code></h3>'
        )
      ],
      [
        'https://jestjs.io/docs/code-transformation',
        createJestPage(
          'Code Transformation',
          '/docs/code-transformation',
          '<h3 id="transform"><code>transform</code></h3>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 Jest fixture 页面。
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
       * @description 返回 npm latest fixture。
       * @param url JSON URL。
       * @returns JSON 数据。
       */
      async fetchJson<T>(url: string): Promise<T> {
        fetchedUrls.push(url);
        const json = htmlByUrl.get(url);

        if (!json) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return JSON.parse(json) as T;
      }
    };

    const report = await runDoc({
      doc: jestDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'jest', 'pages', 'getting-started.html'), 'utf8');
    const expectPage = await readFile(path.join(outputDir, 'jest', 'pages', 'expect.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'jest', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'jest', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(8);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://jestjs.io/docs/next/getting-started');
    expect(fetchedUrls).not.toContain('https://jestjs.io/docs/29.7/getting-started');
    expect(fetchedUrls).not.toContain('https://jestjs.io/docs/upgrading-to-jest30');
    expect(rootPage).toContain('<h1>Jest Documentation</h1>');
    expect(rootPage).toContain('data-language="bash"');
    expect(rootPage).toContain('npm install --save-dev jest');
    expect(rootPage).toContain('href="expect.html#tobevalue"');
    expect(rootPage).not.toContain('token-line');
    expect(rootPage).not.toContain('hash-link');
    expect(rootPage).not.toContain('<button>');
    expect(expectPage).toContain('href="configuration.html#automock-boolean"');
    expect(indexContent).toContain('"name": "Jest Documentation"');
    expect(indexContent).toContain('"type": "Guides: Introduction"');
    expect(indexContent).toContain('"name": "expect()"');
    expect(indexContent).toContain('"name": ".toBe()"');
    expect(indexContent).toContain('"name": "Config: automock"');
    expect(indexContent).toContain('"name": "jest --runInBand"');
    expect(indexContent).not.toContain('NODE_ENV');
    expect(indexContent).not.toContain('"name": "transform"');
    expect(manifestContent).toContain('"version": "30.4.2"');
  });
});
