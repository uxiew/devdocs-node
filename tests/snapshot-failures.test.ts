import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type * as Fs from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { createDocRunSummary } from '../src/runtime/run-summary.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { generateDocsManifest } from '../src/storage/docs-manifest.js';
import { fixtureDoc, fixtureFetcher, quietLogger } from './helpers/crawl-fixture.js';

const fault = vi.hoisted(() => ({ promotion: false, restoration: false }));
vi.mock('node:fs/promises', async importOriginal => {
  const actual = await importOriginal<typeof Fs>();
  return { ...actual, rename: async (from: string, to: string) => {
    if (fault.promotion && from.endsWith('/candidate/fixture')) throw new Error('synthetic promotion failure');
    if (fault.restoration && from.endsWith('/previous/fixture')) throw new Error('synthetic restoration failure');
    return actual.rename(from, to);
  } };
});
let dir: string;
const doc = fixtureDoc();
const oldPage = '<article><h1>Old</h1></article>';
const newPage = '<article><h1>New</h1></article>';
const build = (html: string) => runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger, fetcher: fixtureFetcher({ [doc.baseUrl]: html }) });
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-snapshot-fault-'));
  await build(oldPage);
});
afterEach(async () => {
  fault.promotion = false;
  fault.restoration = false;
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe('snapshot failure boundaries', () => {
  it.each(['writeIndex', 'writeManifest', 'writeMeta'] as const)('retains the previous snapshot when %s fails', async method => {
    const previous = await readFile(path.join(dir, 'fixture/.snapshot.json'), 'utf8');
    vi.spyOn(FileArtifactWriter.prototype, method).mockRejectedValueOnce(new Error('synthetic write failure'));
    await expect(build(newPage)).rejects.toThrow('synthetic write failure');
    expect(await readFile(path.join(dir, 'fixture/.snapshot.json'), 'utf8')).toBe(previous);
    expect((await generateDocsManifest(dir)).docs).toHaveLength(1);
  });

  it('discards all candidate formats when the second page format fails', async () => {
    vi.spyOn(FileArtifactWriter.prototype, 'writeMarkdownPage').mockRejectedValueOnce(new Error('synthetic markdown failure'));
    const report = await build(newPage);
    expect(report).toMatchObject({ failureCount: 1, build: { status: 'discarded' }, outputPaths: [] });
    expect(await readFile(path.join(dir, 'fixture/pages/index.html'), 'utf8')).toContain('Old');
  });

  it('restores the previous directory after a promotion rename fails', async () => {
    fault.promotion = true;
    await expect(build(newPage)).rejects.toThrow('synthetic promotion failure');
    expect(await readFile(path.join(dir, 'fixture/pages/index.html'), 'utf8')).toContain('Old');
    expect((await generateDocsManifest(dir)).docs).toHaveLength(1);
  });

  it('retains backup data and locks if rollback itself cannot restore the previous directory', async () => {
    fault.promotion = true;
    fault.restoration = true;
    await expect(build(newPage)).rejects.toThrow('Snapshot recovery required');
    const attempts = path.join(dir, '.builds/attempts/fixture');
    let recovered = false;
    for (const id of await readdir(attempts)) {
      const journal = JSON.parse(await readFile(path.join(attempts, id, 'journal.json'), 'utf8'));
      if (journal.status !== 'recovery_required') continue;
      recovered = true;
      expect(await readFile(path.join(attempts, id, 'previous/fixture/pages/index.html'), 'utf8')).toContain('Old');
    }
    expect(recovered).toBe(true);
    expect(await readdir(path.join(dir, '.builds/locks'))).toEqual(expect.arrayContaining(['catalog', 'doc-fixture']));
  });

  it('rejects tampering without overwriting the last generated catalog', async () => {
    const catalog = await generateDocsManifest(dir);
    const previous = await readFile(catalog.path, 'utf8');
    await writeFile(path.join(dir, 'fixture/pages/index.html'), 'tampered');
    await expect(generateDocsManifest(dir)).rejects.toThrow('Snapshot checksum mismatch');
    expect(await readFile(catalog.path, 'utf8')).toBe(previous);
  });

  it('does not summarize a newer build as the older run when their page counts match', async () => {
    const old = await build(oldPage);
    await build(newPage);
    expect(await createDocRunSummary(old, dir)).toMatchObject({ ok: false });
  });
});
