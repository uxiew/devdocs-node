import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { cDefinition } from '../src/scrapers/c.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-c-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 cppreference fixture 页面。
 * @param heading firstHeading 文本。
 * @param type navbar 类型。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createCPage(heading: string, type: string, body: string): string {
  return [
    '<html><body><div id="content">',
    `<h1 id="firstHeading">${heading}</h1>`,
    `<div class="t-navbar"><div></div><div></div><div></div><div><span>${type}</span></div></div>`,
    '<div id="bodyContent"><div class="mw-content-ltr">',
    body,
    '</div></div></div></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('cDefinition', () => {
  it('should crawl cppreference C pages and build keyword/function aliases', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://en.cppreference.com/w/c/',
        createCPage(
          'C Programming Language',
          'C language',
          [
            '<a href="/w/c/language/if">if</a>',
            '<a href="/w/c/string/byte/memcpy">memcpy</a>',
            '<a href="/w/c/edit/example">edit</a>'
          ].join('')
        )
      ],
      [
        'https://en.cppreference.com/w/c/language/if',
        createCPage(
          'Conditional inclusion',
          'C language',
          '<h2><span id="Syntax">Syntax</span></h2><pre class="source-c">#if FOO\\n#endif</pre>'
        )
      ],
      [
        'https://en.cppreference.com/w/c/string/byte/memcpy',
        createCPage(
          'memcpy, memcpy_s',
          'String library',
          '<p><tt>void *memcpy(...)</tt></p><pre>memcpy(dest, src, n);</pre>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 cppreference C fixture 页面。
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
       * @description C fixture 不需要 JSON。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: cDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'c', 'pages', 'index.html'), 'utf8');
    const ifPage = await readFile(path.join(outputDir, 'c', 'pages', 'language', 'if.html'), 'utf8');
    const memcpyPage = await readFile(path.join(outputDir, 'c', 'pages', 'string', 'byte', 'memcpy.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'c', 'index.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://en.cppreference.com/w/c/edit/example');
    expect(rootPage).toContain('<h1>C Programming Language</h1>');
    expect(ifPage).toContain('<h2 id="Syntax">Syntax</h2>');
    expect(ifPage).toContain('data-language="c"');
    expect(memcpyPage).toContain('<code>void *memcpy(...)</code>');
    expect(indexContent).toContain('"name": "Conditional inclusion"');
    expect(indexContent).toContain('"name": "#if directive"');
    expect(indexContent).toContain('"name": "memcpy_s"');
    expect(indexContent).toContain('"type": "String"');
  });
});
