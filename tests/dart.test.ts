import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { dartDefinition } from '../src/scrapers/dart.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-dart-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Dart API fixture 页面。
 * @param breadcrumbs 面包屑 HTML。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createDartPage(breadcrumbs: string, body: string): string {
  return [
    '<html><body>',
    `<ol class="breadcrumbs">${breadcrumbs}</ol>`,
    '<main class="main-content">',
    body,
    '</main>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('dartDefinition', () => {
  it('should crawl Dart API pages and normalize SDK HTML', async () => {
    const outputDir = await createTempDir();
    const baseUrl = 'https://api.dart.dev/stable/2.18.5/';
    const htmlByUrl = new Map<string, string>([
      ['https://api.dart.dev/', '<html><body><footer><span>Dart 2.18.5</span></footer></body></html>'],
      [
        `${baseUrl}index.html`,
        createDartPage(
          '<li><a>API</a></li>',
          [
            '<p>SDK home.</p>',
            '<a href="dart-core/dart-core-library.html">dart:core</a>',
            '<a href="dart-io/dart-io-library.html">dart:io</a>'
          ].join('')
        )
      ],
      [
        `${baseUrl}dart-core/dart-core-library.html`,
        createDartPage(
          '<li><a>API</a></li><li><a>dart:core library</a></li>',
          [
            '<div><h1>dart:core library</h1></div>',
            '<section id="classes"><h2>Classes</h2><a href="String-class.html">String</a></section>',
            '<pre><span>print("hi");</span></pre>',
            '<div id="external-links">external</div>'
          ].join('')
        )
      ],
      [
        `${baseUrl}dart-core/String-class.html`,
        createDartPage(
          '<li><a>API</a></li><li><a>dart:core library</a></li><li><a>String class</a></li>',
          '<h1>String class</h1><section id="constructors"><h2>Constructors</h2></section><span>text</span>'
        )
      ],
      [
        `${baseUrl}dart-io/dart-io-library.html`,
        createDartPage(
          '<li><a>API</a></li><li><a>dart:io library</a></li>',
          '<h1>dart:io library</h1>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Dart fixture 页面。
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
       * @description Dart fixture 不需要 JSON。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: dartDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'dart', 'pages', 'index.html'), 'utf8');
    const corePage = await readFile(path.join(outputDir, 'dart', 'pages', 'dart-core', 'dart-core-library.html'), 'utf8');
    const stringPage = await readFile(path.join(outputDir, 'dart', 'pages', 'dart-core', 'String-class.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'dart', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'dart', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain(`${baseUrl}dart-core/String-class.html`);
    expect(rootPage).toContain('<h1>Dart SDK</h1>');
    expect(corePage).toContain('data-language="dart"');
    expect(corePage).not.toContain('external-links');
    expect(stringPage).toContain('<h2 id="constructors">Constructors</h2>');
    expect(indexContent).toContain('"name": "dart:core library"');
    expect(indexContent).toContain('"name": "String class.String"');
    expect(indexContent).toContain('"type": "dart:core"');
    expect(manifestContent).toContain('"version": "2.18.5"');
  });
});
