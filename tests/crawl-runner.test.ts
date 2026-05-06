import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  CrawlObservationEvent,
  DocDefinition,
  Fetcher
} from '../src/domain/contracts.js';
import { createGenericHtmlTransform } from '../src/pipeline/generic-html-transform.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-crawl-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('CrawlRunner via runDoc', () => {
  it('should honor concurrency and populate crawl report fields', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://example.com/docs/',
        '<article><h1>Index</h1><a href="a.html">A</a><a href="b.html">B</a><a href="skip.html">Skip</a></article>'
      ],
      [
        'https://example.com/docs/a.html',
        '<article><h1>A</h1><p>Page A</p></article>'
      ],
      [
        'https://example.com/docs/b.html',
        '<article><h1>B</h1><p>Page B</p></article>'
      ],
      [
        'https://example.com/docs/skip.html',
        '<article><h1>Skip</h1><p>Ignored</p></article>'
      ]
    ]);

    let activeCount = 0;
    let maxObservedConcurrency = 0;

    const fetcher: Fetcher = {
      /**
       * @description 模拟带延迟的并发抓取。
       * @param url 页面地址。
       * @returns 对应 HTML。
       */
      async fetchText(url: string): Promise<string> {
        activeCount += 1;
        maxObservedConcurrency = Math.max(maxObservedConcurrency, activeCount);
        await new Promise((resolve) => setTimeout(resolve, 10));
        activeCount -= 1;

        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 测试不需要 JSON。
       * @returns 抛出未实现错误。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      },
      /**
       * @description 返回空抓取统计。
       * @returns 固定统计。
       */
      getStats() {
        return {
          requestCount: 0,
          networkRequestCount: 0,
          cacheHitCount: 0,
          retryCount: 0,
          failureCount: 0
        };
      }
    };

    const doc: DocDefinition = {
      id: 'concurrency-doc',
      name: 'Concurrency Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/'],
      shouldVisit: (url) => !url.endsWith('skip.html'),
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir),
      maxConcurrency: 2
    });

    expect(maxObservedConcurrency).toBeLessThanOrEqual(2);
    expect(report.pageCount).toBe(3);
    expect(report.successCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(report.skippedCount).toBe(0);
    expect(report.discoveredCount).toBe(2);
    expect(report.failures).toEqual([]);
    expect(await readFile(path.join(outputDir, 'concurrency-doc', 'index.json'), 'utf8')).toContain(
      '"path": "a"'
    );
  });

  it('should support processResponse, preParse, htmlFilters and textFilters', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://example.com/docs/',
        '<article><h1>Index</h1><div class="code-block" data-lang="ts">const value = 1;</div><p>Body</p></article>'
      ],
      [
        'https://example.com/docs/skip.html',
        '<article><h1>Skip</h1><meta http-equiv="refresh" content="0"></article>'
      ]
    ]);

    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const doc: DocDefinition = {
      id: 'filter-doc',
      name: 'Filter Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/', 'https://example.com/docs/skip.html'],
      processResponse: ({ html }) => !/http-equiv="refresh"/i.test(html),
      preParse: ({ html }) =>
        html.replace(
          '<div class="code-block" data-lang="ts">const value = 1;</div>',
          '<pre data-language="ts">const value = 1;</pre>'
        ),
      htmlFilters: [
        ({ $ }) => {
          $('p').attr('data-filtered', 'yes');
        }
      ],
      textFilters: [
        ({ outputHtml }) => `${outputHtml}\n<footer>Generated locally</footer>`
      ],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const pagePath = path.join(outputDir, 'filter-doc', 'pages', 'index.html');
    const markdownPath = path.join(outputDir, 'filter-doc', 'pages', 'index.md');

    expect(report.pageCount).toBe(1);
    expect(report.skippedCount).toBe(1);
    expect(await readFile(pagePath, 'utf8')).toContain('data-filtered="yes"');
    expect(await readFile(pagePath, 'utf8')).toContain('<footer>Generated locally</footer>');
    expect(await readFile(markdownPath, 'utf8')).toContain('```ts');
    expect(await readFile(markdownPath, 'utf8')).toContain('Generated locally');
  });

  it('should crawl pages discovered from secondary baseUrls', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://example.com/docs/',
        '<article><h1>Docs Home</h1><a href="https://example.com/api/reference/create.html">Create</a></article>'
      ],
      [
        'https://example.com/api/reference/create.html',
        '<article><h1>Create</h1><p>API docs</p></article>'
      ]
    ]);

    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const doc: DocDefinition = {
      id: 'multi-base-doc',
      name: 'Multi Base Doc',
      baseUrl: 'https://example.com/docs/',
      baseUrls: ['https://example.com/api/'],
      startUrls: ['https://example.com/docs/'],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    expect(report.pageCount).toBe(2);
    expect(await readFile(path.join(outputDir, 'multi-base-doc', 'pages', 'reference', 'create.html'), 'utf8')).toContain(
      'Create'
    );
  });

  it('should emit queue and artifact events for verbose/debug observers', async () => {
    const outputDir = await createTempDir();
    const events: CrawlObservationEvent[] = [];
    const htmlByUrl = new Map<string, string>([
      [
        'https://example.com/docs/',
        '<article><h1>Index</h1><a href="guide.html">Guide</a><a href="guide.html">Guide Duplicate</a><a href="skip.html">Skip</a><a href="https://outside.example.com/">Outside</a></article>'
      ],
      [
        'https://example.com/docs/guide.html',
        '<article><h1>Guide</h1><p>Hello</p><a href="guide.html">Self duplicate scheduled</a></article>'
      ]
    ]);

    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const doc: DocDefinition = {
      id: 'observer-doc',
      name: 'Observer Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/'],
      shouldVisit: (url) => !url.endsWith('skip.html'),
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir),
      observer: async (event) => {
        events.push(event);
      }
    });

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'fetch:start',
          url: 'https://example.com/docs/'
        }),
        expect.objectContaining({
          type: 'queue:add',
          url: 'https://example.com/docs/guide.html',
          referrer: 'https://example.com/docs/'
        }),
        expect.objectContaining({
          type: 'queue:skip',
          url: 'https://example.com/docs/guide.html',
          reason: 'duplicatePage'
        }),
        expect.objectContaining({
          type: 'queue:skip',
          url: 'https://example.com/docs/skip.html',
          reason: 'shouldVisit'
        }),
        expect.objectContaining({
          type: 'queue:skip',
          url: 'https://outside.example.com/',
          reason: 'external'
        }),
        expect.objectContaining({
          type: 'queue:skip',
          url: 'https://example.com/docs/guide.html',
          reason: 'duplicateScheduled'
        }),
        expect.objectContaining({
          type: 'page:written',
          pagePath: 'index'
        }),
        expect.objectContaining({
          type: 'artifact:written',
          artifact: 'index'
        }),
        expect.objectContaining({
          type: 'artifact:written',
          artifact: 'manifest'
        }),
        expect.objectContaining({
          type: 'artifact:written',
          artifact: 'meta'
        })
      ])
    );
  });
});
