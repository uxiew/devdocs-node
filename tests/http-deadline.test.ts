import { afterEach, expect, it, vi } from 'vitest';
import { createServer, type Server, type RequestListener } from 'node:http';
import type { Socket } from 'node:net';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpFetcher } from '../src/fetcher/http-fetcher.js';
import { fetchWithCurl, fetchWithPython } from '../src/fetcher/process-transport.js';
const base = 'https://example.com/docs/';
const servers: Server[] = [];
const sockets = new Set<Socket>();
const controllers: AbortController[] = [];
const directories: string[] = [];
async function server(listener: RequestListener) {
  const instance = createServer(listener); servers.push(instance);
  instance.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  const address = instance.address();
  if (!address || typeof address === 'string') throw new Error('No local address');
  return `http://127.0.0.1:${address.port}/`;
}
function slowResponse(ms: number, cancelled = () => {}) {
  let timer: ReturnType<typeof setTimeout>;
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('partial '));
      timer = setTimeout(() => { controller.enqueue(new TextEncoder().encode('body')); controller.close(); }, ms);
    },
    cancel() { clearTimeout(timer); cancelled(); }
  }));
}
afterEach(async () => {
  for (const controller of controllers.splice(0)) controller.abort();
  vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs();
  await Promise.all(servers.splice(0).map(async instance => {
    instance.closeAllConnections();
    await new Promise<void>(resolve => instance.close(() => resolve()));
  }));
  await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

it('K06: HTTP timeout covers reading the response body', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => slowResponse(30));
  await expect(new HttpFetcher('fixture', 5).fetchText(base)).rejects.toThrow();
});


it.each([false, true])('keeps the body deadline active with caller signal = %s', async supplied => {
  vi.useFakeTimers();
  let cancelled = false;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => slowResponse(50, () => { cancelled = true; }));
  const caller = new AbortController();
  const request = new HttpFetcher('fixture', 25).fetchText(base, supplied ? { signal: caller.signal } : {});
  const result = request.then(() => undefined, error => error as Error);
  await vi.advanceTimersByTimeAsync(60);
  expect(await result).toMatchObject({ name: 'TimeoutError' });
  expect(cancelled).toBe(true);
  expect(caller.signal.aborted).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('does no work for an already cancelled request', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unexpected'));
  const controller = new AbortController();
  const reason = new Error('caller cancelled'); controller.abort(reason);
  await expect(new HttpFetcher().fetchText(base, { signal: controller.signal })).rejects.toBe(reason);
  expect(fetch).not.toHaveBeenCalled();
});

it('aborts a real native body stream and preserves the caller reason', async () => {
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  let closed = false;
  const url = await server((_request, response) => {
    response.writeHead(200); response.write('partial'); started();
    response.on('close', () => { closed = true; });
  });
  const controller = new AbortController();
  const request = new HttpFetcher('fixture', 2000).fetchText(url, { signal: controller.signal });
  const result = request.then(() => undefined, error => error);
  await ready;
  const reason = new Error('cancel while reading'); controller.abort(reason);
  expect(await result).toBe(reason);
  await vi.waitFor(() => expect(closed).toBe(true));
});

it('enforces a real body deadline after receiving headers', async () => {
  let headersSent = false;
  const url = await server((_request, response) => { response.writeHead(200); response.write('partial'); headersSent = true; });
  await expect(new HttpFetcher('fixture', 250).fetchText(url)).rejects.toMatchObject({ name: 'TimeoutError' });
  expect(headersSent).toBe(true);
});

it('preserves headers on a real Python fallback', async () => {
  const url = await server((request, response) => response.end(request.headers['x-fixture'] ?? 'missing'));
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }));
  await expect(new HttpFetcher('fixture', 2000).fetchText(url, { headers: { 'x-fixture': 'forwarded' } })).resolves.toBe('forwarded');
});

it('does not silently discard unsupported redirect options on fallback', async () => {
  let calls = 0;
  const url = await server((_request, response) => { calls++; response.end('unexpected'); });
  const error = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(error);
  await expect(new HttpFetcher('fixture', 2000).fetchText(url, { redirect: 'error' })).rejects.toBe(error);
  expect(calls).toBe(0);
});

it.each(['python', 'curl'])('cancels the %s fallback process while reading its body', async transport => {
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  let closed = false;
  const url = await server((_request, response) => {
    response.writeHead(200); response.write('partial'); started();
    response.on('close', () => { closed = true; });
  });
  const fetch = vi.spyOn(globalThis, 'fetch');
  if (transport === 'python') fetch.mockRejectedValue(Object.assign(new TypeError('reset'), { cause: { code: 'ECONNRESET' } }));
  else fetch.mockImplementation(async () => new Response('<title>Security Check</title>', { status: 503, headers: { server: 'myracloud' } }));
  const controller = new AbortController();
  const request = new HttpFetcher('fixture', 2000).fetchText(url, { signal: controller.signal });
  const result = request.then(() => undefined, error => error);
  await ready;
  const reason = new Error('cancel fallback'); controller.abort(reason);
  expect(await result).toBe(reason);
  await vi.waitFor(() => expect(closed).toBe(true), { timeout: 1500 });
});

it('cancels a response that arrives after the caller already cancelled', async () => {
  let deliver!: (response: Response) => void;
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(resolve => { deliver = resolve; }));
  const controller = new AbortController();
  const request = new HttpFetcher('fixture', 2000).fetchText(base, { signal: controller.signal });
  const result = request.catch(error => error);
  controller.abort();
  expect(await result).toMatchObject({ name: 'AbortError' });
  let cancelled = false;
  deliver(new Response(new ReadableStream({ cancel() { cancelled = true; } })));
  await vi.waitFor(() => expect(cancelled).toBe(true));
});

it('cleans deadline timers and caller listeners when request setup fails', async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const add = vi.spyOn(controller.signal, 'addEventListener');
  const remove = vi.spyOn(controller.signal, 'removeEventListener');
  await expect(new HttpFetcher('fixture', 100).fetchText(base, {
    signal: controller.signal, headers: { 'invalid\nheader': 'value' }
  })).rejects.toThrow();
  expect(add).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0][1]);
  expect(vi.getTimerCount()).toBe(0);
});

it('uses one deadline for native response and curl fallback, not a fresh fallback timeout', async () => {
  let fallbackStarted = false;
  const url = await server((_request, response) => { fallbackStarted = true; response.writeHead(200); response.write('partial'); });
  let nativeSignal: AbortSignal | null | undefined;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    nativeSignal = init?.signal;
    await new Promise(resolve => setTimeout(resolve, 50));
    return new Response('<title>Security Check</title>', { status: 503, headers: { server: 'myracloud' } });
  });
  const failure = await new HttpFetcher('fixture', 500).fetchText(url).catch(error => error);
  expect(failure).toMatchObject({ name: 'TimeoutError' });
  expect(failure).toBe(nativeSignal?.reason);
  expect(fallbackStarted).toBe(true);
});

it('never forwards credentials through a fallback with different redirect behavior', async () => {
  let requests = 0;
  const url = await server((_request, response) => { requests++; response.end('unexpected'); });
  const error = Object.assign(new TypeError('reset'), { cause: { code: 'ECONNRESET' } });
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(error);
  await expect(new HttpFetcher('fixture', 2000).fetchText(url, { headers: { authorization: 'fixture-only' } })).rejects.toBe(error);
  expect(requests).toBe(0);
});


it.each(['python', 'curl'])('bounds the %s subprocess even without a parent abort timer', async transport => {
  const url = await server((_request, response) => {
    response.writeHead(200); response.write('partial');
  });
  const controller = new AbortController();
  controllers.push(controller);
  const fetch = transport === 'python' ? fetchWithPython : fetchWithCurl;
  await expect(fetch(url, new Headers({ 'user-agent': 'fixture' }), controller.signal, 100))
    .rejects.toMatchObject({ name: 'TimeoutError' });
  expect(controller.signal.aborted).toBe(false);
  // 100ms 预算覆盖连接建立；没连上就退出时不会有 HTTP response.close。
  await vi.waitFor(() => expect(sockets.size).toBe(0));
});

it('bounds Python before a connection exists without requiring a fictional response close', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devdocs-python-setup-')); directories.push(dir);
  const marker = join(dir, 'fixture.txt');
  vi.stubEnv('PYTHONPATH', fileURLToPath(new URL('./fixtures/python-before-connect', import.meta.url)));
  vi.stubEnv('PYTHONDONTWRITEBYTECODE', '1');
  vi.stubEnv('DEVDOCS_PYTHON_FIXTURE_MARKER', marker);
  let requests = 0;
  const url = await server((_request, response) => { requests++; response.end('unexpected'); });
  const controller = new AbortController(); controllers.push(controller);
  await expect(fetchWithPython(url, new Headers(), controller.signal, 100)).rejects.toMatchObject({ name: 'TimeoutError' });
  expect(await readFile(marker, 'utf8')).toBe('installed');
  expect(controller.signal.aborted).toBe(false);
  expect(requests).toBe(0);
  expect(sockets.size).toBe(0);
});

it('preserves an explicitly empty ordinary header on curl fallback', async () => {
  const url = await server((request, response) => response.end(
    Object.hasOwn(request.headers, 'x-fixture-empty') && request.headers['x-fixture-empty'] === '' ? 'empty' : 'absent'
  ));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('<title>Security Check</title>', {
    status: 503, headers: { server: 'myracloud' }
  }));
  await expect(new HttpFetcher('fixture', 2000).fetchText(url, { headers: { 'x-fixture-empty': '' } })).resolves.toBe('empty');
});
