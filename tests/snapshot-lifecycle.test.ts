import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { generateDocsManifest } from '../src/storage/docs-manifest.js';
import { fixtureDoc, fixtureFetcher, quietLogger } from './helpers/crawl-fixture.js';
const dirs: string[] = [];
const base = 'https://example.com/docs/';
const page = '<article><h1>Fixture</h1><p>Body</p></article>';
async function outputDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-snapshot-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });
describe('snapshot lifecycle', () => {
  it('K01: a replacement build removes pages absent from its new snapshot', async () => {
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

  it('K02: a failed replacement keeps the previous index unchanged', async () => {
    const dir = await outputDir();
    const writer = new FileArtifactWriter(dir);
    const doc = fixtureDoc();
    await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) });
    const indexPath = path.join(dir, 'fixture/index.json');
    const previous = await readFile(indexPath, 'utf8');
    await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({}) });
    expect(await readFile(indexPath, 'utf8')).toBe(previous);
  });

  it('K03: direct manifest aggregation must not install a failed fresh build', async () => {
    const dir = await outputDir();
    await runDoc({ doc: fixtureDoc(), writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher: fixtureFetcher({}) });
    expect((await generateDocsManifest(dir)).docs).toEqual([]);
  });

});

it('preserves an old snapshot when configured quality checks reject a new attempt', async () => {
  const dir = await outputDir();
  const writer = new FileArtifactWriter(dir);
  const doc = fixtureDoc();
  const old = await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) });
  const before = await readFile(path.join(dir, 'fixture/.snapshot.json'), 'utf8');
  const rejected = await runDoc({ doc: { ...doc, runExpectations: { minPageCount: 2 } },
    writer, logger: quietLogger, validateExpectations: true,
    fetcher: fixtureFetcher({ [base]: '<article><h1>Rejected</h1></article>' }) });
  expect(rejected.build?.status).toBe('discarded');
  expect(rejected.outputPaths).toEqual([]);
  expect(await readFile(path.join(dir, 'fixture/.snapshot.json'), 'utf8')).toBe(before);
  expect(old.build?.status).toBe('committed');
  expect((await generateDocsManifest(dir)).docs).toHaveLength(1);
});

it('does not silently replace an existing catalog when legacy directories are unverified', async () => {
  const dir = await outputDir();
  const writer = new FileArtifactWriter(dir);
  await writer.writeMeta('legacy', { name: 'Legacy', slug: 'legacy', mtime: 1, db_size: 1 });
  const before = await readFile(path.join(dir, 'legacy/meta.json'), 'utf8');
  await writeFile(path.join(dir, 'docs.json'), 'previous catalog');
  await expect(generateDocsManifest(dir)).rejects.toThrow('Unverified legacy documentation');
  expect(await readFile(path.join(dir, 'docs.json'), 'utf8')).toBe('previous catalog');
  expect(await readFile(path.join(dir, 'legacy/meta.json'), 'utf8')).toBe(before);
});

it('allows simultaneous different documents but rejects competing builds of the same document', async () => {
  const dir = await outputDir();
  const writer = new FileArtifactWriter(dir);
  let started!: () => void;
  let release!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const doc = fixtureDoc();
  const running = runDoc({ doc, writer, logger: quietLogger, fetcher: {
    ...fixtureFetcher({}), async fetchText() { started(); await gate; return page; }
  } });
  await ready;
  try {
    await expect(runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) })).rejects.toThrow('Snapshot lock busy');
    const other = await runDoc({ doc: fixtureDoc({ id: 'other' }), writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) });
    expect(other.build?.status).toBe('committed');
  } finally { release(); }
  expect((await running).build?.status).toBe('committed');
  expect((await generateDocsManifest(dir)).docs).toHaveLength(2);
});

it('rejects duplicate output page paths instead of publishing a mixed page set', async () => {
  const dir = await outputDir();
  const doc = fixtureDoc({ startUrls: [base + 'a', base + 'b'], transform: context => ({
    page: { path: 'same', title: 'Fixture', html: context.html, url: context.url, entries: [] }
  }) });
  await expect(runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger,
    fetcher: fixtureFetcher({ [base + 'a']: page, [base + 'b']: page }) })).rejects.toThrow('Snapshot page set mismatch');
  expect((await generateDocsManifest(dir)).docs).toEqual([]);
});

it('preserves overridden methods on legacy FileArtifactWriter subclasses', async () => {
  class CustomWriter extends FileArtifactWriter {
    calls = 0;
    override async writePage(...args: Parameters<FileArtifactWriter['writePage']>): Promise<string> {
      this.calls++;
      return super.writePage(...args);
    }
  }
  const dir = await outputDir();
  const writer = new CustomWriter(dir);
  const report = await runDoc({ doc: fixtureDoc(), writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: page }) });
  expect(writer.calls).toBe(1);
  expect(report.build).toBeUndefined();
});

it('reports actual staged paths to observers but keeps published output paths in the final report', async () => {
  const dir = await outputDir();
  const writer = new FileArtifactWriter(dir);
  const doc = fixtureDoc();
  await runDoc({ doc, writer, logger: quietLogger, fetcher: fixtureFetcher({ [base]: '<article><h1>Old</h1></article>' }) });
  let observed = '';
  const report = await runDoc({ doc, writer, logger: quietLogger,
    fetcher: fixtureFetcher({ [base]: '<article><h1>New</h1></article>' }),
    async observer(event) {
      if (event.type !== 'page:written') return;
      observed = await readFile(event.outputPaths[0], 'utf8');
      expect(await readFile(path.join(dir, 'fixture/pages/index.html'), 'utf8')).toContain('Old');
    }
  });
  expect(observed).toContain('New');
  expect(report.outputPaths.every(target => target.startsWith(path.join(dir, 'fixture') + path.sep))).toBe(true);
  expect(await readFile(report.outputPaths[0], 'utf8')).toContain('New');
});
