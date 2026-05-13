import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const SOCKET_IO_ROOT_URL = 'https://socket.io/docs/v4/';
const SOCKET_IO_NPM_URL = 'https://registry.npmjs.org/socket.io/latest';
const tempDirs: string[] = [];

/**
 * @description 创建 Socket.IO 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-socketio-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('socketIoDefinition', () => {
  it('should keep historical Socket.IO version expectations aligned with original docs', () => {
    const v3Doc = getDocDefinition('socketio~3');
    const v2Doc = getDocDefinition('socketio~2');

    expect(v3Doc?.runExpectations?.minPageCount).toBe(25);
    expect(v3Doc?.runExpectations?.requiredTypes).toContain('Events');
    expect(v2Doc?.runExpectations?.minPageCount).toBe(15);
    expect(v2Doc?.runExpectations?.requiredPaths).not.toContain('emitting-events');
    expect(v2Doc?.runExpectations?.requiredTypes).not.toContain('Events');
  });

  it('should crawl Socket.IO v4 docs, classify event pages and collect API entries', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('socketio');

    expect(doc).toBeDefined();
    expect(getDocDefinition('socketio~3')).toBeDefined();
    expect(getDocDefinition('socketio~2')).toBeDefined();

    if (!doc) {
      throw new Error('socketio doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [
        SOCKET_IO_ROOT_URL,
        [
          '<html><body><article><div class="theme-doc-markdown markdown">',
          '<header><h1>Introduction</h1></header>',
          '<a href="/docs/v4/client-api/">Client API</a>',
          '<a href="/docs/v4/server-api/">Server API</a>',
          '<a href="/docs/v4/emitting-events/">Emitting events</a>',
          '<a href="/docs/v4/rooms/">Rooms</a>',
          '<a href="/docs/v4/faq/">FAQ</a>',
          '<a href="/docs/v4/glossary/">Glossary</a>',
          '<a href="/docs/v3/">Old version</a>',
          '</div></article></body></html>'
        ].join('')
      ],
      [
        'https://socket.io/docs/v4/client-api',
        [
          '<html><body><article><div class="theme-doc-markdown markdown">',
          '<header><h1>Client API</h1></header>',
          '<h3 id="iourl">io([url][, options])<a class="hash-link" href="#iourl">#</a></h3>',
          '<div class="theme-code-block"><pre class="prism-code language-html" style="color:red"><code><span class="token-line"><span>&lt;script src="/socket.io/socket.io.js"&gt;&lt;/script&gt;</span></span></code></pre></div>',
          '<footer>edit this page</footer><aside>toc</aside>',
          '</div></article></body></html>'
        ].join('')
      ],
      [
        'https://socket.io/docs/v4/server-api',
        [
          '<html><body><article><div class="theme-doc-markdown markdown">',
          '<h1>Server API</h1>',
          '<h3 id="server"><code>new Server(httpServer[, options])</code></h3>',
          '<div class="theme-code-block"><pre class="prism-code language-js"><code><span class="token-line"><span>const io = new Server(3000);</span></span></code></pre></div>',
          '</div></article></body></html>'
        ].join('')
      ],
      [
        'https://socket.io/docs/v4/emitting-events',
        [
          '<html><body><article><div class="theme-doc-markdown markdown">',
          '<h1>Emitting events</h1>',
          '<p>Call <code>socket.emit()</code>.</p>',
          '</div></article></body></html>'
        ].join('')
      ],
      [
        'https://socket.io/docs/v4/rooms',
        [
          '<html><body><article><div class="theme-doc-markdown markdown">',
          '<h1>Rooms</h1>',
          '<p>Rooms are server-side channels.</p>',
          '</div></article></body></html>'
        ].join('')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Socket.IO HTML fixture。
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
       * @description 返回 Socket.IO npm 版本 fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== SOCKET_IO_NPM_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { version: '4.8.1' } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'socketio', 'index.json'), 'utf8')) as SearchEntry[];
    const clientApiPage = await readFile(path.join(outputDir, 'socketio', 'pages', 'client-api.html'), 'utf8');

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://socket.io/docs/v4/faq');
    expect(fetchedUrls).not.toContain('https://socket.io/docs/v4/glossary');
    expect(fetchedUrls).not.toContain('https://socket.io/docs/v3/');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Introduction', path: 'index', type: 'Guides' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Client API', path: 'client-api', type: 'Guides' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'io([url][, options])', path: 'client-api#iourl', type: 'Client' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'new Server(httpServer[, options])', path: 'server-api#server', type: 'Server' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Emitting events', path: 'emitting-events', type: 'Events' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Rooms', path: 'rooms', type: 'Events' }));
    expect(clientApiPage).toContain('<h1>Client API</h1>');
    expect(clientApiPage).toContain('<pre data-language="html">&lt;script src="/socket.io/socket.io.js"&gt;&lt;/script&gt;</pre>');
    expect(clientApiPage).not.toContain('<header>');
    expect(clientApiPage).not.toContain('theme-code-block');
    expect(clientApiPage).not.toContain('hash-link');
    expect(clientApiPage).not.toContain('<footer>');
    expect(clientApiPage).not.toContain('<aside>');
    expect(clientApiPage).not.toContain('class=');
  });
});
