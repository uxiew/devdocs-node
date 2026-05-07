import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { prettierDefinition } from '../src/scrapers/prettier.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-prettier-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造最小 Docusaurus 侧边栏，供 Prettier 类型推导使用。
 * @param activePath 当前激活路径。
 * @param category 当前分类。
 * @returns 侧边栏 HTML。
 */
function createSidebar(activePath: string, category = 'Usage'): string {
  return [
    '<nav class="menu">',
    '  <ul class="theme-doc-sidebar-menu">',
    '    <li class="theme-doc-sidebar-item-category-level-1">',
    '      <a class="menu__link menu__link--sublist" href="/docs/">About</a>',
    `      <a class="menu__link${activePath === '/docs/' ? ' menu__link--active' : ''}" href="/docs/">About</a>`,
    '      <a class="menu__link" href="/docs/why-prettier">Why Prettier?</a>',
    '    </li>',
    '    <li class="theme-doc-sidebar-item-category-level-1">',
    `      <a class="menu__link menu__link--sublist" href="/docs/install">${category}</a>`,
    `      <a class="menu__link${activePath === '/docs/install' ? ' menu__link--active' : ''}" href="/docs/install">Install</a>`,
    `      <a class="menu__link${activePath === '/docs/options' ? ' menu__link--active' : ''}" href="/docs/options">Options</a>`,
    '      <a class="menu__link" href="/docs/next/cli">Next CLI</a>',
    '    </li>',
    '  </ul>',
    '</nav>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('prettierDefinition', () => {
  it('should crawl Docusaurus pages, skip next docs and keep clean code blocks', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://prettier.io/docs/',
        [
          '<html>',
          '  <head><meta name="description" content="Opinionated code formatter"></head>',
          '  <body>',
          createSidebar('/docs/'),
          '    <main><article><div class="theme-doc-markdown markdown">',
          '      <h1>What is Prettier?<a class="hash-link" href="#what-is-prettier">#</a></h1>',
          '      <p>Prettier is an opinionated code formatter.</p>',
          '      <a href="/docs/install">Install</a>',
          '    </div></article></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://prettier.io/docs/why-prettier',
        [
          '<html>',
          '  <head><meta name="description" content="Why Prettier"></head>',
          '  <body>',
          createSidebar('/docs/'),
          '    <main><article><div class="theme-doc-markdown markdown">',
          '      <h1>Why Prettier?</h1>',
          '      <p>Prettier removes style debates.</p>',
          '    </div></article></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://prettier.io/docs/install',
        [
          '<html>',
          '  <head><meta name="description" content="Install Prettier"></head>',
          '  <body>',
          createSidebar('/docs/install'),
          '    <main><article><div class="theme-doc-markdown markdown">',
          '      <h1>Install</h1>',
          '      <h2 id="set-up-your-editor">Set up your editor​<a class="hash-link" href="#set-up-your-editor">#</a></h2>',
          '      <p>Use your package manager.</p>',
          '      <pre tabindex="0" class="prism-code language-bash" style="color:red"><code>',
          '        <div class="token-line"><span>npm install --save-dev --save-exact prettier</span></div>',
          '      </code></pre>',
          '      <a href="/docs/options#tab-width" target="_blank">Options</a>',
          '    </div></article></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://prettier.io/docs/options',
        [
          '<html>',
          '  <head><meta name="description" content="Prettier options"></head>',
          '  <body>',
          createSidebar('/docs/options', 'Configuring Prettier'),
          '    <main><article><div class="theme-doc-markdown markdown">',
          '      <h1>Options</h1>',
          '      <h2 id="tab-width">Tab Width​<a class="hash-link" href="#tab-width">#</a></h2>',
          '      <p>Specify the number of spaces per indentation-level.</p>',
          '    </div></article></main>',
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
        return { version: '3.8.3' } as T;
      }
    };

    const report = await runDoc({
      doc: prettierDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const installPage = await readFile(
      path.join(outputDir, 'prettier', 'pages', 'install.html'),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'prettier', 'index.json'),
      'utf8'
    );
    const manifestContent = await readFile(
      path.join(outputDir, 'prettier', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://prettier.io/docs/next/cli');
    expect(installPage).toContain('data-language="bash"');
    expect(installPage).toContain('npm install --save-dev --save-exact prettier');
    expect(installPage).toContain('href="options.html#tab-width"');
    expect(installPage).not.toContain('token-line');
    expect(installPage).not.toContain('hash-link');
    expect(indexContent).toContain('"name": "What is Prettier?"');
    expect(indexContent).toContain('"type": "About"');
    expect(indexContent).toContain('"path": "install#set-up-your-editor"');
    expect(indexContent).toContain('"name": "Set up your editor"');
    expect(indexContent).toContain('"type": "Install"');
    expect(indexContent).toContain('"path": "options#tab-width"');
    expect(manifestContent).toContain('"version": "3.8.3"');
  });
});
