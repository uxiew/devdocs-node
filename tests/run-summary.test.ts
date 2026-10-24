import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { RunReport } from '../src/domain/contracts.js';
import type { BatchRunReport } from '../src/runtime/batch-report.js';
import {
  createBatchDocRunSummary,
  createDocRunSummary,
  summarizeEntryTypes,
  validateDocRunSummary
} from '../src/runtime/run-summary.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-run-summary-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('run summary', () => {
  it('should summarize entry types in stable key order', () => {
    expect(
      summarizeEntryTypes([
        { name: 'B', path: 'b', type: 'beta' },
        { name: 'A', path: 'a', type: 'alpha' },
        { name: 'No Type', path: 'none' },
        { name: 'A2', path: 'a2', type: 'alpha' }
      ])
    ).toEqual({
      alpha: 2,
      beta: 1,
      unknown: 1
    });
  });

  it('should validate compact summary expectations', () => {
    const validation = validateDocRunSummary(
      {
        docId: 'fixture',
        outputDir: '/tmp/fixture',
        ok: true,
        pageCount: 10,
        entryCount: 20,
        failureCount: 0,
        skippedCount: 0,
        version: '1.0.0',
        attribution: 'Licensed under MIT',
        types: { Guide: 3, API: 17 },
        paths: ['api/create', 'guide'],
        failures: []
      },
      {
        minPageCount: 5,
        minEntryCount: 10,
        requiredPaths: ['guide'],
        requiredTypes: ['Guide'],
        requiredAttributionIncludes: ['MIT']
      }
    );

    expect(validation.ok).toBe(true);
    expect(validation.checks).toHaveLength(5);
  });

  it('should report failed expectation checks', () => {
    const validation = validateDocRunSummary(
      {
        docId: 'fixture',
        outputDir: '/tmp/fixture',
        ok: true,
        pageCount: 1,
        entryCount: 2,
        failureCount: 0,
        skippedCount: 0,
        types: { Guide: 1 },
        paths: ['guide'],
        failures: []
      },
      {
        minPageCount: 5,
        requiredPaths: ['missing'],
        requiredTypes: ['API'],
        requiredAttributionIncludes: ['MIT']
      }
    );

    expect(validation.ok).toBe(false);
    expect(validation.checks.filter((check) => !check.ok).map((check) => check.name)).toEqual([
      'minPageCount',
      'requiredPath:missing',
      'requiredType:API',
      'requiredAttribution:MIT'
    ]);
  });

  it('should create compact summary from run artifacts', async () => {
    const outputDir = await createTempDir();
    const docDir = path.join(outputDir, 'fixture');
    await mkdir(docDir, { recursive: true });
    await writeFile(
      path.join(docDir, 'index.json'),
      JSON.stringify([
        { name: 'Guide', path: 'guide', type: 'Guide' },
        { name: 'API', path: 'api', type: 'Reference' }
      ]),
      'utf8'
    );
    await writeFile(
      path.join(docDir, 'manifest.json'),
      JSON.stringify({ id: 'fixture', name: 'Fixture', version: '1.0.0', baseUrl: 'https://example.com/', generatedAt: '2026-01-01T00:00:00.000Z', pageCount: 2, entryCount: 2 }),
      'utf8'
    );
    await writeFile(
      path.join(docDir, 'meta.json'),
      JSON.stringify({ name: 'Fixture', slug: 'fixture', attribution: 'Fixture License', mtime: 1, db_size: 1 }),
      'utf8'
    );

    const report: RunReport = {
      docId: 'fixture',
      startedAt: '2026-04-23T00:00:00.000Z',
      finishedAt: '2026-04-23T00:00:01.000Z',
      visitedCount: 2,
      pageCount: 2,
      successCount: 2,
      failureCount: 0,
      skippedCount: 1,
      discoveredCount: 1,
      cacheHitCount: 0,
      retryCount: 0,
      failures: [],
      outputPaths: []
    };

    await expect(
      createDocRunSummary(report, outputDir, {
        minPageCount: 2,
        requiredPaths: ['guide'],
        requiredAttributionIncludes: ['License']
      })
    ).resolves.toMatchObject({
      docId: 'fixture',
      ok: true,
      pageCount: 2,
      entryCount: 2,
      skippedCount: 1,
      version: '1.0.0',
      attribution: 'Fixture License',
      types: {
        Guide: 1,
        Reference: 1
      },
      validation: {
        ok: true
      }
    });
  });

  it('should create batch compact summary with validation results', async () => {
    const outputDir = await createTempDir();

    for (const docId of ['doc-a', 'doc-b']) {
      const docDir = path.join(outputDir, docId);
      await mkdir(docDir, { recursive: true });
      await writeFile(
        path.join(docDir, 'index.json'),
        JSON.stringify([{ name: 'Guide', path: 'guide', type: 'Guide' }]),
        'utf8'
      );
      await writeFile(
        path.join(docDir, 'manifest.json'),
        JSON.stringify({ id: docId, name: docId, baseUrl: 'https://example.com/', generatedAt: '2026-01-01T00:00:00.000Z', pageCount: 1, entryCount: 1 }),
        'utf8'
      );
      await writeFile(
        path.join(docDir, 'meta.json'),
        JSON.stringify({ name: docId, slug: docId, mtime: 1, db_size: 1 }),
        'utf8'
      );
    }

    const report: BatchRunReport = {
      startedAt: '2026-04-23T00:00:00.000Z',
      finishedAt: '2026-04-23T00:00:01.000Z',
      docIds: ['doc-a', 'doc-b'],
      failedDocIds: [],
      docCount: 2,
      successDocCount: 2,
      failedDocCount: 0,
      totalVisitedCount: 2,
      totalPageCount: 2,
      totalFailureCount: 0,
      docs: ['doc-a', 'doc-b'].map((docId) => ({
        docId,
        startedAt: '2026-04-23T00:00:00.000Z',
        finishedAt: '2026-04-23T00:00:01.000Z',
        visitedCount: 1,
        pageCount: 1,
        successCount: 1,
        failureCount: 0,
        skippedCount: 0,
        discoveredCount: 0,
        cacheHitCount: 0,
        retryCount: 0,
        failures: [],
        outputPaths: []
      }))
    };

    await expect(
      createBatchDocRunSummary(
        report,
        [
          {
            id: 'doc-a',
            name: 'Doc A',
            baseUrl: 'https://example.com/a/',
            startUrls: ['https://example.com/a/'],
            runExpectations: {
              minPageCount: 1,
              requiredPaths: ['guide']
            },
            transform: () => null
          },
          {
            id: 'doc-b',
            name: 'Doc B',
            baseUrl: 'https://example.com/b/',
            startUrls: ['https://example.com/b/'],
            runExpectations: {
              minEntryCount: 2
            },
            transform: () => null
          }
        ],
        outputDir
      )
    ).resolves.toMatchObject({
      ok: false,
      docCount: 2,
      successDocCount: 1,
      failedDocCount: 1,
      failedDocIds: ['doc-b'],
      totalPageCount: 2,
      totalEntryCount: 2,
      docs: [
        {
          docId: 'doc-a',
          pathCount: 1,
          samplePaths: ['guide'],
          validation: {
            ok: true
          }
        },
        {
          docId: 'doc-b',
          pathCount: 1,
          samplePaths: ['guide'],
          validation: {
            ok: false
          }
        }
      ]
    });
  });

  it('should keep batch summary readable when a failed doc has no artifacts', async () => {
    const outputDir = await createTempDir();
    const report: BatchRunReport = {
      startedAt: '2026-04-23T00:00:00.000Z',
      finishedAt: '2026-04-23T00:00:01.000Z',
      docIds: ['broken'],
      failedDocIds: ['broken'],
      docCount: 1,
      successDocCount: 0,
      failedDocCount: 1,
      totalVisitedCount: 0,
      totalPageCount: 0,
      totalFailureCount: 1,
      docs: [
        {
          docId: 'broken',
          startedAt: '2026-04-23T00:00:00.000Z',
          finishedAt: '2026-04-23T00:00:01.000Z',
          visitedCount: 0,
          pageCount: 0,
          successCount: 0,
          failureCount: 1,
          skippedCount: 0,
          discoveredCount: 0,
          cacheHitCount: 0,
          retryCount: 0,
          failures: [{ url: 'https://example.com/', message: 'boom' }],
          outputPaths: []
        }
      ]
    };

    const summary = await createBatchDocRunSummary(
      report,
      [
        {
          id: 'broken',
          name: 'Broken',
          baseUrl: 'https://example.com/',
          startUrls: ['https://example.com/'],
          transform: () => null
        }
      ],
      outputDir
    );

    expect(summary.ok).toBe(false);
    expect(summary.failedDocIds).toEqual(['broken']);
    expect(summary.docs[0]).not.toHaveProperty('paths');
    expect(summary.docs[0]).toHaveProperty('pathCount', 0);
    expect(summary.docs[0]?.failures.map((failure) => failure.message)).toContain('boom');
    expect(summary.docs[0]?.failures.at(-1)?.message).toContain(
      'Unable to read summary artifacts'
    );
  });
});
