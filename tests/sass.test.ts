import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { sassDefinition } from '../src/scrapers/sass.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-sass-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Sass documentation fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createSassPage(title: string, body: string): string {
  return [
    '<html><body><main id="main-content">',
    `<h1>${title}</h1>`,
    body,
    '</main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('sassDefinition', () => {
  it('should crawl Sass docs, normalize signatures and skip breaking changes', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/sass/latest', JSON.stringify({ version: '1.89.1' })],
      [
        'https://sass-lang.com/documentation/',
        createSassPage(
          'Sass',
          [
            '<a href="/documentation/syntax/">Syntax</a>',
            '<a href="/documentation/modules/color/">Color</a>',
            '<a href="/documentation/breaking-changes/slash-div/">Breaking</a>',
            '<div class="sl-c-alert">alert</div>'
          ].join('')
        )
      ],
      [
        'https://sass-lang.com/documentation/syntax/',
        createSassPage(
          'Syntax',
          '<pre class="language-scss">$color: red;</pre><a href="/documentation/">Home</a>'
        )
      ],
      [
        'https://sass-lang.com/documentation/modules/color/',
        createSassPage(
          'sass:color',
          [
            '<pre class="signature">adjust($color, $red: null)</pre>',
            '<pre class="signature">$pi</pre>',
            '<pre class="language-sass">$color: red</pre>',
            '<pre class="language-css">.demo { color: red; }</pre>',
            '<div class="sl-c-callout--function" id="duplicate">callout</div>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Sass fixture 页面。
       * @param url 页面 URL。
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
       * @description 返回 npm latest fixture。
       * @param url JSON URL。
       * @returns JSON 数据。
       */
      async fetchJson<T>(url: string): Promise<T> {
        fetchedUrls.push(url);
        const json = htmlByUrl.get(url);

        if (!json) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return JSON.parse(json) as T;
      }
    };

    const report = await runDoc({
      doc: sassDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const syntaxPage = await readFile(path.join(outputDir, 'sass', 'pages', 'syntax.html'), 'utf8');
    const colorPage = await readFile(path.join(outputDir, 'sass', 'pages', 'modules', 'color.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'sass', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'sass', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://sass-lang.com/documentation/breaking-changes/slash-div/');
    expect(syntaxPage).toContain('data-language="scss"');
    expect(colorPage).toContain('id="adjust"');
    expect(colorPage).toContain('id="pi"');
    expect(colorPage).toContain('// SASS');
    expect(colorPage).toContain('/* CSS */');
    expect(colorPage).not.toContain('id="duplicate"');
    expect(indexContent).toContain('"name": "adjust"');
    expect(indexContent).toContain('"type": "Functions"');
    expect(indexContent).toContain('"type": "Variable"');
    expect(manifestContent).toContain('"version": "1.89.1"');
  });
});
