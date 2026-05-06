import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { typescriptDefinition } from '../src/scrapers/typescript.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-typescript-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('typescriptDefinition', () => {
  it('should crawl handbook and tsconfig pages with multi-base rules', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/',
        [
          '<html>',
          '  <head><meta name="description" content="TypeScript docs root"></head>',
          '  <body>',
          '    <main>',
          '      <div class="main-content-block headline" style="margin-top:40px">',
          '        <h1>TypeScript Documentation</h1>',
          '      </div>',
          '      <h4 id="handbook">Handbook</h4>',
          '      <p><a href="/docs/handbook/intro.html">Intro</a></p>',
          '      <p><a href="/tsconfig/">TSConfig</a></p>',
          '      <p><a href="/docs/handbook/release-notes/typescript-5-0.html">Skip release notes</a></p>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/docs/handbook/intro.html',
        [
          '<html>',
          '  <head><meta name="description" content="Handbook intro"></head>',
          '  <body>',
          '    <nav id="sidebar">',
          '      <ul>',
          '        <li class="open highlighted"><button>Handbook</button></li>',
          '      </ul>',
          '    </nav>',
          '    <article>',
          '      <div class="whitespace raised">',
          '        <div class="markdown">',
          '          <h1>The TypeScript Handbook</h1>',
          '          <h2 id="about">About this Handbook</h2>',
          '          <p>Intro text.</p>',
          '          <pre class="shiki light-plus">',
          '            <div class="language-id">ts</div>',
          '            <div class="code-container"><code>',
          '              <div class="line">const value = 1;</div>',
          '              <div class="line">console.log(value);</div>',
          '            </code></div>',
          '          </pre>',
          '          <p><a href="/play/">Playground</a></p>',
          '        </div>',
          '      </div>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html',
        [
          '<html>',
          '  <head><meta name="description" content="Declaration files intro"></head>',
          '  <body>',
          '    <nav id="sidebar">',
          '      <ul>',
          '        <li class="open highlighted"><button>Declaration Files</button></li>',
          '      </ul>',
          '    </nav>',
          '    <article>',
          '      <div class="whitespace raised">',
          '        <div class="markdown">',
          '          <h1>Introduction</h1>',
          '          <h2 id="declaration-reference">Declaration Reference</h2>',
          '        </div>',
          '      </div>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/docs/handbook/basic-types.html',
        [
          '<html>',
          '  <head><meta name="description" content="Deprecated basic types"></head>',
          '  <body>',
          '    <nav id="sidebar">',
          '      <ul>',
          '        <li class="open highlighted"><button>Handbook</button></li>',
          '      </ul>',
          '    </nav>',
          '    <article>',
          '      <div class="whitespace raised">',
          '        <div class="markdown">',
          '          <h1>Basic Types</h1>',
          '          <h2 id="numbers">Numbers</h2>',
          '        </div>',
          '      </div>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/tsconfig/',
        [
          '<html>',
          '  <head><meta name="description" content="TSConfig reference"></head>',
          '  <body>',
          '    <main>',
          '      <div class="markdown">',
          '        <h2 id="Type_Checking_1">#Type Checking</h2>',
          '      </div>',
          '      <div class="compiler-content">',
          '        <h3 id="allowJs"><code>allowJs</code></h3>',
          '        <pre class="shiki light-plus tsconfig">',
          '          <div class="language-id">json</div>',
          '          <div class="code-container"><code>',
          '            <div class="line">{</div>',
          '            <div class="line">  "compilerOptions": {}</div>',
          '            <div class="line">}</div>',
          '          </code></div>',
          '        </pre>',
          '        <p><a href="/tsconfig/tsconfig.json.html">tsconfig json doc</a></p>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 TypeScript fixture 页面。
       * @param url 页面地址。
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
       * @description 版本检查返回固定 release。
       * @returns GitHub release 响应。
       */
      async fetchJson<T>(): Promise<T> {
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    const report = await runDoc({
      doc: typescriptDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain(
      'https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html'
    );
    expect(fetchedUrls).not.toContain('https://www.typescriptlang.org/play/');
    expect(fetchedUrls).not.toContain('https://www.typescriptlang.org/tsconfig/tsconfig.json.html');

    const rootPage = await readFile(
      path.join(outputDir, 'typescript', 'pages', 'index.html'),
      'utf8'
    );
    const handbookPage = await readFile(
      path.join(outputDir, 'typescript', 'pages', 'handbook', 'intro.html'),
      'utf8'
    );
    const tsconfigPage = await readFile(
      path.join(outputDir, 'typescript', 'pages', 'tsconfig.html'),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'typescript', 'index.json'),
      'utf8'
    );
    const manifestContent = await readFile(
      path.join(outputDir, 'typescript', 'manifest.json'),
      'utf8'
    );

    expect(rootPage).toContain('<h2 id="handbook">Handbook</h2>');
    expect(rootPage).toContain('<h1 id="type-script-documentation">TypeScript Documentation</h1>');
    expect(rootPage).not.toContain('main-content-block headline');
    expect(handbookPage).toContain('data-language="ts"');
    expect(handbookPage).toContain('const value = 1;');
    expect(handbookPage).toContain('console.log(value);');
    expect(handbookPage).not.toContain('class="markdown"');
    expect(tsconfigPage).not.toContain('class="compiler-content"');
    expect(tsconfigPage).toContain('data-language="json"');
    expect(tsconfigPage).toContain('"compilerOptions": {}');
    expect(indexContent).toContain('"path": "tsconfig"');
    expect(indexContent).toContain('"type": "TSConfig Reference"');
    expect(indexContent).toContain('"path": "tsconfig#allowJs"');
    expect(indexContent).toContain('"path": "handbook/intro#about"');
    expect(indexContent).toContain('The TypeScript Handbook: About this Handbook');
    expect(manifestContent).toContain('"version": "6.0.3"');
  });

  it('should classify declaration files and deprecated handbook pages closer to the original scraper', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html',
        [
          '<html>',
          '  <body>',
          '    <nav id="sidebar">',
          '      <ul><li class="open highlighted"><button>Declaration Files</button></li></ul>',
          '    </nav>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h1>Introduction</h1>',
          '      <h2 id="declaration-reference">Declaration Reference</h2>',
          '    </div></div></article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/docs/handbook/basic-types.html',
        [
          '<html>',
          '  <body>',
          '    <section id="deprecated-content">',
          '      <div id="deprecated-icon">!</div>',
          '      <h3>This page has been deprecated</h3>',
          '      <p>Use the new handbook page instead.</p>',
          '    </section>',
          '    <nav id="sidebar">',
          '      <ul><li class="open highlighted"><button>Handbook</button></li></ul>',
          '    </nav>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h1>Basic Types</h1>',
          '      <h2 id="numbers">Numbers</h2>',
          '    </div></div></article>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    await runDoc({
      doc: {
        ...typescriptDefinition,
        startUrls: ['https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    await runDoc({
      doc: {
        ...typescriptDefinition,
        id: 'typescript-deprecated',
        startUrls: ['https://www.typescriptlang.org/docs/handbook/basic-types.html']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const declarationIndex = await readFile(
      path.join(outputDir, 'typescript', 'index.json'),
      'utf8'
    );
    const deprecatedIndex = await readFile(
      path.join(outputDir, 'typescript-deprecated', 'index.json'),
      'utf8'
    );
    const deprecatedPage = await readFile(
      path.join(outputDir, 'typescript-deprecated', 'pages', 'handbook', 'basic-types.html'),
      'utf8'
    );

    expect(declarationIndex).toContain('"type": "Declaration Files"');
    expect(declarationIndex).toContain(
      '"path": "handbook/declaration-files/introduction#declaration-reference"'
    );
    expect(deprecatedIndex).toContain('"type": "Handbook (deprecated)"');
    expect(deprecatedIndex).not.toContain('#numbers');
    expect(deprecatedPage).toContain('class="deprecated"');
    expect(deprecatedPage).toContain('Use the new handbook page instead.');
    expect(deprecatedPage).not.toContain('This page has been deprecated');
  });

  it('should keep declaration-files entries limited to h2 and h3 code sections', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/handbook/declaration-files/library-structures.html',
        [
          '<html>',
          '  <body>',
          '    <nav id="sidebar">',
          '      <ul><li class="open highlighted"><button>Declaration Files</button></li></ul>',
          '    </nav>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h1>Library Structures</h1>',
          '      <h2 id="global-library-template">Global Library Template</h2>',
          '      <h3 id="overview">Overview</h3>',
          '      <h3 id="umd"><code>UMD</code></h3>',
          '      <pre class="shiki">',
          '        <div class="language-id">ts</div>',
          '        <div class="code-container"><code>',
          '          <div class="line">export as namespace myLib;</div>',
          '        </code></div>',
          '      </pre>',
          '    </div></div></article>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    await runDoc({
      doc: {
        ...typescriptDefinition,
        id: 'typescript-declaration-files',
        startUrls: ['https://www.typescriptlang.org/docs/handbook/declaration-files/library-structures.html']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const declarationIndex = await readFile(
      path.join(outputDir, 'typescript-declaration-files', 'index.json'),
      'utf8'
    );
    const declarationPage = await readFile(
      path.join(
        outputDir,
        'typescript-declaration-files',
        'pages',
        'handbook',
        'declaration-files',
        'library-structures.html'
      ),
      'utf8'
    );

    expect(declarationIndex).toContain('"type": "Declaration Files"');
    expect(declarationIndex).toContain(
      '"path": "handbook/declaration-files/library-structures#global-library-template"'
    );
    expect(declarationIndex).toContain('Library Structures: Global Library Template');
    expect(declarationIndex).toContain('"path": "handbook/declaration-files/library-structures#umd"');
    expect(declarationIndex).toContain('Library Structures: UMD');
    expect(declarationIndex).not.toContain('#overview');
    expect(declarationPage).toContain('data-language="ts"');
    expect(declarationPage).toContain('export as namespace myLib;');
  });

  it('should fall back to title for handbook type when sidebar metadata is missing', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html',
        [
          '<html>',
          '  <body>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h2>Migrating from JavaScript</h2>',
          '      <p>Guide content.</p>',
          '      <h2 id="typescript-tooling">TypeScript Tooling</h2>',
          '      <h3 id="allowjs"><code>allowJs</code></h3>',
          '    </div></div></article>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    await runDoc({
      doc: {
        ...typescriptDefinition,
        id: 'typescript-fallback-title',
        startUrls: ['https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const handbookIndex = await readFile(
      path.join(outputDir, 'typescript-fallback-title', 'index.json'),
      'utf8'
    );

    expect(handbookIndex).toContain('"name": "Migrating from JavaScript"');
    expect(handbookIndex).toContain('"type": "Migrating from JavaScript"');
    expect(handbookIndex).toContain(
      '"path": "handbook/migrating-from-javascript#typescript-tooling"'
    );
    expect(handbookIndex).toContain(
      'Migrating from JavaScript: TypeScript Tooling'
    );
    expect(handbookIndex).toContain('"path": "handbook/migrating-from-javascript#allowjs"');
    expect(handbookIndex).toContain('Migrating from JavaScript: allowJs');
  });
});
