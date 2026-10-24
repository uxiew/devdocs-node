import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { fixtureDoc, fixtureFetcher, quietLogger } from './helpers/crawl-fixture.js';

it('preserves the Node artifact layout and index format independently of the Ruby format', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-contract-'));
  try {
    const doc = fixtureDoc({ currentVersion: '1.0.0' });
    const report = await runDoc({ doc, writer: new FileArtifactWriter(dir), logger: quietLogger,
      fetcher: fixtureFetcher({ [doc.baseUrl]: '<article><h1>Fixture</h1><p>Body</p></article>' }) });
    expect(report.failureCount).toBe(0);
    expect((await readdir(path.join(dir, doc.id))).sort()).toEqual(['.snapshot.json', 'index.json', 'manifest.json', 'meta.json', 'pages']);
    expect((await readdir(path.join(dir, doc.id, 'pages'))).sort()).toEqual(['index.html', 'index.md', 'index.sections.json']);
    const read = (file: string) => readFile(path.join(dir, doc.id, file), 'utf8');
    expect(JSON.parse(await read('index.json'))).toEqual([{ name: 'Fixture', path: 'index' }]);
    expect(JSON.parse(await read('meta.json'))).toMatchObject({ slug: doc.id, release: '1.0.0', db_size: Buffer.byteLength(await read('pages/index.html')) });
    expect(JSON.parse(await read('pages/index.sections.json'))).toMatchObject({ structureVersion: 'v1', docId: doc.id, pagePath: 'index', sourceUrl: doc.baseUrl });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
