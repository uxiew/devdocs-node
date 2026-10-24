import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { HttpFetcher } from '../src/fetcher/http-fetcher.js';
import { ResilientFetcher } from '../src/fetcher/resilient-fetcher.js';
import { MemoryCacheStore } from '../src/fetcher/cache-store.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { generateDocsManifest } from '../src/storage/docs-manifest.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { fixtureDoc, fixtureFetcher, quietLogger } from './helpers/crawl-fixture.js';

const servers: Server[] = [];
const dirs: string[] = [];
async function hungServer() {
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  let requests = 0;
  const server = createServer((_req, response) => {
    requests++;
    response.writeHead(200); response.write('<article><h1>Partial'); started();
  });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No loopback address');
  return { url: `http://127.0.0.1:${address.port}/`, ready, requests: () => requests };
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map(async server => {
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
  }));
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

it('does not multiply a real HTTP body timeout through retry policy', async () => {
  const fixture = await hungServer();
  const fetcher = new ResilientFetcher(new HttpFetcher('fixture', 250), { retries: 2, retryDelayMs: 1 });
  await expect(fetcher.fetchText(fixture.url)).rejects.toMatchObject({ name: 'TimeoutError' });
  expect(fixture.requests()).toBe(1);
  expect(fetcher.getStats()).toMatchObject({ networkRequestCount: 1, retryCount: 0, failureCount: 1 });
});

it('keeps the last snapshot when a real body stream is cancelled and never caches partial content', async () => {
  const fixture = await hungServer();
  const dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-cancel-snapshot-')); dirs.push(dir);
  const doc = fixtureDoc({ baseUrl: fixture.url, startUrls: [fixture.url] });
  const writer = new FileArtifactWriter(dir);
  await runDoc({ doc, writer, logger: quietLogger,
    fetcher: fixtureFetcher({ [fixture.url]: '<article><h1>Previous</h1></article>' }) });
  const previous = await readFile(path.join(dir, doc.id, '.snapshot.json'), 'utf8');
  const controller = new AbortController();
  const cache = new MemoryCacheStore(); const cacheWrite = vi.spyOn(cache, 'set');
  const resilient = new ResilientFetcher(new HttpFetcher('fixture', 2000), { cacheStore: cache, retryDelayMs: 1 });
  const fetcher: Fetcher = {
    fetchText: (url, init) => resilient.fetchText(url, { ...init, signal: controller.signal }),
    fetchJson: <T>(url: string, init?: RequestInit) => resilient.fetchJson<T>(url, { ...init, signal: controller.signal }),
    getStats: () => resilient.getStats()
  };
  const run = runDoc({ doc, writer, logger: quietLogger, fetcher });
  await fixture.ready;
  controller.abort(new Error('cancel fixture body'));
  const report = await run;
  expect(report).toMatchObject({ failureCount: 1, pageCount: 0, build: { status: 'discarded' }, outputPaths: [] });
  expect(cacheWrite).not.toHaveBeenCalled();
  expect(fixture.requests()).toBe(1);
  expect(await readFile(path.join(dir, doc.id, '.snapshot.json'), 'utf8')).toBe(previous);
  expect((await generateDocsManifest(dir)).docs).toHaveLength(1);
});
