import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { vueUseDefinition } from '../src/scrapers/vueuse.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-vueuse-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('vueUseDefinition', () => {
  it('should crawl VueUse functions and package pages close to the original scraper', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://vueuse.org/functions',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <div hidden aria-hidden="true">LLM hint</div>',
          '          <h1 id="functions">Functions <a class="header-anchor" href="#functions">#</a></h1>',
          '          <p>All functions.</p>',
          '          <a href="/shared/createGlobalState/">createGlobalState</a>',
          '          <a href="/useMouse/">useMouse legacy URL</a>',
          '          <a href="/math/README">Math package README</a>',
          '          <a href="/add-ons">Add-ons</a>',
          '          <a href="/ecosystem">Ecosystem</a>',
          '          <a href="/contributing">Contributing</a>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vueuse.org/core/usemouse/',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="usemouse">useMouse <a class="header-anchor" href="#usemouse">#</a></h1>',
          '          <p>Reactive mouse position.</p>',
          '          <a href="/functions#category=Sensors">Sensors</a>',
          '          <a href="/guide/components">Component Usage Guide</a>',
          '          <div class="demo">interactive demo</div>',
          '          <h2 id="demo">Demo <a class="header-anchor" href="#demo">#</a></h2>',
          '          <h2 id="basic-usage">Basic Usage <a class="header-anchor" href="#basic-usage">#</a></h2>',
          '          <div class="vp-code-group">',
          '            <div class="tabs"><label>ts</label></div>',
          '            <div class="language-ts">',
          '              <pre class="shiki shiki-themes"><code><span class="line">const { x, y } = useMouse()</span></code></pre>',
          '            </div>',
          '          </div>',
          '          <h2 id="source">Source <a class="header-anchor" href="#source">#</a></h2>',
          '          <h2 id="contributors">Contributors</h2><div>contributors list</div>',
          '          <h2 id="changelog">Changelog</h2><div>release notes</div>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vueuse.org/shared/createglobalstate/',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="createglobalstate">createGlobalState <a class="header-anchor" href="#createglobalstate">#</a></h1>',
          '          <p>Keep state in the global scope.</p>',
          '          <a href="/functions#category=State">State</a>',
          '          <span class="lang">ts</span>',
          '          <pre class="vp-code-dark"><code>dark duplicate</code></pre>',
          '          <div class="grid">',
          '            <div opacity="0.6">Header</div>',
          '            <div>Value</div>',
          '          </div>',
          '          <h2 id="usage">Usage <a class="header-anchor" href="#usage">#</a></h2>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vueuse.org/math/readme/',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="vueuse-math">@vueuse/math <a class="header-anchor" href="#vueuse-math">#</a></h1>',
          '          <p>Math utilities.</p>',
          '          <h2 id="usage">Usage <a class="header-anchor" href="#usage">#</a></h2>',
          '        </div>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://vueuse.org/guide/components',
        [
          '<html>',
          '  <body>',
          '    <main class="main">',
          '      <div class="VPDoc">',
          '        <div class="content-container">',
          '          <h1 id="components">Components <a class="header-anchor" href="#components">#</a></h1>',
          '          <p>Component usage.</p>',
          '          <h2 id="install">Install <a class="header-anchor" href="#install">#</a></h2>',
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
        return { version: '14.2.1' } as T;
      }
    };

    const report = await runDoc({
      doc: vueUseDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const functionsPage = await readFile(
      path.join(outputDir, 'vueuse', 'pages', 'functions.html'),
      'utf8'
    );
    const useMousePage = await readFile(
      path.join(outputDir, 'vueuse', 'pages', 'core', 'usemouse.html'),
      'utf8'
    );
    const sharedPage = await readFile(
      path.join(outputDir, 'vueuse', 'pages', 'shared', 'createglobalstate.html'),
      'utf8'
    );
    const mathPage = await readFile(
      path.join(outputDir, 'vueuse', 'pages', 'math.html'),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'vueuse', 'index.json'),
      'utf8'
    );
    const manifestContent = await readFile(
      path.join(outputDir, 'vueuse', 'manifest.json'),
      'utf8'
    );
    const metaContent = await readFile(
      path.join(outputDir, 'vueuse', 'meta.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls[0]).toBe('https://vueuse.org/functions');
    expect(fetchedUrls).toContain('https://vueuse.org/core/usemouse/');
    expect(fetchedUrls).toContain('https://vueuse.org/math/readme/');
    expect(fetchedUrls).not.toContain('https://vueuse.org/add-ons');
    expect(fetchedUrls).not.toContain('https://vueuse.org/ecosystem');
    expect(fetchedUrls).not.toContain('https://vueuse.org/contributing');
    expect(functionsPage).toContain('href="core/usemouse.html"');
    expect(functionsPage).not.toContain('LLM hint');
    expect(useMousePage).toContain('data-language="ts"');
    expect(useMousePage).toContain('const { x, y } = useMouse()');
    expect(useMousePage).not.toContain('interactive demo');
    expect(useMousePage).not.toContain('id="demo"');
    expect(useMousePage).not.toContain('contributors list');
    expect(useMousePage).not.toContain('release notes');
    expect(useMousePage).not.toContain('class="tabs"');
    expect(useMousePage).not.toContain('header-anchor');
    expect(sharedPage).toContain('<table class="grid">');
    expect(sharedPage).toContain('<th>Header</th>');
    expect(sharedPage).toContain('<td>Value</td>');
    expect(sharedPage).not.toContain('dark duplicate');
    expect(mathPage).toContain('@vueuse/math');
    expect(indexContent).toContain('"path": "functions"');
    expect(indexContent).toContain('"type": "Guide"');
    expect(indexContent).toContain('"path": "core/usemouse"');
    expect(indexContent).toContain('"type": "Sensors"');
    expect(indexContent).toContain('"path": "core/usemouse#basic-usage"');
    expect(indexContent).toContain('useMouse: Basic Usage');
    expect(indexContent).not.toContain('#demo');
    expect(indexContent).not.toContain('#source');
    expect(indexContent).toContain('"path": "shared/createglobalstate#usage"');
    expect(indexContent).toContain('"type": "State"');
    expect(indexContent).toContain('"path": "math"');
    expect(indexContent).toContain('"type": "@Math"');
    expect(indexContent).toContain('"path": "guide/components"');
    expect(vueUseDefinition.runExpectations).toMatchObject({
      minPageCount: 250,
      minEntryCount: 1000,
      requiredPaths: expect.arrayContaining(['functions', 'core/usemouse', 'math']),
      requiredTypes: expect.arrayContaining(['Guide', 'Sensors', '@Math'])
    });
    expect(manifestContent).toContain('"version": "14.2.1"');
    expect(manifestContent).toContain('Anthony Fu');
    expect(metaContent).toContain('Licensed under the MIT License');
  });
});
