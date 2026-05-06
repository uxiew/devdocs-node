import { describe, expect, it } from 'vitest';
import type { DocDefinition, Fetcher } from '../src/domain/contracts.js';
import {
  checkUpdates,
  compareVersions
} from '../src/updates/check-updates.js';

describe('compareVersions', () => {
  it('should mark semver major/minor updates correctly', () => {
    expect(compareVersions('1.0.0', '2.0.0')).toBe('Outdated major version');
    expect(compareVersions('1.1.0', '1.2.0')).toBe('Outdated major version');
    expect(compareVersions('1.2.0', '1.2.1')).toBe('Up-to-date');
  });

  it('should compare date-like versions', () => {
    expect(compareVersions('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')).toBe(
      'Outdated'
    );
  });
});

describe('checkUpdates', () => {
  it('should report tracked, untracked and error docs', async () => {
    const docs: DocDefinition[] = [
      {
        id: 'tracked',
        name: 'Tracked',
        baseUrl: 'https://example.com/tracked/',
        startUrls: ['https://example.com/tracked/'],
        currentVersion: '1.0.0',
        resolveVersion: async () => '1.1.0',
        transform: () => null
      },
      {
        id: 'untracked',
        name: 'Untracked',
        baseUrl: 'https://example.com/untracked/',
        startUrls: ['https://example.com/untracked/'],
        transform: () => null
      },
      {
        id: 'broken',
        name: 'Broken',
        baseUrl: 'https://example.com/broken/',
        startUrls: ['https://example.com/broken/'],
        currentVersion: '1.0.0',
        resolveVersion: async () => {
          throw new Error('boom');
        },
        transform: () => null
      }
    ];

    const fetcher: Fetcher = {
      /**
       * @description 更新检查场景不走文本请求。
       * @returns 抛出未实现错误。
       */
      async fetchText(): Promise<string> {
        throw new Error('Not implemented in test.');
      },
      /**
       * @description 更新检查场景不走 JSON 请求。
       * @returns 抛出未实现错误。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const report = await checkUpdates(docs, fetcher);
    expect(report.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          docId: 'tracked',
          status: 'Outdated major version',
          currentVersion: '1.0.0',
          latestVersion: '1.1.0'
        }),
        expect.objectContaining({
          docId: 'untracked',
          status: 'Untracked'
        }),
        expect.objectContaining({
          docId: 'broken',
          status: 'Error',
          reason: 'boom'
        })
      ])
    );
  });
});
