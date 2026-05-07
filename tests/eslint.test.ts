import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { eslintDefinition } from '../src/scrapers/eslint.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-eslint-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造最小 ESLint 文档侧边栏。
 * @param activePath 当前激活路径。
 * @returns 侧边栏 HTML。
 */
function createSidebar(activePath: string): string {
  return [
    '<nav class="docs-index">',
    '  <ol>',
    '    <li>',
    '      <a href="/docs/latest/use/">Use ESLint in Your Project</a>',
    '      <ol>',
    `        <li><a href="/docs/latest/use/getting-started"${activePath === 'use/getting-started' ? ' aria-current="page"' : ''}>Getting Started</a></li>`,
    '        <li>',
    '          <a href="/docs/latest/use/configure/">Configure ESLint</a>',
    '          <ol>',
    `            <li><a href="/docs/latest/use/configure/rules"${activePath === 'use/configure/rules' ? ' aria-current="page"' : ''}>Configure Rules</a></li>`,
    '          </ol>',
    '        </li>',
    '      </ol>',
    '    </li>',
    '    <li><a href="/docs/latest/rules/no-unused-vars">Rules</a></li>',
    '    <li><a href="/docs/latest/use/configure/migration-guide">Migration Guide</a></li>',
    '    <li><a href="/docs/latest/use/migrating-from-v8">Migrating from v8</a></li>',
    '    <li><a href="/docs/latest/maintain/">Maintain</a></li>',
    '  </ol>',
    '</nav>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('eslintDefinition', () => {
  it('should crawl scoped docs, skip migration paths and clean prism code blocks', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://eslint.org/docs/latest/',
        [
          '<html>',
          '  <head><meta name="description" content="ESLint documentation"></head>',
          '  <body>',
          createSidebar('index'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>Documentation</h1>',
          '      <p>ESLint documentation index.</p>',
          '      <a href="use/getting-started">Getting Started</a>',
          '    </div></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://eslint.org/docs/latest/use',
        [
          '<html>',
          '  <head><meta name="description" content="Use ESLint"></head>',
          '  <body>',
          createSidebar('use'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>Use ESLint in Your Project</h1>',
          '      <p>Use ESLint locally or in CI.</p>',
          '    </div></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://eslint.org/docs/latest/use/getting-started',
        [
          '<html>',
          '  <head><meta name="description" content="Getting started"></head>',
          '  <body>',
          createSidebar('use/getting-started'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>Getting Started with ESLint</h1>',
          '      <div class="docs-toc">Table of contents</div>',
          '      <p class="intro">Install and configure ESLint.</p>',
          '      <pre class="language-shell line-numbers-mode" style="color:red"><code class="language-shell"><span class="token function">npm</span> init @eslint/config@latest</code><div class="line-numbers-wrapper"><span>1</span></div></pre>',
          '      <a href="../rules/no-unused-vars">no-unused-vars</a>',
          '      <a href="configure/rules">Configure Rules</a>',
          '    </div></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://eslint.org/docs/latest/rules/no-unused-vars',
        [
          '<html>',
          '  <head><meta name="description" content="Disallow unused variables"></head>',
          '  <body>',
          createSidebar('rules/no-unused-vars'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>no-unused-vars</h1>',
          '      <p>Disallow unused variables.</p>',
          '    </div></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://eslint.org/docs/latest/use/configure',
        [
          '<html>',
          '  <head><meta name="description" content="Configure ESLint"></head>',
          '  <body>',
          createSidebar('use/configure'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>Configure ESLint</h1>',
          '      <p>Configure ESLint behavior.</p>',
          '    </div></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://eslint.org/docs/latest/use/configure/rules',
        [
          '<html>',
          '  <head><meta name="description" content="Configure rules"></head>',
          '  <body>',
          createSidebar('use/configure/rules'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>Configure Rules</h1>',
          '      <p>Configure rule severities.</p>',
          '    </div></main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://eslint.org/docs/latest/use/configure/migration-guide',
        [
          '<html>',
          '  <head><meta name="description" content="Migration guide"></head>',
          '  <body>',
          createSidebar('use/configure/migration-guide'),
          '    <main id="main"><div class="docs-main__content">',
          '      <h1>Configuration Migration Guide</h1>',
          '      <p>Migrate configuration files.</p>',
          '    </div></main>',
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
        return { version: '10.3.0' } as T;
      }
    };

    const report = await runDoc({
      doc: eslintDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const gettingStartedPage = await readFile(
      path.join(outputDir, 'eslint', 'pages', 'use', 'getting-started.html'),
      'utf8'
    );
    const indexContent = await readFile(
      path.join(outputDir, 'eslint', 'index.json'),
      'utf8'
    );
    const manifestContent = await readFile(
      path.join(outputDir, 'eslint', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(7);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://eslint.org/docs/latest/use/migrating-from-v8');
    expect(fetchedUrls).not.toContain('https://eslint.org/docs/latest/maintain');
    expect(gettingStartedPage).toContain('data-language="shell"');
    expect(gettingStartedPage).toContain('npm init @eslint/config@latest');
    expect(gettingStartedPage).toContain('href="../rules/no-unused-vars.html"');
    expect(gettingStartedPage).not.toContain('line-numbers-wrapper');
    expect(gettingStartedPage).not.toContain('docs-toc');
    expect(indexContent).toContain('"name": "Documentation"');
    expect(indexContent).toContain('"type": "ESLint"');
    expect(indexContent).toContain('"name": "Getting Started with ESLint"');
    expect(indexContent).toContain('"type": "Use ESLint in Your Project"');
    expect(indexContent).toContain('"name": "no-unused-vars"');
    expect(indexContent).toContain('"type": "Rules"');
    expect(manifestContent).toContain('"version": "10.3.0"');
  });
});
