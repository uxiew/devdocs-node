import { describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import type { BatchRunReport } from '../src/runtime/batch-report.js';
import { selectFailedDocs } from '../src/runtime/batch-report.js';

describe('selectFailedDocs', () => {
  it('should only keep failed docs from previous batch report', () => {
    const docs: DocDefinition[] = [
      {
        id: 'react',
        name: 'React',
        baseUrl: 'https://example.com/react/',
        startUrls: ['https://example.com/react/'],
        transform: () => null
      },
      {
        id: 'babel',
        name: 'Babel',
        baseUrl: 'https://example.com/babel/',
        startUrls: ['https://example.com/babel/'],
        transform: () => null
      }
    ];
    const report: BatchRunReport = {
      startedAt: '2026-04-18T00:00:00.000Z',
      finishedAt: '2026-04-18T00:00:01.000Z',
      docIds: ['react', 'babel'],
      failedDocIds: ['babel'],
      docCount: 2,
      successDocCount: 1,
      failedDocCount: 1,
      totalVisitedCount: 1,
      totalPageCount: 1,
      totalFailureCount: 1,
      docs: []
    };

    expect(selectFailedDocs(docs, report).map((doc) => doc.id)).toEqual(['babel']);
    expect(selectFailedDocs(docs, report, ['react', 'babel']).map((doc) => doc.id)).toEqual([
      'babel'
    ]);
  });
});
