import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { viteDefinition } from '../src/scrapers/vite.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-vite-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('viteDefinition', () => {
  it('should crawl guide pages, keep vitepress content clean, and skip blocked paths', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://vite.dev/guide/',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <div hidden aria-hidden="true">Are you an LLM?</div>',
          '          <h1 id="getting-started">Getting Started <a class="header-anchor" href="#getting-started">#</a></h1>',
          '          <p>Intro.</p>',
          '          <a href="./features.html">Features</a>',
          '          <a href="./../config/">Config</a>',
          '          <a href="/plugins/">Plugins</a>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vite.dev/guide/features.html',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="features">Features <a class="header-anchor" href="#features">#</a></h1>',
          '          <p>Feature overview.</p>',
          '          <div class="vp-code-group">',
          '            <div class="tabs"><label>npm</label></div>',
          '            <div class="language-ts">',
          '              <pre class="shiki shiki-themes" style="color:red"><code>',
          '                <span class="line">export const answer: number = 42</span>',
          '              </code></pre>',
          '            </div>',
          '          </div>',
          '          <h2 id="typescript">TypeScript Support <a class="header-anchor" href="#typescript">#</a></h2>',
          '          <h3 id="jsx">JSX <a class="header-anchor" href="#jsx">#</a></h3>',
          '          <details><summary>More</summary><p>Hidden details.</p></details>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vite.dev/config',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="config">Config <a class="header-anchor" href="#config">#</a></h1>',
          '          <p>Config reference.</p>',
          '          <h2 id="shared-options">Shared Options <a class="header-anchor" href="#shared-options">#</a></h2>',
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
        return { version: '8.0.9' } as T;
      }
    };

    const report = await runDoc({
      doc: viteDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(
      path.join(outputDir, 'vite', 'pages', 'index.html'),
      'utf8'
    );
    const featuresPage = await readFile(
      path.join(outputDir, 'vite', 'pages', 'features.html'),
      'utf8'
    );
    const configPage = await readFile(
      path.join(outputDir, 'vite', 'pages', 'config.html'),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'vite', 'index.json'),
      'utf8'
    );
    const manifestContent = await readFile(
      path.join(outputDir, 'vite', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://vite.dev/plugins/');
    expect(rootPage).toContain('<h1>Vite</h1>');
    expect(rootPage).toContain('Next Generation Frontend Tooling');
    expect(featuresPage).toContain('data-language="ts"');
    expect(featuresPage).toContain('export const answer: number = 42');
    expect(featuresPage).not.toContain('class="tabs"');
    expect(featuresPage).not.toContain('header-anchor');
    expect(featuresPage).toContain('<div><summary>More</summary><p>Hidden details.</p></div>');
    expect(configPage).toContain('Config');
    expect(indexContent).toContain('"path": "index"');
    expect(indexContent).toContain('"type": "Vite"');
    expect(indexContent).toContain('"path": "features#typescript"');
    expect(indexContent).toContain('Features: TypeScript Support');
    expect(indexContent).toContain('"path": "config#shared-options"');
    expect(manifestContent).toContain('"version": "8.0.9"');
  });
});
