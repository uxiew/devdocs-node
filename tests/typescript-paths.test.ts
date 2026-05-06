import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { typescriptDefinition } from '../src/scrapers/typescript.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-typescript-paths-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('typescriptDefinition path handling', () => {
  it('should keep original special handbook slugs classified as Handbook', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/handbook/download.html',
        [
          '<html>',
          '  <body>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h1>Download TypeScript</h1>',
          '      <h2 id="npm-install">npm Install</h2>',
          '    </div></div></article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/docs/handbook/why-create-typescript.html',
        [
          '<html>',
          '  <body>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h1>Why Create TypeScript</h1>',
          '      <h2 id="goals">Design Goals</h2>',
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
        id: 'typescript-special-slugs',
        startUrls: [
          'https://www.typescriptlang.org/docs/handbook/download.html',
          'https://www.typescriptlang.org/docs/handbook/why-create-typescript.html'
        ]
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const indexContent = await readFile(
      path.join(outputDir, 'typescript-special-slugs', 'index.json'),
      'utf8'
    );

    expect(indexContent).toContain('"path": "handbook/download"');
    expect(indexContent).toContain('"name": "Download TypeScript"');
    expect(indexContent).toContain('"type": "Handbook"');
    expect(indexContent).toContain('"path": "handbook/download#npm-install"');
    expect(indexContent).toContain('Download TypeScript: npm Install');
    expect(indexContent).toContain('"path": "handbook/why-create-typescript"');
    expect(indexContent).toContain('"name": "Why Create TypeScript"');
    expect(indexContent).toContain('"path": "handbook/why-create-typescript#goals"');
    expect(indexContent).toContain('Why Create TypeScript: Design Goals');
  });

  it('should keep handbook 2.x entry extraction close to the original rules', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/handbook/2/everyday-types.html',
        [
          '<html>',
          '  <body>',
          '    <nav id="sidebar">',
          '      <ul><li class="open highlighted"><button>Handbook</button></li></ul>',
          '    </nav>',
          '    <article><div class="whitespace raised"><div class="markdown">',
          '      <h1>Everyday Types</h1>',
          '      <h2 id="primitives">The primitives</h2>',
          '      <h3 id="noImplicitAny">noImplicitAny</h3>',
          '      <h3 id="jsx-types"><code>JSX.Element</code></h3>',
          '      <pre class="shiki">',
          '        <div class="language-id">tsx</div>',
          '        <div class="code-container"><code>',
          '          <div class="line">&lt;App /&gt;</div>',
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
        id: 'typescript-handbook-2',
        startUrls: ['https://www.typescriptlang.org/docs/handbook/2/everyday-types.html']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const handbookIndex = await readFile(
      path.join(outputDir, 'typescript-handbook-2', 'index.json'),
      'utf8'
    );
    const handbookPage = await readFile(
      path.join(outputDir, 'typescript-handbook-2', 'pages', 'handbook', '2', 'everyday-types.html'),
      'utf8'
    );

    expect(handbookIndex).toContain('"path": "handbook/2/everyday-types#primitives"');
    expect(handbookIndex).toContain('Everyday Types: The primitives');
    expect(handbookIndex).toContain('"path": "handbook/2/everyday-types#jsx-types"');
    expect(handbookIndex).toContain('Everyday Types: JSX.Element');
    expect(handbookIndex).not.toContain('#noImplicitAny');
    expect(handbookPage).toContain('data-language="typescript+html"');
    expect(handbookPage).toContain('&lt;App /&gt;');
  });

  it('should accept slashless docs and tsconfig urls without duplicating root pages', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/',
        [
          '<html>',
          '  <body>',
          '    <main>',
          '      <h1>TypeScript Documentation</h1>',
          '      <p><a href="/docs">Docs root without slash</a></p>',
          '      <p><a href="/tsconfig">TSConfig without slash</a></p>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/tsconfig/',
        [
          '<html>',
          '  <body>',
          '    <main>',
          '      <h2>Intro to the TSConfig Reference</h2>',
          '      <div class="compiler-content">',
          '        <h3 id="strict"><code>strict</code></h3>',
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
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    const report = await runDoc({
      doc: {
        ...typescriptDefinition,
        id: 'typescript-slashless',
        startUrls: ['https://www.typescriptlang.org/docs/']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const indexContent = await readFile(
      path.join(outputDir, 'typescript-slashless', 'index.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(2);
    expect(fetchedUrls).not.toContain('https://www.typescriptlang.org/docs');
    expect(fetchedUrls).toContain('https://www.typescriptlang.org/tsconfig/');
    expect(
      fetchedUrls.filter((url) => url === 'https://www.typescriptlang.org/docs/')
    ).toHaveLength(1);
    expect(indexContent).toContain('"path": "tsconfig#strict"');
  });

  it('should canonicalize handbook root links with and without trailing slash to avoid duplicate fetches', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/docs/',
        [
          '<html>',
          '  <body>',
          '    <main>',
          '      <h1>TypeScript Documentation</h1>',
          '      <p><a href="/docs/handbook/">Handbook slash</a></p>',
          '      <p><a href="/docs/handbook?ref=nav#top">Handbook no slash</a></p>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/docs/handbook',
        [
          '<html>',
          '  <body>',
          '    <main>',
          '      <div class="main-content-block headline"><h1>TypeScript Documentation</h1></div>',
          '      <h4 id="handbook-home">Handbook Home</h4>',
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
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    const report = await runDoc({
      doc: {
        ...typescriptDefinition,
        id: 'typescript-handbook-root',
        startUrls: ['https://www.typescriptlang.org/docs/']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const handbookFetches = fetchedUrls.filter(
      (url) => url === 'https://www.typescriptlang.org/docs/handbook'
    );

    expect(report.pageCount).toBe(2);
    expect(handbookFetches).toHaveLength(1);
  });

  it('should keep tsconfig subpages stable for path, type and additional entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://www.typescriptlang.org/tsconfig/',
        [
          '<html>',
          '  <body>',
          '    <main>',
          '      <h2>Intro to the TSConfig Reference</h2>',
          '      <div class="compiler-content">',
          '        <p><a href="/tsconfig/strictNullChecks.html?ref=nav#top">strictNullChecks</a></p>',
          '      </div>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://www.typescriptlang.org/tsconfig/strictNullChecks.html',
        [
          '<html>',
          '  <body>',
          '    <main>',
          '      <div class="markdown">',
          '        <h1>TSConfig</h1>',
          '        <h2 id="strict-null-checks">strictNullChecks</h2>',
          '      </div>',
          '      <div class="compiler-content">',
          '        <h3 id="related"><code>Related Options</code></h3>',
          '        <h3 id="not-indexed">Plain heading</h3>',
          '        <pre class="shiki">',
          '          <div class="language-id">json</div>',
          '          <div class="code-container"><code>',
          '            <div class="line">{</div>',
          '            <div class="line">  "strictNullChecks": true</div>',
          '            <div class="line">}</div>',
          '          </code></div>',
          '        </pre>',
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
        return { tag_name: 'v6.0.3' } as T;
      }
    };

    const report = await runDoc({
      doc: {
        ...typescriptDefinition,
        id: 'typescript-tsconfig-subpage',
        startUrls: ['https://www.typescriptlang.org/tsconfig/']
      },
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const pageContent = await readFile(
      path.join(
        outputDir,
        'typescript-tsconfig-subpage',
        'pages',
        'tsconfig',
        'strictNullChecks.html'
      ),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'typescript-tsconfig-subpage', 'index.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(2);
    expect(fetchedUrls).toContain('https://www.typescriptlang.org/tsconfig/strictNullChecks.html');
    expect(indexContent).toContain('"path": "tsconfig/strictNullChecks"');
    expect(indexContent).toContain('"type": "TSConfig Reference"');
    expect(indexContent).toContain('"path": "tsconfig/strictNullChecks#related"');
    expect(indexContent).not.toContain('#not-indexed');
    expect(pageContent).toContain('data-language="json"');
    expect(pageContent).toContain('"strictNullChecks": true');
  });
});
