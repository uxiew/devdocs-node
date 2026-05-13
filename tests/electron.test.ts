import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const ELECTRON_BASE_URL = 'https://www.electronjs.org/docs/latest';
const ELECTRON_RELEASE_URL = 'https://api.github.com/repos/electron/electron/releases/latest';
const tempDirs: string[] = [];

/**
 * @description 创建 Electron 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-electron-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Docusaurus 风格 Electron 页面。
 * @param title 页面标题。
 * @param body markdown 主体。
 * @param sidebarLinks 侧边栏链接。
 * @returns HTML fixture。
 */
function createElectronPage(title: string, body: string, sidebarLinks: string[] = []): string {
  return [
    '<!doctype html><html><head>',
    `<title>${title} | Electron</title><meta name="description" content="${title}">`,
    '</head><body><main>',
    '<aside><nav class="menu"><ul class="theme-doc-sidebar-menu">',
    sidebarLinks.map((href) => `<li><a class="menu__link" href="${href}">${href}</a></li>`).join(''),
    '</ul></nav></aside>',
    '<div class="theme-doc-toc-desktop">toc</div><div class="theme-doc-toc-mobile">toc</div>',
    '<button class="clean-btn">collapse</button>',
    '<article><div class="markdown">',
    body,
    '<footer>edit this page</footer>',
    '</div></article></main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('electronDefinition', () => {
  it('should register Electron docs with original metadata', () => {
    const doc = getDocDefinition('electron');

    expect(doc).toBeDefined();
    expect(doc?.baseUrl).toBe(ELECTRON_BASE_URL);
    expect(doc?.runExpectations?.requiredPaths).toContain('api/app');
    expect(doc?.runExpectations?.requiredTypes).toContain('API: Objects');
  });

  it('should crawl Electron docs, normalize API entries and clean Docusaurus HTML', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('electron');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('electron doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [
        ELECTRON_BASE_URL,
        createElectronPage(
          'What is Electron?',
          [
            '<h1>What is Electron?</h1>',
            '<p><a href="/docs/latest/tutorial/tutorial-prerequisites">Tutorial</a></p>',
            '<p><a href="/docs/latest/development/build-instructions-gn">Development</a></p>',
            '<p><a href="/docs/latest/api/app">app</a></p>',
            '<p><a href="/docs/latest/api/web-view-tag">old webview path</a></p>',
            '<p><a href="/docs/latest/history">History</a></p>',
            '<pre class="language-js"><code><span class="token-line"><span>const { app } = require(\'electron\')</span></span></code></pre>'
          ].join('')
        )
      ],
      [
        `${ELECTRON_BASE_URL}/tutorial/tutorial-prerequisites`,
        createElectronPage('Tutorial Prerequisites', '<h1>Tutorial Prerequisites</h1><p>Guide.</p>')
      ],
      [
        `${ELECTRON_BASE_URL}/development/build-instructions-gn`,
        createElectronPage('Build Instructions', '<h1>Build Instructions</h1><h3 id="sync-complains-about-rebase"><code>sync</code></h3>')
      ],
      [
        `${ELECTRON_BASE_URL}/api/app`,
        createElectronPage(
          'app',
          [
            '<h1>app</h1>',
            '<h3 id="appquit"><code>app.quit()</code></h3>',
            '<h3 id="appexitexitcode"><code>app.exit([exitCode])</code></h3>',
            '<h3 id="new-app"><code>new app.Foo(options)</code></h3>'
          ].join(''),
          ['/docs/latest/api/browser-window', '/docs/latest/api/structures/base-window-options']
        )
      ],
      [
        `${ELECTRON_BASE_URL}/api/browser-window`,
        createElectronPage(
          'BrowserWindow',
          [
            '<h1>BrowserWindow</h1>',
            '<h3 id="new-browserwindowoptions"><code>new BrowserWindow([options])</code></h3>',
            '<h3 id="browserwindowgetallwindows"><code>BrowserWindow.getAllWindows()</code></h3>'
          ].join('')
        )
      ],
      [
        `${ELECTRON_BASE_URL}/api/webview-tag`,
        createElectronPage(
          '&lt;webview&gt; Tag',
          [
            '<h1>&lt;webview&gt; Tag</h1>',
            '<h3 id="src"><code>src</code></h3>',
            '<h3 id="dom-ready"><code>dom-ready</code></h3>'
          ].join('')
        )
      ],
      [
        `${ELECTRON_BASE_URL}/api/structures/base-window-options`,
        createElectronPage('BaseWindowOptions Object', '<h1>BaseWindowOptions Object</h1><p>Options.</p>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Electron HTML fixture。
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
       * @description 返回 Electron GitHub release fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== ELECTRON_RELEASE_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { tag_name: 'v42.0.1' } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'electron', 'index.json'), 'utf8')) as SearchEntry[];
    const rootPage = await readFile(path.join(outputDir, 'electron', 'pages', 'index.html'), 'utf8');

    expect(report.pageCount).toBe(7);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain(`${ELECTRON_BASE_URL}/api/webview-tag`);
    expect(fetchedUrls).not.toContain(`${ELECTRON_BASE_URL}/api/web-view-tag`);
    expect(fetchedUrls).not.toContain(`${ELECTRON_BASE_URL}/history`);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'What is Electron?', path: 'index', type: 'What is Electron?' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Tutorial Prerequisites', path: 'tutorial/tutorial-prerequisites', type: 'Guides' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Build Instructions', path: 'development/build-instructions-gn', type: 'Guides: Development' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'BaseWindowOptions', path: 'api/structures/base-window-options', type: 'API: Objects' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'app.quit()', path: 'api/app#appquit', type: 'app' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'app.exit()', path: 'api/app#appexitexitcode', type: 'app' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'app.Foo()', path: 'api/app#new-app', type: 'app' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'BrowserWindow()', path: 'api/browser-window#new-browserwindowoptions', type: 'BrowserWindow' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: '<webview src>', path: 'api/webview-tag#src', type: '<webview>' }));
    expect(rootPage).toContain('href="api/webview-tag.html"');
    expect(rootPage).toContain('<pre data-language="javascript">const { app } = require(\'electron\')</pre>');
    expect(rootPage).not.toContain('theme-doc-toc-desktop');
    expect(rootPage).not.toContain('theme-doc-toc-mobile');
    expect(rootPage).not.toContain('clean-btn');
    expect(rootPage).not.toContain('<footer>');
  });
});
