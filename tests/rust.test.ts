import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { rustDefinition } from '../src/scrapers/rust.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-rust-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造 mdBook 风格 Rust 页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createRustBookPage(title: string, body: string): string {
  return [
    '<html><body><main>',
    `<h1><a class="header" href="#">${title}</a></h1>`,
    body,
    '</main></body></html>'
  ].join('');
}

/**
 * @description 构造 rustdoc 标准库页面。
 * @param heading rustdoc heading HTML。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createRustdocPage(heading: string, body: string): string {
  return [
    '<html><body><nav class="sidebar"><a href="all.html">All Items</a></nav><main>',
    '<section id="main-content">',
    '<div class="main-heading">',
    `<h1>${heading}<button id="copy-path">Copy item path</button></h1>`,
    '<rustdoc-toolbar></rustdoc-toolbar>',
    '</div>',
    body,
    '</section>',
    '</main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

describe('rustDefinition', () => {
  it('should crawl Rust mdBook and rustdoc pages while collecting method entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://www.rust-lang.org/', '<html><body><a>Version 1.95.0</a></body></html>'],
      [
        'https://doc.rust-lang.org/book/index.html',
        createRustBookPage(
          'The Rust Programming Language',
          [
            '<a href="ch01-01-installation.html">Install</a>',
            '<a href="print.html">Print</a>',
            '<a href="second-edition/ch01.html">Old book</a>',
            '<a href="https://doc.rust-lang.org/nightly/std/index.html">Nightly std</a>'
          ].join('')
        )
      ],
      [
        'https://doc.rust-lang.org/book/ch01-01-installation.html',
        createRustBookPage('Installation', '<p>Install Rust.</p>')
      ],
      [
        'https://doc.rust-lang.org/reference/introduction.html',
        createRustBookPage(
          'Introduction',
          '<div class="grammar-container"><span class="grammar-literal">IDENT</span></div>'
        )
      ],
      [
        'https://doc.rust-lang.org/std/index.html',
        createRustdocPage(
          'Crate <span>std</span>',
          [
            '<details open><summary>Expand description</summary><div class="docblock">',
            '<h2 id="the-rust-standard-library"><a class="doc-anchor" href="#">§</a>The Rust Standard Library</h2>',
            '<a href="vec/struct.Vec.html">Vec</a>',
            '<a href="../src/std/lib.rs.html">Source</a>',
            '<a href="../static.files/main.js">Static</a>',
            '</div></details>'
          ].join('')
        )
      ],
      [
        'https://doc.rust-lang.org/std/all.html',
        createRustdocPage('List of all items', '<p>All std items.</p>')
      ],
      [
        'https://doc.rust-lang.org/std/vec/struct.Vec.html',
        createRustdocPage(
          'Struct <span class="struct">Vec</span>',
          [
            '<pre class="rust item-decl"><code>pub struct Vec&lt;T&gt;</code></pre>',
            '<section id="method.new" class="method"><h4 class="code-header"><a class="fn">new</a></h4></section>',
            '<section id="method.push" class="method"><h4 class="code-header"><a class="fn">push</a></h4></section>'
          ].join('')
        )
      ],
      [
        'https://doc.rust-lang.org/std/vec/all.html',
        createRustdocPage('List of all items', '<p>All vec items.</p>')
      ],
      [
        'https://doc.rust-lang.org/error_codes/error-index.html',
        createRustBookPage(
          'Rust error codes index',
          '<a href="./E0001.html">E0001</a><a href="print.html">Print</a>'
        )
      ],
      [
        'https://doc.rust-lang.org/error_codes/E0001.html',
        createRustBookPage('E0001', '<p>Compiler error.</p>')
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
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: rustDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const bookPage = await readFile(path.join(outputDir, 'rust', 'pages', 'book', 'index.html'), 'utf8');
    const stdPage = await readFile(path.join(outputDir, 'rust', 'pages', 'std', 'index.html'), 'utf8');
    const vecPage = await readFile(path.join(outputDir, 'rust', 'pages', 'std', 'vec', 'struct.Vec.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'rust', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'rust', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(9);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://doc.rust-lang.org/book/print.html');
    expect(fetchedUrls).not.toContain('https://doc.rust-lang.org/book/second-edition/ch01.html');
    expect(fetchedUrls).not.toContain('https://doc.rust-lang.org/src/std/lib.rs.html');
    expect(fetchedUrls).not.toContain('https://doc.rust-lang.org/static.files/main.js');
    expect(bookPage).toContain('<h1>Rust Documentation</h1>');
    expect(stdPage).toContain('The Rust Standard Library');
    expect(stdPage).toContain('href="vec/struct.Vec.html"');
    expect(stdPage).not.toContain('Copy item path');
    expect(stdPage).not.toContain('doc-anchor');
    expect(vecPage).toContain('data-language="rust"');
    expect(indexContent).toContain('"name": "Rust Documentation"');
    expect(indexContent).toContain('"name": "01.01. Installation"');
    expect(indexContent).toContain('"name": "std::vec::Vec"');
    expect(indexContent).toContain('"name": "std::vec::Vec::new"');
    expect(indexContent).toContain('"name": "Compiler Errors"');
    expect(indexContent).toContain('"name": "E0001"');
    expect(manifestContent).toContain('"version": "1.95.0"');
  });
});
