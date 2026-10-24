import { createServer, type ServerResponse } from 'node:http';
import { expect, it } from 'vitest';
import { HttpFetcher } from '../src/fetcher/http-fetcher.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { fixtureDoc, memoryWriter, quietLogger } from './helpers/crawl-fixture.js';

it('opens four real HTTP requests after a single root discovers eight pages', async () => {
  let active = 0;
  let peak = 0;
  let total = 0;
  const pending = new Map<ServerResponse, ReturnType<typeof setTimeout>>();
  const complete = (response: ServerResponse) => {
    const timer = pending.get(response);
    if (!timer) return;
    clearTimeout(timer);
    pending.delete(response);
    active--;
    response.end('<article><h1>Child</h1></article>');
  };
  const server = createServer((request, response) => {
    total++;
    response.setHeader('content-type', 'text/html');
    if (request.url === '/') {
      response.end(`<article><h1>Root</h1>${Array.from({ length: 8 }, (_, i) => `<a href="/${i}.html">${i}</a>`).join('')}</article>`);
      return;
    }
    active++;
    peak = Math.max(peak, active);
    // 凑满四个请求再响应；退化为串行时仍能结束并由峰值断言报错。
    pending.set(response, setTimeout(() => complete(response), 250));
    if (pending.size === 4) [...pending.keys()].forEach(complete);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture server address');
    const baseUrl = `http://127.0.0.1:${address.port}/`;
    const report = await runDoc({
      doc: fixtureDoc({ baseUrl, startUrls: [baseUrl] }),
      fetcher: new HttpFetcher('devdocs-local-fixture'),
      writer: memoryWriter(), logger: quietLogger, maxConcurrency: 4
    });
    expect(report).toMatchObject({ pageCount: 9, failureCount: 0 });
    expect(total).toBe(9);
    expect(peak).toBe(4);
    expect(active).toBe(0);
  } finally {
    pending.forEach(clearTimeout);
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
