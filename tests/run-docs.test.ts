import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import { createGenericHtmlTransform } from '../src/pipeline/generic-html-transform.js';
import { readBatchRunReport } from '../src/runtime/batch-report.js';
import { runDocs } from '../src/runtime/run-docs.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时目录。
 * @returns 临时目录路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-run-docs-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('runDocs', () => {
  it('should aggregate reports from multiple docs', async () => {
    const outputDir = await createTempDir();

    const docs: DocDefinition[] = [
      {
        id: 'doc-a',
        name: 'Doc A',
        baseUrl: 'https://example.com/a/',
        startUrls: ['https://example.com/a/'],
        transform: createGenericHtmlTransform({
          containerSelector: 'article',
          titleSelector: 'article h1'
        })
      },
      {
        id: 'doc-b',
        name: 'Doc B',
        baseUrl: 'https://example.com/b/',
        startUrls: ['https://example.com/b/'],
        transform: createGenericHtmlTransform({
          containerSelector: 'article',
          titleSelector: 'article h1'
        })
      }
    ];

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input);
      return new Response(`<article><h1>${url.includes('/a/') ? 'A' : 'B'}</h1></article>`, {
        status: 200,
        headers: { 'content-type': 'text/html' }
      });
    }) as typeof fetch;

    try {
      const report = await runDocs({
        docs,
        outputDir
      });

      expect(report.docCount).toBe(2);
      expect(report.successDocCount).toBe(2);
      expect(report.failedDocCount).toBe(0);
      expect(report.failedDocIds).toEqual([]);
      expect(report.docIds).toEqual(['doc-a', 'doc-b']);
      expect(report.totalPageCount).toBe(2);
      expect(report.docs).toHaveLength(2);
      expect(await stat(path.join(outputDir, 'run-report.json'))).toBeTruthy();
      expect((await readBatchRunReport(outputDir)).docCount).toBe(2);
      expect(
        await readFile(path.join(outputDir, 'doc-a', 'pages', 'index.html'), 'utf8')
      ).toContain('A');
      expect(
        await readFile(path.join(outputDir, 'doc-b', 'pages', 'index.html'), 'utf8')
      ).toContain('B');
      expect(
        await readFile(path.join(outputDir, 'doc-a', 'pages', 'index.sections.json'), 'utf8')
      ).toContain('"structureVersion": "v1"');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('should run docs concurrently when doc concurrency is greater than one', async () => {
    const outputDir = await createTempDir();
    const docs: DocDefinition[] = [
      {
        id: 'slow-a',
        name: 'Slow A',
        baseUrl: 'https://example.com/a/',
        startUrls: ['https://example.com/a/'],
        transform: createGenericHtmlTransform({
          containerSelector: 'article',
          titleSelector: 'article h1'
        })
      },
      {
        id: 'slow-b',
        name: 'Slow B',
        baseUrl: 'https://example.com/b/',
        startUrls: ['https://example.com/b/'],
        transform: createGenericHtmlTransform({
          containerSelector: 'article',
          titleSelector: 'article h1'
        })
      }
    ];

    const originalFetch = globalThis.fetch;
    let activeRequests = 0;
    let maxActiveRequests = 0;
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
      activeRequests += 1;
      maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
      await new Promise((resolve) => setTimeout(resolve, 80));
      activeRequests -= 1;
      return new Response(`<article><h1>${String(input)}</h1></article>`, {
        status: 200,
        headers: { 'content-type': 'text/html' }
      });
    }) as typeof fetch;

    try {
      const report = await runDocs({
        docs,
        outputDir,
        maxDocConcurrency: 2
      });

      expect(report.docCount).toBe(2);
      expect(maxActiveRequests).toBeGreaterThan(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('should forward structured chunk options to every doc run', async () => {
    const outputDir = await createTempDir();
    const docs: DocDefinition[] = [
      {
        id: 'chunk-a',
        name: 'Chunk A',
        baseUrl: 'https://example.com/a/',
        startUrls: ['https://example.com/a/'],
        transform: createGenericHtmlTransform({
          containerSelector: 'article',
          titleSelector: 'article h1'
        })
      }
    ];

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        [
          '<article>',
          '<h1>Guide</h1>',
          '<p>First paragraph with several words.</p>',
          '<p>Second paragraph with several words.</p>',
          '<p>Third paragraph with several words.</p>',
          '</article>'
        ].join(''),
        {
          status: 200,
          headers: { 'content-type': 'text/html' }
        }
      )) as typeof fetch;

    try {
      await runDocs({
        docs,
        outputDir,
        structured: {
          maxChars: 500,
          maxParagraphs: 2
        }
      });

      const structured = JSON.parse(
        await readFile(path.join(outputDir, 'chunk-a', 'pages', 'index.sections.json'), 'utf8')
      ) as {
        chunkCount: number;
        chunks: Array<{ path: string; hasHeadingContext: boolean }>;
      };

      expect(structured.chunkCount).toBeGreaterThan(1);
      expect(structured.chunks[1]?.path).toContain('::chunk-2');
      expect(structured.chunks[1]?.hasHeadingContext).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
