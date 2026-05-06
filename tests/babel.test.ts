import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { babelDefinition } from '../src/scrapers/babel.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-babel-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('babelDefinition', () => {
  it('should crawl internal pages, skip blocked links and keep code block metadata', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://babeljs.io/docs/',
        [
          '<html>',
          '  <head><meta name="description" content="Babel home"></head>',
          '  <body>',
          '    <article class="theme-doc-markdown">',
          '      <h1>Getting Started</h1>',
          '      <h2 id="install">Install</h2>',
          '      <a href="/docs/babel-parser">Parser</a>',
          '      <a href="/docs/configuration">Config</a>',
          '      <pre class="language-js">',
          '        <code>',
          '          <span class="token-line">const answer = 42;</span>',
          '          <span class="token-line">console.log(answer);</span>',
          '        </code>',
          '      </pre>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ],
      [
        'https://babeljs.io/docs/babel-parser/',
        [
          '<html>',
          '  <head><meta name="description" content="Parser docs"></head>',
          '  <body>',
          '    <article class="theme-doc-markdown">',
          '      <h1>@babel/parser</h1>',
          '      <h2 id="usage">Usage</h2>',
          '      <p>Parser details.</p>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('')
      ]
    ]);

    const fetcher: Fetcher = {
      /**
       * @description 根据 URL 返回 Babel fixture HTML。
       * @param url 页面地址。
       * @returns 对应 HTML。
       */
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 返回 GitHub release fixture。
       * @returns 固定 release 信息。
       */
      async fetchJson<T>(): Promise<T> {
        return {
          tag_name: 'v7.26.0'
        } as T;
      }
    };

    const report = await runDoc({
      doc: babelDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPagePath = path.join(outputDir, 'babel', 'pages', 'index.html');
    const parserPagePath = path.join(
      outputDir,
      'babel',
      'pages',
      'babel-parser.html'
    );
    const indexPath = path.join(outputDir, 'babel', 'index.json');
    const manifestPath = path.join(outputDir, 'babel', 'manifest.json');

    expect(report.pageCount).toBe(2);
    expect(report.visitedCount).toBe(2);
    expect(report.failureCount).toBe(0);

    const rootPage = await readFile(rootPagePath, 'utf8');
    const indexContent = await readFile(indexPath, 'utf8');
    const manifestContent = await readFile(manifestPath, 'utf8');

    expect(rootPage).toContain('data-language="js"');
    expect(rootPage).toContain('const answer = 42;');
    expect(rootPage).toContain('console.log(answer);');
    expect(await readFile(parserPagePath, 'utf8')).toContain('@babel/parser');
    expect(indexContent).toContain('"type": "Tooling"');
    expect(indexContent).toContain('"path": "index#install"');
    expect(manifestContent).toContain('"version": "7.26.0"');
    expect(indexContent).not.toContain('configuration');
  });
});
