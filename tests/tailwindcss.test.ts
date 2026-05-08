import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { tailwindCssDefinition } from '../src/scrapers/tailwindcss.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-tailwind-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Tailwind CSS fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createTailwindPage(title: string, body: string): string {
  return [
    '<html><body>',
    '<nav><h5>Core Concepts</h5><ul><li><a href="/docs/">Installation</a></li><li><a href="/docs/color">Colors</a></li><li><a href="/docs/hover-focus-and-other-states">Hover, focus, and other states</a></li></ul></nav>',
    '<main>',
    `<div><h1>${title}</h1></div>`,
    body,
    '</main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('tailwindCssDefinition', () => {
  it('should crawl Tailwind CSS docs, skip setup pages and preserve semantic classes', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://api.github.com/repos/tailwindlabs/tailwindcss/releases/latest', JSON.stringify({ tag_name: 'v4.1.11' })],
      [
        'https://tailwindcss.com/docs/',
        createTailwindPage(
          'Tailwind CSS',
          [
            '<a href="/docs/color">Colors</a>',
            '<a href="/docs/hover-focus-and-other-states">States</a>',
            '<a href="/docs/installation">Install</a>',
            '<svg></svg>'
          ].join('')
        )
      ],
      [
        'https://tailwindcss.com/docs/color',
        createTailwindPage(
          'Colors',
          [
            '<p data-section>Styling</p>',
            '<pre><code><span class="line">.text-red-500 { color: red; }</span></code></pre>',
            '<div><button>Show more</button></div>',
            '<div id="class-reference"></div><table><tbody>',
            Array.from({ length: 11 }, (_value, index) => `<tr><td>.text-${index}</td></tr>`).join(''),
            '</tbody></table>'
          ].join('')
        )
      ],
      [
        'https://tailwindcss.com/docs/hover-focus-and-other-states',
        createTailwindPage(
          'Hover, focus, and other states',
          '<pre><code><span class="line">&lt;button class="hover:bg-blue-500"&gt;Save&lt;/button&gt;</span></code></pre><hr>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Tailwind fixture 页面。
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
       * @description 返回 GitHub release fixture。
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
      doc: tailwindCssDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'tailwindcss', 'pages', 'index.html'), 'utf8');
    const colorPage = await readFile(path.join(outputDir, 'tailwindcss', 'pages', 'color.html'), 'utf8');
    const statesPage = await readFile(path.join(outputDir, 'tailwindcss', 'pages', 'hover-focus-and-other-states.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'tailwindcss', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'tailwindcss', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://tailwindcss.com/docs/installation');
    expect(rootPage).not.toContain('<nav');
    expect(rootPage).not.toContain('<svg');
    expect(colorPage).toContain('data-language="css"');
    expect(colorPage).toContain('class="long-quick-reference"');
    expect(colorPage).not.toContain('Show more');
    expect(statesPage).toContain('data-language="html"');
    expect(statesPage).not.toContain('<hr');
    expect(indexContent).toContain('"name": "Colors"');
    expect(indexContent).toContain('"type": "Core Concepts"');
    expect(manifestContent).toContain('"version": "4.1.11"');
  });
});
