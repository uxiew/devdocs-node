import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { angularDefinition } from '../src/scrapers/angular.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-angular-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Angular v18+ fixture 页面。
 * @param title 页面标题。
 * @param body docs-viewer 主体。
 * @param navLinks 导航链接。
 * @param useDocsViewer 是否使用 `.docs-viewer` 包装。
 * @returns 完整 HTML。
 */
function createAngularPage(title: string, body: string, navLinks: string[], useDocsViewer = true): string {
  const viewer = useDocsViewer
    ? `<div class="docs-viewer"><h1 class="docs-title">${title}</h1>${body}</div>`
    : `<main docsviewer><header class="docs-reference-header"><span class="docs-reference-category">@angular/core</span><div class="docs-reference-title"><div><h1>${title}</h1><div class="docs-api-item-label">decorator</div></div><a class="docs-github-links" href="https://github.com/angular/angular">code</a></div><section class="docs-reference-description"><p>${title} API docs.</p></section></header>${body}</main>`;

  return [
    '<html><head><meta name="description" content="Angular docs"></head><body>',
    '<main class="docs-app-main-content">',
    '<docs-navigation-list><ul class="docs-navigation-list">',
    navLinks.map((href) => `<li><a href="${href}">${href}</a></li>`).join(''),
    '</ul></docs-navigation-list>',
    viewer,
    '</main><footer>Super-powered by Google ©2010-2026.</footer>',
    '</body></html>'
  ].join('');
}

/**
 * @description 创建 Angular docs-code fixture。
 * @param code 代码文本。
 * @returns 代码块 HTML。
 */
function createDocsCode(code: string): string {
  return `<div class="docs-code"><pre class="shiki" tabindex="0"><code>${code
    .split('\n')
    .map((line) => `<span class="line">${line}</span>`)
    .join('')}</code></pre></div>`;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('angularDefinition', () => {
  it('should crawl Angular v18+ docs and keep original Angular filter semantics', async () => {
    const outputDir = await createTempDir();
    const navLinks = ['/guide/components', '/api/core/Component', '/cli/build', '/reference/releases'];
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/@angular/core/latest', JSON.stringify({ version: '21.2.12' })],
      [
        'https://angular.dev/overview',
        createAngularPage(
          'What is Angular?',
          '<p>Angular overview.</p><a href="/guide/components/anatomy-of-components">Components</a>',
          navLinks
        )
      ],
      ['https://angular.dev/api', createAngularPage('API Reference', '<p><a href="/api/core/Component">Component</a></p>', navLinks)],
      ['https://angular.dev/cli', createAngularPage('CLI Reference', '<p><a href="/cli/build">build</a></p>', navLinks)],
      [
        'https://angular.dev/guide/components',
        createAngularPage(
          'Anatomy of a component',
          [
            '<div class="docs-breadcrumb">In-depth Guides</div>',
            '<h2 id="using-components"><a class="docs-anchor" href="#using-components">Using components</a></h2>',
            createDocsCode('@Component({ selector: "app-root" })\nexport class AppComponent {}'),
            '<p><a href="/api/core/Component">Component API</a></p>'
          ].join(''),
          navLinks
        )
      ],
      [
        'https://angular.dev/api/core/Component',
        createAngularPage(
          'Component',
          [
            '<docs-table-of-contents><h2>On this page</h2></docs-table-of-contents>',
            '<h2 id="api"><a class="docs-anchor" href="#api">API</a></h2>',
            createDocsCode('@ Component({\n  selector?: string\n})'),
            '<h2 id="description"><a class="docs-anchor" href="#description">Description</a></h2>'
          ].join(''),
          navLinks,
          false
        )
      ],
      [
        'https://angular.dev/cli/build',
        createAngularPage(
          'build',
          '<h2 id="options">Options</h2><div class="docs-ref-content"><div class="docs-reference-option"><code>configuration</code></div><div><p>One or more named builder configurations.</p></div><div class="docs-reference-type-and-default"><span>Value Type</span><code>string</code></div></div>',
          navLinks
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Angular fixture 页面。
       * @param url 页面 URL。
       * @returns HTML。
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
       * @description 返回 Angular npm latest fixture。
       * @param url JSON URL。
       * @returns JSON 数据。
       */
      async fetchJson<T>(url: string): Promise<T> {
        fetchedUrls.push(url);
        const json = htmlByUrl.get(url);

        if (!json) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return JSON.parse(json) as T;
      }
    };

    const report = await runDoc({
      doc: angularDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const guidePage = await readFile(path.join(outputDir, 'angular', 'pages', 'guide', 'components.html'), 'utf8');
    const apiPage = await readFile(path.join(outputDir, 'angular', 'pages', 'api', 'core', 'Component.html'), 'utf8');
    const cliPage = await readFile(path.join(outputDir, 'angular', 'pages', 'cli', 'build.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'angular', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'angular', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(6);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://angular.dev/reference/releases');
    expect(fetchedUrls).not.toContain('https://angular.dev/guide/components/anatomy-of-components');
    expect(guidePage).not.toContain('docs-breadcrumb');
    expect(guidePage).toContain('data-language="typescript"');
    expect(guidePage).toContain('href="../api/core/Component.html"');
    expect(apiPage).toContain('<h1>Component</h1>');
    expect(apiPage).not.toContain('docs-table-of-contents');
    expect(cliPage).toContain('<h3 id="configuration">configuration</h3>');
    expect(indexContent).toContain('Component: Description');
    expect(indexContent).toContain('"type": "Guide"');
    expect(indexContent).toContain('"type": "core"');
    expect(indexContent).toContain('"type": "CLI"');
    expect(manifestContent).toContain('"version": "21.2.12"');
  });
});
