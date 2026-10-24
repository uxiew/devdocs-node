import { afterEach, expect, it, vi } from 'vitest';
import { ResilientFetcher } from '../src/fetcher/resilient-fetcher.js';
import { MemoryCacheStore } from '../src/fetcher/cache-store.js';
import type { Fetcher } from '../src/domain/contracts.js';
const base = 'https://example.com/docs/';
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
function delegate() {
  return { fetchText: vi.fn(async (_url: string, init?: RequestInit) => (init?.method ?? 'GET').toUpperCase()),
    async fetchJson<T>(): Promise<T> { throw new Error('unused'); } };
}
  it('K07: POST cannot receive an earlier GET cache entry', async () => {
    const fetcher = new ResilientFetcher({
      async fetchText(_url, init) { return init?.method ?? 'GET'; },
      async fetchJson<T>(): Promise<T> { throw new Error('unused'); }
    }, { cacheStore: new MemoryCacheStore() });
    await fetcher.fetchText(base);
    expect(await fetcher.fetchText(base, { method: 'POST', body: 'fixture' })).toBe('POST');
  });
it('separates GET and HEAD, while sharing implicit and explicit GET keys', async () => {
  const source = delegate();
  const fetcher = new ResilientFetcher(source, { cacheStore: new MemoryCacheStore() });
  expect(await fetcher.fetchText(base)).toBe('GET');
  expect(await fetcher.fetchText(base, { method: 'HEAD' })).toBe('HEAD');
  expect(await fetcher.fetchText(base, { method: 'get' })).toBe('GET');
  expect(await fetcher.fetchText(base, { method: 'head' })).toBe('HEAD');
  expect(source.fetchText).toHaveBeenCalledTimes(2);
});

it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('does not cache repeated %s requests or confuse their bodies', async method => {
  const source = delegate();
  source.fetchText.mockImplementation(async (_url, init) => String(init?.body));
  const fetcher = new ResilientFetcher(source, { cacheStore: new MemoryCacheStore() });
  expect(await fetcher.fetchText(base, { method, body: 'a' })).toBe('a');
  expect(await fetcher.fetchText(base, { method, body: 'b' })).toBe('b');
  expect(await fetcher.fetchText(base, { method, body: 'b' })).toBe('b');
  expect(source.fetchText).toHaveBeenCalledTimes(3);
});

it('isolates ordinary header variants and canonicalizes their case/order', async () => {
  const source = delegate();
  source.fetchText.mockImplementation(async (_url, init) => new Headers(init?.headers).get('accept-language') ?? 'none');
  const fetcher = new ResilientFetcher(source, { cacheStore: new MemoryCacheStore() });
  expect(await fetcher.fetchText(base, { headers: { Accept: 'text/plain', 'Accept-Language': 'a' } })).toBe('a');
  expect(await fetcher.fetchText(base, { headers: { 'accept-language': 'b', accept: 'text/plain' } })).toBe('b');
  expect(await fetcher.fetchText(base, { headers: new Headers({ 'accept-language': 'a', accept: 'text/plain' }) })).toBe('a');
  expect(source.fetchText).toHaveBeenCalledTimes(2);
});

const bypassOptions: Array<RequestInit & { cache?: 'no-store' }> = [
  { headers: { authorization: 'fixture' } },
  { headers: { cookie: 'fixture=value' } },
  { cache: 'no-store' as const },
  { redirect: 'error' as const },
  { integrity: 'fixture-integrity' }
];
it.each(bypassOptions)('does not let cached GET data bypass request semantics: %j', async init => {
  const source = delegate();
  const fetcher = new ResilientFetcher(source, { cacheStore: new MemoryCacheStore() });
  await fetcher.fetchText(base);
  await fetcher.fetchText(base, init);
  await fetcher.fetchText(base, init);
  expect(source.fetchText).toHaveBeenCalledTimes(3);
});

it('ignores potentially contaminated legacy GET keys without deleting them', async () => {
  const cache = new MemoryCacheStore();
  await cache.set(`GET:${base}`, { body: 'legacy POST result', createdAt: Date.now() });
  const fetcher = new ResilientFetcher(delegate(), { cacheStore: cache });
  expect(await fetcher.fetchText(base)).toBe('GET');
  expect((await cache.get(`GET:${base}`))?.body).toBe('legacy POST result');
});

it('does not retry a network request when only the cache write fails', async () => {
  const source = delegate();
  const fetcher = new ResilientFetcher(source, { retries: 2, retryDelayMs: 1,
    cacheStore: { get: async () => null, set: async () => { throw new Error('cache unavailable'); } } });
  await expect(fetcher.fetchText(base)).rejects.toThrow('cache unavailable');
  expect(source.fetchText).toHaveBeenCalledTimes(1);
  expect(fetcher.getStats()).toMatchObject({ retryCount: 0, failureCount: 1 });
});

it('does not automatically replay unsafe methods, but preserves explicit retry policy support', async () => {
  const source = delegate(); source.fetchText.mockRejectedValue(new Error('network failure'));
  await expect(new ResilientFetcher(source, { retries: 2, retryDelayMs: 1 }).fetchText(base, { method: 'POST' })).rejects.toThrow('network failure');
  expect(source.fetchText).toHaveBeenCalledTimes(1);
  source.fetchText.mockClear();
  await expect(new ResilientFetcher(source, { retries: 1, retryDelayMs: 1, shouldRetry: () => true }).fetchText(base, { method: 'POST' })).rejects.toThrow();
  expect(source.fetchText).toHaveBeenCalledTimes(2);
});

it.each(['AbortError', 'TimeoutError'])('does not retry %s even with an explicit retry policy', async name => {
  const error = new DOMException('terminal request failure', name);
  const source = delegate(); source.fetchText.mockRejectedValue(error);
  await expect(new ResilientFetcher(source, { retries: 2, retryDelayMs: 1, shouldRetry: () => true }).fetchText(base)).rejects.toBe(error);
  expect(source.fetchText).toHaveBeenCalledTimes(1);
});

it('does not serve a cache hit for an already cancelled request', async () => {
  const source = delegate();
  const fetcher = new ResilientFetcher(source, { cacheStore: new MemoryCacheStore() });
  await fetcher.fetchText(base);
  const controller = new AbortController(); const reason = new Error('cancelled'); controller.abort(reason);
  await expect(fetcher.fetchText(base, { signal: controller.signal })).rejects.toBe(reason);
  expect(source.fetchText).toHaveBeenCalledTimes(1);
  expect(fetcher.getStats()).toMatchObject({ requestCount: 2, cacheHitCount: 0, failureCount: 1 });
});

it('cancels backoff promptly without launching or counting another attempt', async () => {
  vi.useFakeTimers();
  const source = delegate(); source.fetchText.mockRejectedValue(new Error('retryable'));
  const fetcher = new ResilientFetcher(source, { retries: 2, retryDelayMs: 1000 });
  const controller = new AbortController(); const reason = new Error('stop retries');
  let failure: unknown;
  const request = fetcher.fetchText(base, { signal: controller.signal }).catch(error => { failure = error; });
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(source.fetchText).toHaveBeenCalledTimes(1);
    controller.abort(reason);
    await vi.advanceTimersByTimeAsync(0);
    expect(failure).toBe(reason);
    expect(fetcher.getStats()).toMatchObject({ retryCount: 0, failureCount: 1 });
    expect(vi.getTimerCount()).toBe(0);
  } finally { await vi.runAllTimersAsync(); await request; }
});

it('does not cache a late response from a delegate that ignores cancellation', async () => {
  const source = delegate();
  let release!: (body: string) => void;
  source.fetchText.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const cache = new MemoryCacheStore(); const set = vi.spyOn(cache, 'set');
  const fetcher = new ResilientFetcher(source, { cacheStore: cache });
  const controller = new AbortController();
  const request = fetcher.fetchText(base, { signal: controller.signal }).catch(error => error);
  await vi.waitFor(() => expect(source.fetchText).toHaveBeenCalledTimes(1));
  controller.abort(); release('late');
  expect(await request).toMatchObject({ name: 'AbortError' });
  expect(set).not.toHaveBeenCalled();
});

it('preserves method options and the custom Fetcher interface', async () => {
  const source: Fetcher = delegate();
  const fetcher = new ResilientFetcher(source);
  expect(await fetcher.fetchText(base, { method: 'HEAD' })).toBe('HEAD');
});

it('captures method and headers before an async cache lookup so later caller mutation cannot poison GET', async () => {
  const source = delegate();
  source.fetchText.mockImplementation(async (_url, init) => `${init?.method}:${new Headers(init?.headers).get('authorization') ?? 'public'}`);
  let release!: (value: null) => void;
  const fetcher = new ResilientFetcher(source, { cacheStore: {
    get: async () => new Promise<null>(resolve => { release = resolve; }), set: async () => {}
  } });
  const headers: Record<string, string> = { 'x-fixture': 'public' };
  const init: RequestInit = { method: 'GET', headers };
  const request = fetcher.fetchText(base, init);
  init.method = 'POST'; headers.authorization = 'fixture-private';
  release(null);
  expect(await request).toBe('GET:public');
});

it('cancels a pending cache lookup without starting network work later', async () => {
  const source = delegate(); let release!: (value: null) => void;
  const fetcher = new ResilientFetcher(source, { cacheStore: {
    get: async () => new Promise<null>(resolve => { release = resolve; }), set: async () => {}
  } });
  const controller = new AbortController();
  const result = fetcher.fetchText(base, { signal: controller.signal }).catch(error => error);
  controller.abort('stop lookup');
  expect(await result).toBe('stop lookup');
  release(null);
  await Promise.resolve();
  expect(source.fetchText).not.toHaveBeenCalled();
  expect(fetcher.getStats()).toMatchObject({ failureCount: 1, networkRequestCount: 0 });
});

it('does not convert a cancelled lookup into a cache hit', async () => {
  const source = delegate(); const controller = new AbortController();
  const fetcher = new ResilientFetcher(source, { cacheStore: {
    get: async () => { controller.abort('stop hit'); return { body: 'cached', createdAt: Date.now() }; },
    set: async () => {}
  } });
  await expect(fetcher.fetchText(base, { signal: controller.signal })).rejects.toBe('stop hit');
  expect(source.fetchText).not.toHaveBeenCalled();
  expect(fetcher.getStats().cacheHitCount).toBe(0);
});

it.each([-1, NaN, Infinity, 1.5])('rejects invalid retry count %s without executing requests', retries => {
  const source = delegate();
  expect(() => new ResilientFetcher(source, { retries })).toThrow('Invalid retry count or delay');
  expect(source.fetchText).not.toHaveBeenCalled();
});
