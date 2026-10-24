import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { RunReport } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { createDocRunSummary } from '../src/runtime/run-summary.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { fixtureDoc, fixtureFetcher, quietLogger } from './helpers/crawl-fixture.js';

let dir: string;
let report: RunReport;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-summary-integrity-'));
  const doc = fixtureDoc();
  report = await runDoc({ doc, fetcher: fixtureFetcher({ [doc.baseUrl]: '<article><h1>Fixture</h1></article>' }),
    writer: new FileArtifactWriter(dir), logger: quietLogger });
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

it.each([
  ['index.json', '{}'],
  ['index.json', '[{"name":"Fixture","path":42}]'],
  ['manifest.json', '{}'],
  ['meta.json', '{broken'],
  ['manifest.json', JSON.stringify({ id: 'other-run', name: 'Fixture', baseUrl: 'https://example.com/', generatedAt: '2026-01-01', pageCount: 2, entryCount: 1 })]
])('returns a failed diagnostic for invalid %s', async (name, content) => {
  await writeFile(path.join(dir, 'fixture', name), content);
  const summary = await createDocRunSummary(report, dir);
  expect(summary.ok).toBe(false);
  expect(summary.failures.at(-1)?.message).toContain('Unable to read summary artifacts');
});

it('does not label a quality failure as an overall success', async () => {
  expect(await createDocRunSummary(report, dir, { minPageCount: 2 }))
    .toMatchObject({ ok: false, failureCount: 0, validation: { ok: false } });
});
