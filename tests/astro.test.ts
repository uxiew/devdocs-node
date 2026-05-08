import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { astroDefinition } from '../src/scrapers/astro.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-astro-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Astro/Starlight fixture 页面。
 * @param title 页面标题。
 * @param active 当前导航文本。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createAstroPage(title: string, active: string, body: string): string {
  return [
    '<html><body>',
    `<nav><a aria-current="page">${active}</a></nav>`,
    '<main>',
    `<h1>${title}<a class="anchor-link" href="#">#</a></h1>`,
    body,
    '<footer>Footer</footer><section>After footer</section>',
    '</main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('astroDefinition', () => {
  it('should crawl Astro docs, skip tutorial pages and collect section entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/astro/latest', JSON.stringify({ version: '5.16.5' })],
      [
        'https://docs.astro.build/en/install-and-setup/',
        createAstroPage(
          'Install and setup',
          'Install and setup',
          [
            '<a href="/en/basics/project-structure/">Project structure</a>',
            '<a href="/en/reference/configuration-reference/">Configuration</a>',
            '<a href="/en/tutorial/0-introduction/">Tutorial</a>',
            '<h2 id="install">Install<a class="anchor-link" href="#install">#</a></h2>',
            '<figure><figcaption>astro.config.mjs</figcaption><pre class="language-js"><span class="ec-line">export default {}</span></pre></figure>'
          ].join('')
        )
      ],
      [
        'https://docs.astro.build/en/basics/project-structure/',
        createAstroPage(
          'Project structure',
          'Project structure',
          '<p>Folders.</p><a href="/en/install-and-setup/#install">Install</a>'
        )
      ],
      [
        'https://docs.astro.build/en/reference/configuration-reference/',
        createAstroPage(
          'Configuration Reference',
          'Reference',
          '<h2 id="site">site</h2><div class="copy-button-wrapper">copy</div>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 Astro fixture 页面。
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
      doc: astroDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const installPage = await readFile(path.join(outputDir, 'astro', 'pages', 'install-and-setup.html'), 'utf8');
    const projectPage = await readFile(path.join(outputDir, 'astro', 'pages', 'basics', 'project-structure.html'), 'utf8');
    const configPage = await readFile(
      path.join(outputDir, 'astro', 'pages', 'reference', 'configuration-reference.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'astro', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'astro', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.astro.build/en/tutorial/0-introduction/');
    expect(installPage).toContain('data-language="js"');
    expect(installPage).toContain('astro.config.mjs');
    expect(installPage).not.toContain('anchor-link');
    expect(installPage).not.toContain('After footer');
    expect(projectPage).toContain('href="../install-and-setup.html#install"');
    expect(configPage).not.toContain('copy-button-wrapper');
    expect(indexContent).toContain('"name": "Install and setup: Install"');
    expect(indexContent).toContain('"type": "Reference"');
    expect(manifestContent).toContain('"version": "5.16.5"');
  });
});
