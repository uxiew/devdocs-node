import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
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
    const expectation = expect(request).rejects.toMatchObject({ name: 'TimeoutError' });

    expect(capturedSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(25);

    await expectation;
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('should fall back to Python urllib when native fetch resets a GET request', async () => {
    const server = await createFixtureServer('fallback-ok');
    const fetchMock = vi.fn(() => {
      const error = new TypeError('fetch failed') as TypeError & { cause: { code: string } };
      error.cause = { code: 'ECONNRESET' };

      throw error;
    });
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const fetcher = new HttpFetcher('devdocs-node-test', 1000);

      await expect(fetcher.fetchText(server.url)).resolves.toBe('fallback-ok');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      await closeServer(server.instance);
    }
  });
});

/**
 * @description 创建本地 HTTP fixture 服务。
 * @param body 响应正文。
 * @returns 服务实例与访问地址。
 */
async function createFixtureServer(body: string): Promise<{ instance: Server; url: string }> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(body);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Failed to start fixture server');
  }

  return {
    instance: server,
    url: `http://127.0.0.1:${address.port}/`
  };
}

/**
 * @description 关闭本地 HTTP fixture 服务。
 * @param server 服务实例。
 */
async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}
