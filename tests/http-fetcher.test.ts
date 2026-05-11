import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpFetcher } from '../src/fetcher/http-fetcher.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('HttpFetcher', () => {
  it('should attach user agent and abort signal to native fetch requests', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);

      expect(headers.get('user-agent')).toBe('devdocs-node-test');
      expect(init?.signal).toBeInstanceOf(AbortSignal);

      return new Response('ok');
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const fetcher = new HttpFetcher('devdocs-node-test', 1000);

    await expect(fetcher.fetchText('https://example.com/docs')).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('should abort a hung native fetch after the configured timeout', async () => {
    vi.useFakeTimers();

    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;

      return new Promise<Response>((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const fetcher = new HttpFetcher('devdocs-node-test', 25);
    const request = fetcher.fetchText('https://example.com/hung');
    const expectation = expect(request).rejects.toThrow('The operation was aborted.');

    expect(capturedSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(25);

    await expectation;
    expect(capturedSignal?.aborted).toBe(true);
  });
});
