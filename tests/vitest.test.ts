import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { vitestDefinition } from '../src/scrapers/vitest.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-vitest-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('vitestDefinition', () => {
  it('should crawl guide/api/config pages, classify types, and skip blocked paths', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://vitest.dev/guide/',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <div hidden aria-hidden="true">LLM hint</div>',
          '          <h1 id="getting-started">Getting Started <a class="header-anchor" href="#getting-started">#</a></h1>',
          '          <a href="/guide/browser/">Browser</a>',
          '          <a href="/guide/cli">CLI</a>',
          '          <a href="/api/">API</a>',
          '          <a href="/config/">Config</a>',
          '          <a href="/blog">Blog</a>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vitest.dev/guide/browser',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="browser-mode">Browser Mode <a class="header-anchor" href="#browser-mode">#</a></h1>',
          '          <p>Run tests in a browser.</p>',
          '          <h2 id="configuration">Configuration <a class="header-anchor" href="#configuration">#</a></h2>',
          '          <h3 id="example">Example <a class="header-anchor" href="#example">#</a></h3>',
          '          <div class="language-ts">',
          '            <pre class="shiki shiki-themes"><code><span class="line">export default defineConfig({})</span></code></pre>',
          '          </div>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vitest.dev/guide/cli',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="cli">Command Line Interface <a class="header-anchor" href="#cli">#</a></h1>',
          '          <h2 id="commands">Commands <a class="header-anchor" href="#commands">#</a></h2>',
          '          <h3 id="watch"><code>watch</code></h3>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vitest.dev/api',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="test">Test <a class="header-anchor" href="#test">#</a></h1>',
          '          <h2 id="expect">expect <a class="header-anchor" href="#expect">#</a></h2>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vitest.dev/config',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="configuring-vitest">Configuring Vitest <a class="header-anchor" href="#configuring-vitest">#</a></h1>',
          '          <p>Configuration docs.</p>',
          '          <h2 id="test">test <a class="header-anchor" href="#test">#</a></h2>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        return { version: '4.1.5' } as T;
      }
    };

    const report = await runDoc({
      doc: vitestDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(
      path.join(outputDir, 'vitest', 'pages', 'index.html'),
      'utf8'
    );
    const browserPage = await readFile(
      path.join(outputDir, 'vitest', 'pages', 'guide', 'browser.html'),
      'utf8'
    );
    const apiPage = await readFile(
      path.join(outputDir, 'vitest', 'pages', 'api.html'),
      'utf8'
    );
    const configPage = await readFile(
      path.join(outputDir, 'vitest', 'pages', 'config.html'),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'vitest', 'index.json'),
      'utf8'
    );
    const manifestContent = await readFile(
      path.join(outputDir, 'vitest', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://vitest.dev/blog');
    expect(rootPage).toContain('<h1>Vitest</h1>');
    expect(rootPage).toContain("A Vite-native unit test framework. It's fast!");
    expect(browserPage).toContain('data-language="ts"');
    expect(browserPage).toContain('export default defineConfig({})');
    expect(browserPage).not.toContain('header-anchor');
    expect(apiPage).toContain('Test');
    expect(configPage).toContain('Configuring Vitest');
    expect(indexContent).toContain('"path": "guide/browser"');
    expect(indexContent).toContain('"type": "browser"');
    expect(indexContent).toContain('"path": "guide/browser#configuration"');
    expect(indexContent).toContain('Browser Mode: Configuration');
    expect(indexContent).not.toContain('#example');
    expect(indexContent).toContain('"path": "guide/cli#commands"');
    expect(indexContent).toContain('"type": "cli"');
    expect(indexContent).toContain('"path": "api#expect"');
    expect(indexContent).toContain('"name": "expect"');
    expect(indexContent).toContain('"path": "config#test"');
    expect(indexContent).toContain('"name": "test"');
    expect(manifestContent).toContain('"version": "4.1.5"');
  });
});

