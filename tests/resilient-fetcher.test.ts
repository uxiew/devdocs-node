import { describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { MemoryCacheStore } from '../src/fetcher/cache-store.js';
import { ResilientFetcher } from '../src/fetcher/resilient-fetcher.js';

describe('ResilientFetcher', () => {
  it('should retry failed requests and then return success', async () => {
    let attemptCount = 0;

    const delegate: Fetcher = {
      /**
       * @description 前两次失败，第三次成功。
       * @returns 成功时返回文本。
       */
      async fetchText(): Promise<string> {
        attemptCount += 1;

        if (attemptCount < 3) {
          throw new Error('temporary failure');
        }

        return 'ok';
      },
      /**
       * @description 测试场景下不需要 JSON。
       * @returns 抛出未实现错误。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const fetcher = new ResilientFetcher(delegate, {
      retries: 2,
      retryDelayMs: 1
    });

    await expect(fetcher.fetchText('https://example.com/retry')).resolves.toBe('ok');
    expect(fetcher.getStats()).toMatchObject({
      requestCount: 1,
      networkRequestCount: 3,
      retryCount: 2,
      failureCount: 0
    });
  });

  it('should serve cached response without hitting delegate twice', async () => {
    let networkCount = 0;

    const delegate: Fetcher = {
      /**
       * @description 返回固定文本。
       * @returns 固定响应。
       */
      async fetchText(): Promise<string> {
        networkCount += 1;
        return 'cached-value';
      },
      /**
       * @description 测试场景下不需要 JSON。
       * @returns 抛出未实现错误。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const fetcher = new ResilientFetcher(delegate, {
      cacheStore: new MemoryCacheStore()
    });

    await expect(fetcher.fetchText('https://example.com/cache')).resolves.toBe(
      'cached-value'
    );
    await expect(fetcher.fetchText('https://example.com/cache')).resolves.toBe(
      'cached-value'
    );

    expect(networkCount).toBe(1);
    expect(fetcher.getStats()).toMatchObject({
      requestCount: 2,
      networkRequestCount: 1,
      cacheHitCount: 1
    });
  });
});
