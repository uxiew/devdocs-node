import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { fastApiDefinition } from '../src/scrapers/fastapi.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-fastapi-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 MkDocs Material 风格页面。
 * @param title 页面标题。
 * @param body 主内容 HTML。
 * @returns 完整 HTML。
 */
function createFastApiPage(title: string, body: string): string {
  return [
    '<html>',
    `<head><meta name="description" content="${title} docs"></head>`,
    '<body><main><article class="md-content"><div class="md-content__inner">',
    `<h1>${title}<a class="headerlink" href="#"></a></h1>`,
    body,
    '</div></article></main></body>',
    '</html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('fastApiDefinition', () => {
  it('should crawl MkDocs pages, linearize tabs and collect h2 entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://fastapi.tiangolo.com/',
        createFastApiPage(
          'FastAPI',
          [
            '<h2 id="sponsors">Sponsors<a class="headerlink" href="#sponsors"></a></h2>',
            '<p>Should be removed.</p>',
            '<a href="/features/">Features</a>',
            '<a href="/tutorial/path-params/">Path Parameters</a>',
            '<a href="/advanced/security/oauth2-scopes/">OAuth2 scopes</a>',
            '<a href="/about/">About</a>'
          ].join('')
        )
      ],
      [
        'https://fastapi.tiangolo.com/features/',
        createFastApiPage(
          'Features',
          '<h2 id="automatic-docs">Automatic docs<a class="headerlink" href="#automatic-docs"></a></h2>'
        )
      ],
      [
        'https://fastapi.tiangolo.com/tutorial/path-params/',
        createFastApiPage(
          'Path Parameters',
          [
            '<div class="tabbed-set">',
            '  <input type="radio">',
            '  <div class="tabbed-labels"><label>Python 3.10+</label></div>',
            '  <div class="tabbed-content">',
            '    <div class="tabbed-block"><pre><code>from fastapi import FastAPI\\napp = FastAPI()</code></pre></div>',
            '  </div>',
            '</div>',
            '<h2 id="path-parameters">Path parameters<a class="headerlink" href="#path-parameters"></a></h2>',
            '<a href="/features/#automatic-docs">Feature docs</a>'
          ].join('')
        )
      ],
      [
        'https://fastapi.tiangolo.com/advanced/security/oauth2-scopes/',
        createFastApiPage(
          'OAuth2 scopes',
          '<h2 id="use-scopes">Use scopes<a class="headerlink" href="#use-scopes"></a></h2>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 FastAPI fixture 页面。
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
       * @description 返回 FastAPI release fixture。
       * @returns 固定 release 数据。
       */
      async fetchJson<T>(): Promise<T> {
        return { tag_name: '0.115.6' } as T;
      }
    };

    const report = await runDoc({
      doc: fastApiDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'fastapi', 'pages', 'index.html'), 'utf8');
    const tutorialPage = await readFile(
      path.join(outputDir, 'fastapi', 'pages', 'tutorial', 'path-params.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'fastapi', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'fastapi', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.visitedCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://fastapi.tiangolo.com/about/');
    expect(rootPage).not.toContain('Sponsors');
    expect(rootPage).not.toContain('Should be removed');
    expect(tutorialPage).toContain('Python 3.10+');
    expect(tutorialPage).toContain('data-language="python"');
    expect(tutorialPage).toContain('href="../features.html#automatic-docs"');
    expect(tutorialPage).not.toContain('tabbed-labels');
    expect(tutorialPage).not.toContain('headerlink');
    expect(indexContent).toContain('"name": "Path parameters"');
    expect(indexContent).toContain('"path": "tutorial/path-params#path-parameters"');
    expect(indexContent).toContain('"type": "Tutorial: Path Parameters"');
    expect(indexContent).toContain('"type": "Advanced: Security: OAuth2 scopes"');
    expect(manifestContent).toContain('"version": "0.115.6"');
  });
});
