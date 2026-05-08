import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { bunDefinition } from '../src/scrapers/bun.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-bun-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Bun docs fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createBunPage(title: string, body: string): string {
  return [
    '<html><body><main id="content-area">',
    `<header id="header"><h1>${title}</h1></header>`,
    `<div id="content">${body}</div>`,
    '</main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('bunDefinition', () => {
  it('should crawl Bun docs, clean code blocks and collect CLI/runtime entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://api.github.com/repos/oven-sh/bun/releases/latest', JSON.stringify({ tag_name: 'bun-v1.3.12' })],
      [
        'https://bun.com/docs/installation',
        createBunPage(
          'Installation',
          [
            '<a href="/docs/runtime/bun-apis.md">Runtime</a>',
            '<a href="/docs/pm/cli/install">CLI install</a>',
            '<a href="/docs/project/licensing">Licensing</a>',
            '<div class="code-block"><div data-component-part="code-block-header">ts</div><code>Bun.version</code></div>'
          ].join('')
        )
      ],
      [
        'https://bun.com/docs/runtime/bun-apis',
        createBunPage(
          'Bun APIs',
          '<h2 id="sleep">sleep</h2><span class="font-mono">Bun.sleep()</span><a href="/docs/installation">Install</a>'
        )
      ],
      [
        'https://bun.com/docs/pm/cli/install',
        createBunPage(
          'bun install',
          '<h2 id="production">--production</h2><button aria-label="Navigate to header">#</button><img src="x.png">'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Bun fixture 页面。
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
      doc: bunDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const installPage = await readFile(path.join(outputDir, 'bun', 'pages', 'installation.html'), 'utf8');
    const runtimePage = await readFile(path.join(outputDir, 'bun', 'pages', 'runtime', 'bun-apis.html'), 'utf8');
    const cliPage = await readFile(path.join(outputDir, 'bun', 'pages', 'pm', 'cli', 'install.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'bun', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'bun', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://bun.com/docs/project/licensing');
    expect(installPage).toContain('data-language="typescript"');
    expect(installPage).not.toContain('code-block-header');
    expect(runtimePage).toContain('<code>Bun.sleep()</code>');
    expect(runtimePage).toContain('href="../installation.html"');
    expect(cliPage).not.toContain('Navigate to header');
    expect(cliPage).not.toContain('<img');
    expect(indexContent).toContain('"name": "Bun APIs: sleep"');
    expect(indexContent).toContain('"name": "bun install --production"');
    expect(manifestContent).toContain('"version": "1.3.12"');
  });
});
