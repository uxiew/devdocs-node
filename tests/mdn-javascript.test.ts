import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { mdnJavascriptDefinition } from '../src/scrapers/mdn-javascript.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-mdn-js-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('mdnJavascriptDefinition', () => {
  it('should canonicalize legacy urls, skip blocked pages and rewrite local links', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/',
        [
          '<html>',
          '  <head><meta name="description" content="MDN JS Reference"></head>',
          '  <body>',
          '    <main>',
          '      <h1>JavaScript reference</h1>',
          '      <a href="https://developer.mozilla.org/en-US/docs/JavaScript/Reference/Global_Objects/Array/of">Array.of</a>',
          '      <a href="template_strings">Template strings</a>',
          '      <a href="Methods_Index">Methods Index</a>',
          '      <p class="article-footer__last-modified"><time datetime="2026-04-01T00:00:00.000Z">Apr 1, 2026</time></p>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/of',
        [
          '<html>',
          '  <head><meta name="description" content="Array.of docs"></head>',
          '  <body>',
          '    <main>',
          '      <h1>Array.of()</h1>',
          '      <div class="notecard warning"><strong>Warning</strong><p>Experimental.</p></div>',
          '      <p>Creates an array.</p>',
          '      <table><tr><th>Name</th><th>Type</th></tr><tr><td>items</td><td>Array</td></tr></table>',
          '      <ul><li>First</li><li>Second</li></ul>',
          '      <iframe src="https://example.com/interactive"></iframe>',
          '      <a href="/en-US/docs/Web/JavaScript/Reference/Template_literals#syntax">Template literals</a>',
          '      <a href="/en-US/docs/Glossary/Global_object">Global object glossary</a>',
          '      <a href="/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/of/contributors.txt">Contributors</a>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Template_literals',
        [
          '<html>',
          '  <head><meta name="description" content="Template literals"></head>',
          '  <body>',
          '    <main>',
          '      <h1>Template literals</h1>',
          '      <section class="Quick_links" id="Quick_Links"><a href="#">Quick</a></section>',
          '      <div class="prevnext"><a href="#">Prev</a></div>',
          '      <p>String interpolation.</p>',
          '    </main>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 MDN fixture 页面。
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
       * @description 返回 mdn/content 仓库 commit fixture。
       * @returns 固定 commit 数据。
       */
      async fetchJson<T>(): Promise<T> {
        return [
          {
            commit: {
              author: {
                date: '2026-04-01T00:00:00.000Z'
              }
            }
          }
        ] as T;
      }
    };

    const report = await runDoc({
      doc: mdnJavascriptDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPagePath = path.join(outputDir, 'mdn-javascript', 'pages', 'index.html');
    const arrayOfPagePath = path.join(
      outputDir,
      'mdn-javascript',
      'pages',
      'Global_Objects',
      'Array',
      'of.html'
    );
    const templateLiteralsPagePath = path.join(
      outputDir,
      'mdn-javascript',
      'pages',
      'Template_literals.html'
    );
    const indexPath = path.join(outputDir, 'mdn-javascript', 'index.json');
    const manifestPath = path.join(outputDir, 'mdn-javascript', 'manifest.json');

    expect(report.pageCount).toBe(3);
    expect(report.visitedCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain(
      'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Methods_Index'
    );

    const rootPage = await readFile(rootPagePath, 'utf8');
    const arrayOfPage = await readFile(arrayOfPagePath, 'utf8');
    const templateLiteralsPage = await readFile(templateLiteralsPagePath, 'utf8');
    const indexContent = await readFile(indexPath, 'utf8');
    const manifestContent = await readFile(manifestPath, 'utf8');

    expect(rootPage).toContain('href="Global_Objects/Array/of.html"');
    expect(rootPage).toContain('href="Template_literals.html"');
    expect(arrayOfPage).toContain('Array.of()');
    expect(arrayOfPage).toContain('href="../../Template_literals.html#syntax"');
    expect(arrayOfPage).toContain('View example');
    expect(arrayOfPage).toContain('data-callout="warning"');
    expect(arrayOfPage).toContain('data-block-type="table"');
    expect(arrayOfPage).toContain('data-list-kind="unordered"');
    expect(templateLiteralsPage).not.toContain('Quick_links');
    expect(templateLiteralsPage).not.toContain('prevnext');
    expect(indexContent).toContain('"name": "Array.of"');
    expect(indexContent).toContain('"type": "Array"');
    expect(indexContent).toContain('"path": "Template_literals"');
    expect(manifestContent).toContain('"version": "2026-04-01T00:00:00.000Z"');
  });
});
