import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition, Fetcher } from '../src/domain/contracts.js';
import { createGenericHtmlTransform } from '../src/pipeline/generic-html-transform.js';
import {
  createHtmlFilter,
  createTextFilter
} from '../src/runtime/filter-definitions.js';
import { debugPage } from '../src/runtime/debug-page.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-debug-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('debugPage', () => {
  it('should build one page and expose debug details for filters and links', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://example.com/docs/',
        [
          '<article>',
          '  <h1>Index</h1>',
          '  <div class="code-block">const answer = 42;</div>',
          '  <p>Intro</p>',
          '  <a href="guide.html">Guide</a>',
          '  <a href="guide.html">Guide Duplicate</a>',
          '  <a href="skip.html">Skip</a>',
          '  <a href="https://external.example.com/">External</a>',
          '</article>'
        ].join('')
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
      id: 'debug-doc',
      name: 'Debug Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/'],
      shouldVisit: (url) => !url.endsWith('skip.html'),
      preParse: ({ html }) =>
        html.replace(
          '<div class="code-block">const answer = 42;</div>',
          '<pre data-language="ts">const answer = 42;</pre>'
        ),
      htmlFilters: [
        createHtmlFilter('markParagraphs', ({ $ }) => {
          $('p').attr('data-stage', 'html');
        })
      ],
      textFilters: [
        createTextFilter(
          'appendFooter',
          ({ outputHtml }) => `${outputHtml}\n<footer>debug footer</footer>`
        )
      ],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    const report = await debugPage({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    expect(report.skipped).toBe(false);
    expect(report.page?.path).toBe('index');
    expect(report.outputPaths).toHaveLength(3);
    expect(report.discoveredLinks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          canonicalUrl: 'https://example.com/docs/guide.html',
          accepted: true,
          reason: 'accepted'
        }),
        expect.objectContaining({
          canonicalUrl: 'https://example.com/docs/guide.html',
          accepted: false,
          reason: 'duplicatePage'
        }),
        expect.objectContaining({
          canonicalUrl: 'https://example.com/docs/skip.html',
          accepted: false,
          reason: 'shouldVisit'
        }),
        expect.objectContaining({
          resolvedUrl: 'https://external.example.com/',
          accepted: false,
          reason: 'external'
        })
      ])
    );
    expect(report.filterExecutions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stage: 'processResponse' }),
        expect.objectContaining({ stage: 'preParse', changed: true }),
        expect.objectContaining({
          stage: 'htmlFilter',
          name: 'markParagraphs',
          changed: true
        }),
        expect.objectContaining({
          stage: 'textFilter',
          name: 'appendFooter',
          changed: true
        })
      ])
    );
    expect(
      await readFile(
        path.join(outputDir, 'debug-doc', 'pages', 'index.md'),
        'utf8'
      )
    ).toContain('debug footer');
  });

  it('should report skipped pages when processResponse rejects the response', async () => {
    const outputDir = await createTempDir();
    const fetcher: Fetcher = {
      async fetchText(): Promise<string> {
        return '<article><meta http-equiv="refresh" content="0"><h1>Skip</h1></article>';
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const doc: DocDefinition = {
      id: 'skip-debug-doc',
      name: 'Skip Debug Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/'],
      processResponse: ({ html }) => !html.includes('http-equiv="refresh"'),
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    const report = await debugPage({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    expect(report.skipped).toBe(true);
    expect(report.skipReason).toBe('processResponse returned false');
    expect(report.outputPaths).toEqual([]);
  });
});
