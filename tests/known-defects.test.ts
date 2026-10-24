import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpFetcher } from '../src/fetcher/http-fetcher.js';
import { ResilientFetcher } from '../src/fetcher/resilient-fetcher.js';
import { MemoryCacheStore } from '../src/fetcher/cache-store.js';

const base = 'https://example.com/docs/';
afterEach(() => vi.restoreAllMocks());

// 这些用例执行期望的正确行为，但当前已知失败。修复时必须移除 .fails，不能直接删除测试。
// 绿色仅表示缺陷仍可复现，不表示以下能力已经通过验收。见 docs/quality-baseline.md。
describe('KNOWN DEFECTS — deferred isolation and transport work', () => {
  it.fails('K06: HTTP timeout covers reading the response body', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new ReadableStream({
      start(controller) { setTimeout(() => { controller.enqueue(new TextEncoder().encode('slow body')); controller.close(); }, 30); }
    })));
    await expect(new HttpFetcher('fixture', 5).fetchText(base)).rejects.toThrow();
  });

  it.fails('K07: POST cannot receive an earlier GET cache entry', async () => {
    const fetcher = new ResilientFetcher({
      async fetchText(_url, init) { return init?.method ?? 'GET'; },
      async fetchJson<T>(): Promise<T> { throw new Error('unused'); }
    }, { cacheStore: new MemoryCacheStore() });
    await fetcher.fetchText(base);
    expect(await fetcher.fetchText(base, { method: 'POST', body: 'fixture' })).toBe('POST');
  });
});
