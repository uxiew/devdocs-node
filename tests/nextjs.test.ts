import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { nextjsDefinition } from '../src/scrapers/nextjs.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-nextjs-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Next.js docs fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createNextjsPage(title: string, body: string): string {
  return [
    '<html><body><nav><a href="/docs/app/building-your-application/routing/defining-routes">Routes</a></nav>',
    '<main><article class="prose">',
    `<h1>${title}</h1>`,
    body,
    '</article></main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('nextjsDefinition', () => {
  it('should crawl Next.js docs, clean prose and classify app/pages router entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/next/latest', JSON.stringify({ version: '14.2.4' })],
      [
        'https://nextjs.org/docs/reference',
        createNextjsPage(
          'Reference',
          [
            '<div class="sticky">toc</div>',
            '<a href="/docs/app/building-your-application/routing/defining-routes">Routes</a>',
            '<a href="/docs/pages/api-reference/functions/get-static-props">getStaticProps</a>'
          ].join('')
        )
      ],
      [
        'https://nextjs.org/docs/app/building-your-application/routing/defining-routes',
        createNextjsPage(
          'Defining Routes',
          [
            '<a class="zola-anchor">#</a>',
            '<div>NEWS: something</div>',
            '<pre><code>export default function Page() {}</code></pre>',
            '<a href="/docs/reference">Reference</a>'
          ].join('')
        )
      ],
      [
        'https://nextjs.org/docs/pages/api-reference/functions/get-static-props',
        createNextjsPage(
          'getStaticProps',
          '<div class="code-block_header">ts</div><pre><code>export async function getStaticProps() {}</code></pre>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Next.js fixture 页面。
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
      doc: nextjsDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const referencePage = await readFile(path.join(outputDir, 'nextjs', 'pages', 'reference.html'), 'utf8');
    const appPage = await readFile(
      path.join(outputDir, 'nextjs', 'pages', 'app', 'building-your-application', 'routing', 'defining-routes.html'),
      'utf8'
    );
    const pagesPage = await readFile(
      path.join(outputDir, 'nextjs', 'pages', 'pages', 'api-reference', 'functions', 'get-static-props.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'nextjs', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'nextjs', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://nextjs.org/docs/app/building-your-application/routing/defining-routes');
    expect(referencePage).not.toContain('sticky');
    expect(appPage).not.toContain('NEWS:');
    expect(appPage).not.toContain('zola-anchor');
    expect(appPage).toContain('data-language="typescript"');
    expect(appPage).toContain('href="../../../reference.html"');
    expect(pagesPage).not.toContain('code-block_header');
    expect(indexContent).toContain('"name": "Routing: Defining Routes"');
    expect(indexContent).toContain('"type": "Using App Router: Building your application"');
    expect(indexContent).toContain('"type": "Using Pages Router: api-reference"');
    expect(manifestContent).toContain('"version": "14.2.4"');
  });
});
