import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { generateDocsManifest } from '../src/storage/docs-manifest.js';
import { HttpFetcher } from '../src/fetcher/http-fetcher.js';
import { ResilientFetcher } from '../src/fetcher/resilient-fetcher.js';
import { MemoryCacheStore } from '../src/fetcher/cache-store.js';
import { koaDefinition } from '../src/scrapers/koa.js';
import { manDefinition } from '../src/scrapers/man.js';
import { fixtureDoc, fixtureFetcher, memoryWriter, quietLogger } from './helpers/crawl-fixture.js';

const dirs: string[] = [];
const base = 'https://example.com/docs/';
const page = '<article><h1>Fixture</h1><p>Body</p></article>';
async function outputDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-known-defect-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

// 这些用例执行期望的正确行为，但当前已知失败。修复时必须移除 .fails，不能直接删除测试。
// 绿色仅表示缺陷仍可复现，不表示以下能力已经通过验收。见 docs/quality-baseline.md。
describe('KNOWN DEFECTS — deferred snapshot, version and transport work', () => {
  it.fails('K01: a replacement build removes pages absent from its new snapshot', async () => {
    const dir = await outputDir();
    const writer = new FileArtifactWriter(dir);
    const doc = fixtureDoc();
    await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({
      [base]: '<article><h1>Home</h1><a href="old.html">Old</a></article>',
      [base + 'old.html']: page
    }) });
    await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) });
    await expect(readFile(path.join(dir, 'fixture/pages/old.html'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.fails('K02: a failed replacement keeps the previous index unchanged', async () => {
    const dir = await outputDir();
    const writer = new FileArtifactWriter(dir);
    const doc = fixtureDoc();
    await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) });
    const indexPath = path.join(dir, 'fixture/index.json');
    const previous = await readFile(indexPath, 'utf8');
    await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({}) });
    expect(await readFile(indexPath, 'utf8')).toBe(previous);
  });

  it.fails('K03: direct manifest aggregation must not install a failed fresh build', async () => {
    const dir = await outputDir();
    await runDoc({ doc: fixtureDoc(), writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher: fixtureFetcher({}) });
    expect((await generateDocsManifest(dir)).docs).toEqual([]);
  });

  it.fails('K04: a pinned Koa source keeps its source release rather than npm latest', async () => {
    const dir = await outputDir();
    const pages = Object.fromEntries(koaDefinition.startUrls.map(url => [url, '<article class="markdown-body"><h1>Fixture</h1></article>']));
    pages['https://registry.npmjs.org/koa/latest'] = JSON.stringify({ version: '99.0.0' });
    await runDoc({ doc: koaDefinition, fetcher: fixtureFetcher(pages), writer: new FileArtifactWriter(dir), logger: quietLogger });
    const meta = JSON.parse(await readFile(path.join(dir, 'koa/meta.json'), 'utf8'));
    expect(meta.release).toBe('3.0.0');
  });

  it.fails('K05: interleaved man runs keep their category maps independent', async () => {
    const writer = memoryWriter();
    const fetcher = (group: string) => fixtureFetcher({
      [manDefinition.startUrls[0]]: `<h1>Index</h1><h2>${group}</h2><a href="man2/open.html">open</a>`,
      [manDefinition.baseUrl + 'man2/open.html']: '<h1>open</h1><p>Fixture</p>'
    });
    let ranB = false;
    await runDoc({ doc: { ...manDefinition, id: 'a' }, fetcher: fetcher('Group A'), writer, logger: quietLogger,
      async observer(event) {
        if (!ranB && event.type === 'page:written') {
          ranB = true;
          await runDoc({ doc: { ...manDefinition, id: 'b' }, fetcher: fetcher('Group B'), writer, logger: quietLogger });
        }
      }
    });
    expect(writer.indices.get('a')?.find(entry => entry.path === 'man2/open')?.type).toBe('Group A');
  });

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
