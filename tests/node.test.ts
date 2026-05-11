import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { nodeDefinition } from '../src/scrapers/node.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-node-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造 Node.js API 页面导航。
 * @returns 导航 HTML。
 */
function createNodeNav(): string {
  return [
    '<div id="column2">',
    '  <a href="index.html">Index</a>',
    '  <a href="documentation.html">Documentation</a>',
    '  <a href="synopsis.html">Synopsis</a>',
    '  <a href="all.html">All</a>',
    '  <a href="fs.html">File system</a>',
    '  <a href="http.html">HTTP</a>',
    '  <a href="webcrypto.html">Web Crypto API</a>',
    '  <a href="webstreams.html">Web Streams API</a>',
    '  <a href="/download/">Download</a>',
    '</div>'
  ].join('');
}

/**
 * @description 构造 Node.js API 页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createNodePage(title: string, body: string): string {
  return [
    '<html><body>',
    createNodeNav(),
    '<div id="apicontent">',
    '  <h1>Node.js v26.1.0 documentation</h1>',
    `  <h2>${title}<span><a class="mark" id="${title.toLowerCase().replace(/\s+/gu, '-')}">#</a></span></h2>`,
    body,
    '</div>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

describe('nodeDefinition', () => {
  it('should crawl Node.js API pages, skip aggregate pages and collect member entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://nodejs.org/api/',
        [
          '<html><body>',
          createNodeNav(),
          '<div id="apicontent"><h1>Node.js v26.1.0 documentation</h1></div>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://nodejs.org/api/fs.html',
        createNodePage(
          'File system',
          [
            '<div class="api_metadata"><a href="https://github.com/nodejs/node">Source</a></div>',
            '<div class="api_stability"><p><a href="documentation.html#stability-index">Stability: 2</a> - Stable</p></div>',
            '<p>Uses <a href="WebAssembly.html#class-webassemblymemory">WebAssembly.Memory</a>.</p>',
            '<pre><input class="js-flavor-toggle" type="checkbox">',
            '<code class="language-mjs mjs"><span>import fs from "node:fs";</span></code>',
            '<code class="language-cjs cjs"><span>const fs = require("node:fs");</span></code></pre>',
            '<h3>Class: <code>fs.Dir</code><span><a class="mark" id="class-fsdir">#</a></span></h3>',
            '<h4><code>dir.close()</code><span><a class="mark" id="dirclose">#</a></span></h4>'
          ].join('')
        )
      ],
      [
        'https://nodejs.org/api/http.html',
        createNodePage(
          'HTTP',
          [
            '<h3>Class: <code>http.Agent</code><span><a class="mark" id="class-httpagent">#</a></span></h3>',
            '<h4>Event: <code>\'close\'</code><span><a class="mark" id="event-close">#</a></span></h4>',
            '<h4>Static method: <code>http.request(url[, options][, callback])</code><span><a class="mark" id="httprequest">#</a></span></h4>',
            '<h4><code>request.end([data[, encoding]][, callback])</code><span><a class="mark" id="requestend">#</a></span></h4>',
            '<pre><code class="language-js">http.request()</code></pre>'
          ].join('')
        )
      ],
      [
        'https://nodejs.org/api/webcrypto.html',
        createNodePage(
          'Web Crypto API',
          [
            '<h3>Class: <code>Crypto</code><span><a class="mark" id="class-crypto">#</a></span></h3>',
            '<h4><code>crypto.subtle</code><span><a class="mark" id="cryptosubtle">#</a></span></h4>'
          ].join('')
        )
      ],
      [
        'https://nodejs.org/api/webstreams.html',
        createNodePage(
          'Web Streams API',
          '<h3>Class: <code>ReadableStream</code><span><a class="mark" id="class-readablestream">#</a></span></h3>'
        )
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
        return [{ version: 'v26.1.0' }] as T;
      }
    };

    const report = await runDoc({
      doc: nodeDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'node', 'pages', 'index.html'), 'utf8');
    const fsPage = await readFile(path.join(outputDir, 'node', 'pages', 'fs.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'node', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'node', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://nodejs.org/api/documentation.html');
    expect(fetchedUrls).not.toContain('https://nodejs.org/api/synopsis.html');
    expect(fetchedUrls).not.toContain('https://nodejs.org/api/all.html');
    expect(fetchedUrls).not.toContain('https://nodejs.org/api/WebAssembly.html');
    expect(rootPage).toContain('<h1>Node.js</h1>');
    expect(fsPage).toContain('<h1 id="file-system">File system</h1>');
    expect(fsPage).toContain('<summary>JavaScript modules</summary>');
    expect(fsPage).toContain('<summary>CommonJS</summary>');
    expect(fsPage).toContain('data-language="js"');
    expect(fsPage).not.toContain('api_metadata');
    expect(fsPage).toContain('Stability: 2 - Stable');
    expect(fsPage).not.toContain('documentation.html');
    expect(fsPage).not.toContain('WebAssembly.html');
    expect(indexContent).toContain('"name": "Node.js"');
    expect(indexContent).toContain('"name": "File system"');
    expect(indexContent).toContain('"name": "Class http.Agent"');
    expect(indexContent).toContain('"name": "Event \'close\'"');
    expect(indexContent).toContain('"name": "http.request()"');
    expect(indexContent).toContain('"name": "request.end()"');
    expect(indexContent).toContain('"name": "Web Crypto API"');
    expect(indexContent).toContain('"name": "Class Crypto"');
    expect(indexContent).toContain('"name": "crypto.subtle"');
    expect(indexContent).toContain('"name": "Web Streams API"');
    expect(indexContent).toContain('"name": "Class ReadableStream"');
    expect(manifestContent).toContain('"version": "26.1.0"');
  });
});
