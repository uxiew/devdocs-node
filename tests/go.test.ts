import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { goDefinition } from '../src/scrapers/go.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-go-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建最小 godoc 页面。
 * @param body 主内容 HTML。
 * @returns 完整 HTML。
 */
function createGoPage(body: string): string {
  return [
    '<html>',
    '  <body>',
    '    <div id="page">',
    '      <div id="nav">Navigation</div>',
    '      <div class="container">',
    body,
    '      </div>',
    '      <div id="footer">Footer</div>',
    '    </div>',
    '  </body>',
    '</html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('goDefinition', () => {
  it('should crawl local godoc packages, clean examples and collect manual nav entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://go.dev/dl/',
        '<html><body><a class="download" href="/dl/go1.26.0.darwin-amd64.pkg">Download</a></body></html>'
      ],
      [
        'http://localhost:6060/pkg/',
        createGoPage(
          [
            '<h1>Packages</h1>',
            '<p><a href="/pkg/fmt/">fmt</a></p>',
            '<p><a href="/pkg//net/http/">net/http</a></p>',
            '<p><a href="/pkg/runtime/msan/">msan</a></p>'
          ].join('')
        )
      ],
      [
        'http://localhost:6060/pkg/fmt/',
        createGoPage(
          [
            '<h1>Package fmt</h1>',
            '<code>import "fmt"</code>',
            '<dl id="manual-nav">',
            '  <dd><a href="#Println">func Println(a ...any) (n int, err error)</a></dd>',
            '  <dd><a href="#Stringer">type Stringer interface</a></dd>',
            '  <dd><a href="#Stringer.String">func (s Stringer) String() string</a></dd>',
            '  <dd><a href="#pkg-constants">Constants</a></dd>',
            '  <dd><a href="#pkg-variables">Variables</a></dd>',
            '</dl>',
            '<h2 id="Println"><a href="/src/fmt/print.go">func Println</a> &#x25BE;</h2>',
            '<div class="toggle" id="Stringer"><h3>type Stringer interface</h3></div>',
            '<div class="play"><textarea class="code">package main\\n\\nfunc main() {\\n  fmt.Println("hi")\\n}</textarea></div>',
            '<p><a href="/pkg/net/http/#Client">net/http Client</a></p>',
            '<span style="color: red" id="wrapped"><code>wrapped</code></span>',
            '<div class="pkgGopher">gopher</div>'
          ].join('')
        )
      ],
      [
        'http://localhost:6060/pkg/net/http/',
        createGoPage(
          [
            '<h1>Package http</h1>',
            '<code>import "net/http"</code>',
            '<dl id="manual-nav">',
            '  <dd><a href="#Client">type Client struct</a></dd>',
            '  <dd><a href="#Client.Get">func (c *Client) Get(url string) (*Response, error)</a></dd>',
            '</dl>',
            '<h2 id="Client">type Client struct</h2>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 Go fixture 页面。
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
       * @description Go fixture 不需要 JSON 请求。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: goDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'go', 'pages', 'index.html'), 'utf8');
    const fmtPage = await readFile(path.join(outputDir, 'go', 'pages', 'fmt.html'), 'utf8');
    const httpPage = await readFile(path.join(outputDir, 'go', 'pages', 'net', 'http.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'go', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'go', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.visitedCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('http://localhost:6060/pkg/runtime/msan/');
    expect(rootPage).toContain('Go Programming Language');
    expect(rootPage).not.toContain('Navigation');
    expect(fmtPage).toContain('data-language="go"');
    expect(fmtPage).toContain('class="source"');
    expect(fmtPage).toContain('href="net/http.html#Client"');
    expect(fmtPage).not.toContain('pkgGopher');
    expect(fmtPage).not.toContain('textarea');
    expect(httpPage).toContain('net/http');
    expect(indexContent).toContain('"name": "fmt.Println()"');
    expect(indexContent).toContain('"name": "fmt.Stringer"');
    expect(indexContent).toContain('"name": "fmt.Stringer.String()"');
    expect(indexContent).toContain('"name": "fmt constants"');
    expect(indexContent).toContain('"name": "http.Client.Get()"');
    expect(indexContent).toContain('"type": "net/http"');
    expect(manifestContent).toContain('"version": "1.26.0"');
  });
});
