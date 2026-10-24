import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { fixtureDoc, fixtureFetcher, memoryWriter, quietLogger } from './helpers/crawl-fixture.js';

const base = 'https://example.com/docs/';
const page = (links: string[] = []) => `<article><h1>Fixture</h1>${links.map(link => `<a href="${link}">${link}</a>`).join('')}</article>`;

afterEach(() => vi.useRealTimers());

describe('dynamic crawl concurrency', () => {
  it.each([1, 2, 4])('uses all %i slots after a single entry discovers eight pages', async (limit) => {
    vi.useFakeTimers();
    const children = Array.from({ length: 8 }, (_, index) => `${index}.html`);
    const delegate = fixtureFetcher(Object.fromEntries([
      [base, page(children)],
      ...children.map(child => [base + child, page()])
    ]));
    let active = 0;
    let peak = 0;
    const task = runDoc({
      doc: fixtureDoc(),
      fetcher: {
        ...delegate,
        async fetchText(url) {
          active += 1;
          peak = Math.max(peak, active);
          try {
            await new Promise(resolve => setTimeout(resolve, 10));
            return await delegate.fetchText(url);
          } finally {
            active -= 1;
          }
        }
      },
      writer: memoryWriter(),
      logger: quietLogger,
      maxConcurrency: limit
    });
    await vi.runAllTimersAsync();
    const report = await task;
    expect(peak).toBe(limit);
    expect(active).toBe(0);
    expect(report).toMatchObject({ pageCount: 9, visitedCount: 9, discoveredCount: 8, failureCount: 0 });
  });

  it('waits for in-flight discovery and refills slots after failures and temporary queue exhaustion', async () => {
    vi.useFakeTimers();
    const pages = fixtureFetcher({
      [base]: page(['slow.html', 'bad.html']),
      [base + 'slow.html']: page(['late-a.html', 'late-b.html', 'late-a.html']),
      [base + 'late-a.html']: page(['slow.html']),
      [base + 'late-b.html']: page()
    });
    const calls: string[] = [];
    let active = 0;
    let latePeak = 0;
    const task = runDoc({
      doc: fixtureDoc(),
      fetcher: {
        ...pages,
        async fetchText(url) {
          calls.push(url);
          active += 1;
          if (url.includes('late-')) latePeak = Math.max(latePeak, active);
          try {
            await new Promise(resolve => setTimeout(resolve, url.endsWith('slow.html') ? 50 : 10));
            return await pages.fetchText(url);
          } finally { active -= 1; }
        }
      },
      writer: memoryWriter(), logger: quietLogger, maxConcurrency: 4
    });
    await vi.runAllTimersAsync();
    expect(await task).toMatchObject({ pageCount: 4, visitedCount: 5, failureCount: 1 });
    expect(latePeak).toBe(2);
    expect(new Set(calls).size).toBe(calls.length);
    expect(active).toBe(0);
  });

  it('handles empty and duplicate initial queues', async () => {
    const fetcher = fixtureFetcher({ [base]: page() });
    expect(await runDoc({ doc: fixtureDoc({ startUrls: [] }), fetcher, writer: memoryWriter(), logger: quietLogger }))
      .toMatchObject({ visitedCount: 0, pageCount: 0 });
    expect(await runDoc({ doc: fixtureDoc({ startUrls: [base, base] }), fetcher, writer: memoryWriter(), logger: quietLogger }))
      .toMatchObject({ visitedCount: 1, pageCount: 1 });
  });
});

it.each([0, -1, 1.5, NaN, Infinity])('rejects invalid concurrency %s before fetching', async (maxConcurrency) => {
  const fetcher = fixtureFetcher({});
  await expect(runDoc({ doc: fixtureDoc(), fetcher, writer: memoryWriter(), logger: quietLogger, maxConcurrency }))
    .rejects.toThrow('maxConcurrency must be a positive integer');
});

it('drains in-flight work before surfacing a fatal observer error', async () => {
  vi.useFakeTimers();
  const fetcher = fixtureFetcher({ [base + 'slow.html']: page() });
  let slowFinished = false;
  const task = runDoc({
    doc: fixtureDoc({ startUrls: [base + 'bad.html', base + 'slow.html'] }),
    fetcher: {
      ...fetcher,
      async fetchText(url) {
        await new Promise(resolve => setTimeout(resolve, url.includes('slow') ? 50 : 10));
        if (url.includes('slow')) slowFinished = true;
        return fetcher.fetchText(url);
      }
    },
    writer: memoryWriter(), logger: quietLogger, maxConcurrency: 2,
    observer(event) { if (event.type === 'fetch:error') throw new Error('observer failed'); }
  });
  const assertion = expect(task).rejects.toThrow('observer failed');
  await vi.runAllTimersAsync();
  await assertion;
  expect(slowFinished).toBe(true);
});

it('does not lose a fatal rejection when another page settles in the same turn', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let waiting = 0;
  const task = runDoc({
    doc: fixtureDoc({ startUrls: [base + 'skip.html', base + 'bad.html'], processResponse: () => false }),
    fetcher: {
      ...fixtureFetcher({}),
      async fetchText(url) {
        if (url.includes('skip')) return page();
        // 让成功任务先进入 observer，再同时释放成功和失败任务。
        for (let index = 0; index < 10; index++) await Promise.resolve();
        throw new Error('page failure');
      }
    },
    writer: memoryWriter(), logger: quietLogger, maxConcurrency: 2,
    async observer(event) {
      if (event.type !== 'page:skipped' && event.type !== 'fetch:error') return;
      waiting++;
      if (waiting === 2) release();
      await gate;
      if (event.type === 'fetch:error') throw new Error('fatal observer failure');
    }
  });
  await expect(task).rejects.toThrow('fatal observer failure');
});
