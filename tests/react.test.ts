import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { reactDefinition } from '../src/scrapers/react.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-react-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('reactDefinition', () => {
  it('should crawl react pages, apply path replacements and build additional entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://reactjs.org/docs/hello-world.html',
        [
          '<html>',
          '  <head><meta name="description" content="Hello world"></head>',
          '  <body>',
          '    <nav>',
          '      <h3>Main Concepts</h3>',
          '      <ul><li><a href="hello-world.html">Hello World</a></li></ul>',
          '      <h3>API Reference</h3>',
          '      <ul>',
          '        <li><a href="hooks-reference.html">Hooks</a></li>',
          '        <li><a href="top-level-api.html">Top-level API</a></li>',
          '        <li><a href="codebase-overview.html">Codebase Overview</a></li>',
          '        <li><a href="more-about-refs.html">Refs alias</a></li>',
          '      </ul>',
          '    </nav>',
          '    <article>',
          '      <header><span>Legacy Header</span></header>',
          '      <h1>Hello World</h1>',
          '      <div class="css-hero stable-shell"><p class="css-copy lead">Wrapped intro</p></div>',
          '      <div class="gatsby-highlight">',
          '        <pre class="gatsby-code-js"><code><span class="highlight-code-line">const root = 1;</span><span class="highlight-code-line">console.log(root);</span></code></pre>',
          '      </div>',
          '      <p>Intro content.</p>',
          '      <div class="feedback">Is this page useful?</div>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://reactjs.org/docs/hooks-reference.html',
        [
          '<html>',
          '  <head><meta name="description" content="Hooks"></head>',
          '  <body>',
          '    <nav>',
          '      <h3>API Reference</h3>',
          '      <ul><li><a href="hooks-reference.html">Hooks</a></li></ul>',
          '    </nav>',
          '    <article>',
          '      <h1>Hooks Reference</h1>',
          '      <h4><code>useState</code></h4>',
          '      <h6><code>useEffect</code></h6>',
          '      <div>Feedback</div>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://reactjs.org/docs/refs-and-the-dom.html',
        [
          '<html>',
          '  <head><meta name="description" content="Refs"></head>',
          '  <body>',
          '    <article>',
          '      <h1>Refs and the DOM</h1>',
          '      <p>Refs docs.</p>',
          '    </article>',
          '    <nav><h3>Advanced Guides</h3><ul><li><a href="/docs/refs-and-the-dom.html">Refs and the DOM</a></li></ul></nav>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://reactjs.org/docs/top-level-api.html',
        [
          '<html>',
          '  <head><meta name="description" content="Top level"></head>',
          '  <body>',
          '    <nav>',
          '      <h3>API Reference</h3>',
          '      <ul><li><a href="top-level-api.html">Top-level API</a></li></ul>',
          '    </nav>',
          '    <article>',
          '      <h1>Top-Level API</h1>',
          '      <h3 id="create-element"><code>createElement</code></h3>',
          '      <div>Feedback</div>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 React fixture 页面。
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
       * @description 当前 React 定义不依赖 JSON 请求。
       * @returns 抛出未实现错误。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const report = await runDoc({
      doc: reactDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPagePath = path.join(outputDir, 'react', 'pages', 'index.html');
    const hooksPagePath = path.join(outputDir, 'react', 'pages', 'hooks-reference.html');
    const apiPagePath = path.join(outputDir, 'react', 'pages', 'react-api.html');
    const indexPath = path.join(outputDir, 'react', 'index.json');
    const manifestPath = path.join(outputDir, 'react', 'manifest.json');

    expect(report.pageCount).toBe(4);
    expect(report.visitedCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://reactjs.org/docs/codebase-overview.html');
    expect(fetchedUrls).not.toContain('https://reactjs.org/docs/more-about-refs.html');
    expect(fetchedUrls).toContain('https://reactjs.org/docs/refs-and-the-dom.html');

    const rootPage = await readFile(rootPagePath, 'utf8');
    const indexContent = await readFile(indexPath, 'utf8');
    const manifestContent = await readFile(manifestPath, 'utf8');

    expect(rootPage).toContain('React Documentation');
    expect(rootPage).toContain('data-language="js"');
    expect(rootPage).toContain('const root = 1;');
    expect(rootPage).toContain('console.log(root);');
    expect(rootPage).toContain('Wrapped intro');
    expect(rootPage).not.toContain('<header>');
    expect(rootPage).not.toContain('css-hero');
    expect(rootPage).not.toContain('stable-shell');
    expect(rootPage).toContain('class="lead"');
    expect(rootPage).not.toContain('Is this page useful?');
    expect(await readFile(hooksPagePath, 'utf8')).toContain('Hooks Reference');
    expect(await readFile(apiPagePath, 'utf8')).toContain('Top-Level API');
    expect(await readFile(path.join(outputDir, 'react', 'pages', 'refs-and-the-dom.html'), 'utf8')).toContain('Refs and the DOM');
    expect(indexContent).toContain('"path": "react-api"');
    expect(indexContent).toContain('"type": "API Reference"');
    expect(indexContent).toContain('"path": "hooks-reference#use-state"');
    expect(indexContent).toContain('"type": "Hooks"');
    expect(indexContent).toContain('"path": "react-api#create-element"');
    expect(indexContent).toContain('"type": "Reference: React"');
    expect(manifestContent).toContain('"version": "18.2.0"');
  });
});
