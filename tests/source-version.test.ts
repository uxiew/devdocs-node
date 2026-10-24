import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { koaDefinition } from '../src/scrapers/koa.js';
import { fixtureDoc, fixtureFetcher, quietLogger } from './helpers/crawl-fixture.js';
import { checkUpdates } from '../src/updates/check-updates.js';
import { hydrateDocsWithManifest } from '../src/scrapers/hydrate-docs.js';
import { createVersionedDoc } from '../src/scrapers/versioned-doc.js';
const dirs: string[] = [];
async function outputDir() { const dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-source-version-')); dirs.push(dir); return dir; }
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });
  it('K04: a pinned Koa source keeps its source release rather than npm latest', async () => {
    const dir = await outputDir();
    const pages = Object.fromEntries(koaDefinition.startUrls.map(url => [url, '<article class="markdown-body"><h1>Fixture</h1></article>']));
    pages['https://registry.npmjs.org/koa/latest'] = JSON.stringify({ version: '99.0.0' });
    await runDoc({ doc: koaDefinition, fetcher: fixtureFetcher(pages), writer: new FileArtifactWriter(dir), logger: quietLogger });
    const meta = JSON.parse(await readFile(path.join(dir, 'koa/meta.json'), 'utf8'));
    expect(meta.release).toBe('3.0.0');
  });


it('builds a configured source without calling either latest callback', async () => {
  const dir = await outputDir();
  const latest = vi.fn(async (): Promise<string> => { throw new Error('latest unavailable'); });
  const doc = fixtureDoc({ sourceVersion: '1.2.3', currentVersion: '0.0.0', resolveLatestVersion: latest, resolveVersion: latest });
  await runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher: fixtureFetcher({ [doc.baseUrl]: '<article><h1>Source</h1></article>' }) });
  expect(latest).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(path.join(dir, 'fixture/manifest.json'), 'utf8')))
    .toMatchObject({ version: '1.2.3', sourceVersion: '1.2.3', sourceVersionOrigin: 'configured' });
});

it('keeps observed source version, installed version and latest independent', async () => {
  const dir = await outputDir();
  const latest = vi.fn(async () => '99.0.0');
  const doc = fixtureDoc({ currentVersion: '1.0.0', release: '1.0.0',
    resolveSourceVersion: async () => '2.0.0', resolveLatestVersion: latest });
  const fetcher = fixtureFetcher({ [doc.baseUrl]: '<article><h1>Source</h1></article>' });
  await runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher });
  expect(latest).not.toHaveBeenCalled();
  const [installed] = await hydrateDocsWithManifest([doc], dir);
  expect(installed.currentVersion).toBe('2.0.0');
  expect((await checkUpdates([installed], fetcher)).results[0])
    .toMatchObject({ currentVersion: '2.0.0', latestVersion: '99.0.0', status: 'Outdated major version' });
  expect(latest).toHaveBeenCalledTimes(1);
  expect(JSON.parse(await readFile(path.join(dir, 'fixture/manifest.json'), 'utf8')))
    .toMatchObject({ sourceVersion: '2.0.0', sourceVersionOrigin: 'observed' });
});

it('does not fill an unknown source version with the latest release', async () => {
  const dir = await outputDir();
  const latest = vi.fn(async () => '99.0.0');
  const doc = fixtureDoc({ resolveLatestVersion: latest });
  await runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher: fixtureFetcher({ [doc.baseUrl]: '<article><h1>Source</h1></article>' }) });
  const manifest = JSON.parse(await readFile(path.join(dir, 'fixture/manifest.json'), 'utf8'));
  expect(manifest.sourceVersionOrigin).toBe('unknown');
  expect(manifest).not.toHaveProperty('version');
  expect(latest).not.toHaveBeenCalled();
});

it('does not hydrate from a legacy manifest whose version may have been overwritten by latest', async () => {
  const dir = await outputDir();
  await mkdir(path.join(dir, 'fixture'));
  await writeFile(path.join(dir, 'fixture/manifest.json'), JSON.stringify({ id: 'fixture', name: 'Fixture', baseUrl: 'https://example.com/',
    version: '99.0.0', generatedAt: '2026-01-01', pageCount: 1, entryCount: 1 }));
  expect((await hydrateDocsWithManifest([fixtureDoc({ currentVersion: '1.0.0' })], dir))[0].currentVersion).toBe('1.0.0');
});

it('retains the old resolver signature for definitions with no explicit version roles', async () => {
  const dir = await outputDir();
  const doc = fixtureDoc({ resolveVersion: async () => '4.0.0' });
  await runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher: fixtureFetcher({ [doc.baseUrl]: '<article><h1>Legacy</h1></article>' }) });
  expect(JSON.parse(await readFile(path.join(dir, 'fixture/manifest.json'), 'utf8')))
    .toMatchObject({ version: '4.0.0', sourceVersionOrigin: 'legacy-resolver' });
});

it('pins a versioned variant source while allowing a separate latest query', async () => {
  const latest = vi.fn(async () => '99.0.0');
  const source = vi.fn(async () => '20.0.0');
  const variant = createVersionedDoc(fixtureDoc({ currentVersion: '20.0.0', resolveSourceVersion: source, resolveVersion: latest }),
    { version: '18', release: '18.3.1' });
  expect(variant.sourceVersion).toBe('18.3.1');
  expect(variant.currentVersion).toBe('18.3.1');
  expect((await checkUpdates([variant], fixtureFetcher({}))).results[0].latestVersion).toBe('99.0.0');
  expect(source).not.toHaveBeenCalled();
});

it('does not inherit an unrelated source release or resolver into an unpinned variant', async () => {
  const dir = await outputDir();
  const resolve = vi.fn(async () => '20.0.0');
  const base = fixtureDoc({ sourceVersion: '20.0.0', release: '20.0.0', currentVersion: '20.0.0',
    resolveSourceVersion: resolve, resolveVersion: resolve });
  const variant = createVersionedDoc(base, { version: '18', baseUrl: 'https://example.com/v18/', startUrls: ['https://example.com/v18/'] });
  await runDoc({ doc: variant, writer: new FileArtifactWriter(dir), logger: quietLogger,
    fetcher: fixtureFetcher({ [variant.baseUrl]: '<article><h1>Unpinned</h1></article>' }) });
  const manifest = JSON.parse(await readFile(path.join(dir, variant.id, 'manifest.json'), 'utf8'));
  expect(manifest.sourceVersionOrigin).toBe('unknown');
  expect(manifest).not.toHaveProperty('sourceVersion');
  expect(resolve).not.toHaveBeenCalled();
});
