import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { rxjsDefinition } from '../src/scrapers/rxjs.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-rxjs-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 包装 RxJS generated docs contents。
 * @param contents HTML 内容。
 * @returns JSON 字符串。
 */
function createRxjsDoc(contents: string): string {
  return JSON.stringify({ contents });
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('rxjsDefinition', () => {
  it('should discover RxJS generated JSON docs and convert contents to pages', async () => {
    const outputDir = await createTempDir();
    const navigation = JSON.stringify({
      __versionInfo: { raw: '7.8.1' },
      SideNav: [
        {
          title: 'Guide',
          children: [
            { title: 'Overview', url: 'guide/overview' },
            { title: 'Operators', url: 'guide/operators' },
            { title: 'API root', url: 'api' }
          ]
        }
      ]
    });
    const apiList = JSON.stringify([
      {
        title: 'Classes',
        items: [{ name: 'Observable', path: 'api/index/Observable' }]
      }
    ]);
    const htmlByUrl = new Map<string, string>([
      ['https://rxjs.dev/generated/navigation.json', navigation],
      ['https://rxjs.dev/generated/docs/api/api-list.json', apiList],
      [
        'https://rxjs.dev/generated/docs/guide/overview.json',
        createRxjsDoc(
          [
            '<article><h1>Overview</h1>',
            '<div class="card-container">cards</div>',
            '<code-example language="ts">import { of } from "rxjs";</code-example>',
            '<a href="/guide/operators">Operators</a>',
            '</article>'
          ].join('')
        )
      ],
      [
        'https://rxjs.dev/generated/docs/guide/operators.json',
        createRxjsDoc('<h1>Operators</h1><pre path="demo.ts">@Injectable()</pre>')
      ],
      [
        'https://rxjs.dev/generated/docs/api/index/Observable.json',
        createRxjsDoc(
          [
            '<section><h1>Observable</h1>',
            '<span class="api-type-label function"></span>',
            '<pre class="api-heading">subscribe(observer)</pre>',
            '</section>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 RxJS fixture 文本。
       * @param url 页面 URL。
       * @returns 页面/JSON 文本。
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
       * @description 返回 RxJS navigation JSON fixture。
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
      doc: rxjsDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const overviewPage = await readFile(path.join(outputDir, 'rxjs', 'pages', 'guide', 'overview.html'), 'utf8');
    const operatorsPage = await readFile(path.join(outputDir, 'rxjs', 'pages', 'guide', 'operators.html'), 'utf8');
    const observablePage = await readFile(path.join(outputDir, 'rxjs', 'pages', 'api', 'index', 'Observable.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'rxjs', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'rxjs', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.skippedCount).toBe(2);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://rxjs.dev/generated/docs/api/index/Observable.json');
    expect(overviewPage).toContain('RxJS Documentation');
    expect(overviewPage).not.toContain('card-container');
    expect(overviewPage).toContain('data-language="typescript"');
    expect(overviewPage).toContain('href="operators.html"');
    expect(operatorsPage).toContain('data-language="typescript"');
    expect(observablePage).toContain('<h3 name="subscribe" id="subscribe-"><code>subscribe(observer)</code></h3>');
    expect(indexContent).toContain('"name": "Observable()"');
    expect(indexContent).toContain('"name": "Observable().subscribe()"');
    expect(manifestContent).toContain('"version": "7.8.1"');
  });
});
