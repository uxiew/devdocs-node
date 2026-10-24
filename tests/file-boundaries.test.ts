import { link, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { FileSystemCacheStore } from '../src/fetcher/cache-store.js';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';
import { LocalFileFetcher } from '../src/fetcher/local-file-fetcher.js';
import { readManifest } from '../src/storage/read-manifest.js';
import { generateDocsManifest, readDocMeta } from '../src/storage/docs-manifest.js';
import { writeRunDiagnostic } from '../src/storage/run-report.js';
import { createPageOutputArtifacts } from '../src/runtime/page-output.js';

let temp: string;
let root: string;
const baseUrl = 'https://example.com/docs/';
const page = { path: 'guide/start', title: 'Fixture', url: baseUrl, html: '<h1>Fixture</h1>', entries: [] };
const meta = { name: 'Fixture', slug: 'fixture', mtime: 1, db_size: 1 };
const manifest = { id: 'fixture', name: 'Fixture', baseUrl, generatedAt: '2026-01-01T00:00:00.000Z', pageCount: 1, entryCount: 0 };
beforeEach(async () => {
  temp = await mkdtemp(path.join(os.tmpdir(), 'devdocs-file-boundary-'));
  root = path.join(temp, 'root');
  await mkdir(root);
  await mkdir(path.join(temp, 'outside'));
  await writeFile(path.join(temp, 'outside/canary.html'), 'outside-canary');
});
afterEach(async () => { await rm(temp, { recursive: true, force: true }); });

describe('file output containment', () => {
  it.each(['../outside', '/absolute', 'C:\\outside', '..\\outside', '.', '', 'a/../b'])('rejects invalid document id %j', async docId => {
    const writer = new FileArtifactWriter(root);
    await expect(writer.writePage(docId, page)).rejects.toThrow();
    await expect(writer.writeIndex(docId, [])).rejects.toThrow();
    await expect(writer.writeManifest(docId, manifest)).rejects.toThrow();
    await expect(writer.writeMeta(docId, meta)).rejects.toThrow();
  });

  it.each(['../../../outside/canary', '../index', '/absolute', 'C:\\outside', '..\\outside', 'a/../b', '', '.'])('rejects invalid page path %j for all formats', async pagePath => {
    const writer = new FileArtifactWriter(root);
    const badPage = { ...page, path: pagePath };
    await expect(writer.writePage('fixture', badPage)).rejects.toThrow();
    await expect(writer.writeMarkdownPage('fixture', pagePath, 'fixture')).rejects.toThrow();
    await expect(writer.writeStructuredPage('fixture', createPageOutputArtifacts('fixture', badPage).structuredPage)).rejects.toThrow();
    expect(await readFile(path.join(temp, 'outside/canary.html'), 'utf8')).toBe('outside-canary');
  });

  it('rejects a document directory symlink before creating children outside the root', async () => {
    await symlink(path.join(temp, 'outside'), path.join(root, 'fixture'));
    await expect(new FileArtifactWriter(root).writePage('fixture', page)).rejects.toThrow(/symbolic link/i);
    await expect(readFile(path.join(temp, 'outside/pages/guide/start.html'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects intermediate and final symlinks including dangling links', async () => {
    const writer = new FileArtifactWriter(root);
    await mkdir(path.join(root, 'fixture/pages'), { recursive: true });
    await symlink(path.join(temp, 'outside'), path.join(root, 'fixture/pages/guide'));
    await expect(writer.writePage('fixture', page)).rejects.toThrow(/symbolic link/i);
    await symlink(path.join(temp, 'outside/canary.html'), path.join(root, 'fixture/pages/canary.html'));
    await expect(writer.writePage('fixture', { ...page, path: 'canary' })).rejects.toThrow(/symbolic link/i);
    await symlink(path.join(temp, 'outside/new.html'), path.join(root, 'fixture/pages/new.html'));
    await expect(writer.writePage('fixture', { ...page, path: 'new' })).rejects.toThrow(/symbolic link/i);
    expect(await readFile(path.join(temp, 'outside/canary.html'), 'utf8')).toBe('outside-canary');
  });

  it('does not modify an outside file through a hard link', async () => {
    await mkdir(path.join(root, 'fixture/pages'), { recursive: true });
    const target = path.join(root, 'fixture/pages/canary.html');
    await link(path.join(temp, 'outside/canary.html'), target);
    await new FileArtifactWriter(root).writePage('fixture', { ...page, path: 'canary' });
    expect(await readFile(path.join(temp, 'outside/canary.html'), 'utf8')).toBe('outside-canary');
    expect(await readFile(target, 'utf8')).toBe(page.html);
  });

  it('applies the same document boundary to failure diagnostics', async () => {
    await symlink(path.join(temp, 'outside'), path.join(root, 'fixture'));
    await expect(writeRunDiagnostic(root, 'run-report.json', {}, 'fixture')).rejects.toThrow(/symbolic link/i);
    expect(await readdir(path.join(temp, 'outside'))).toEqual(['canary.html']);
  });

  it('supports nested pages, versioned ids, repeated writes and a caller-selected root symlink', async () => {
    const alias = path.join(temp, 'alias');
    await symlink(root, alias);
    const writer = new FileArtifactWriter(alias);
    await writer.writePage('fixture~2', page);
    const target = await writer.writePage('fixture~2', { ...page, html: 'updated' });
    expect(await readFile(target, 'utf8')).toBe('updated');
  });
});

describe('local mirror containment', () => {
  it.each(['..%2foutside/canary.html', '..%5coutside%5ccanary.html', '%2foutside/canary.html'])('rejects encoded path separators %s', async target => {
    const fetcher = new LocalFileFetcher({ baseUrl, sourceDir: root });
    await expect(fetcher.fetchText(baseUrl + target)).rejects.toThrow(/path/i);
  });

  it('rejects both escaping and internal symlinks below the selected root', async () => {
    await writeFile(path.join(root, 'safe.html'), 'safe');
    await symlink(path.join(temp, 'outside'), path.join(root, 'escape'));
    await symlink(path.join(root, 'safe.html'), path.join(root, 'alias.html'));
    const fetcher = new LocalFileFetcher({ baseUrl, sourceDir: root });
    await expect(fetcher.fetchText(baseUrl + 'escape/canary.html')).rejects.toThrow(/symbolic link/i);
    await expect(fetcher.fetchText(baseUrl + 'alias.html')).rejects.toThrow(/symbolic link/i);
  });

  it('enforces URL path boundaries even without a trailing slash on baseUrl', async () => {
    await writeFile(path.join(root, 'evil.html'), 'must not read');
    const fetcher = new LocalFileFetcher({ baseUrl: 'https://example.com/docs', sourceDir: root });
    await expect(fetcher.fetchText('https://example.com/docsevil.html')).rejects.toThrow('outside local baseUrl');
  });

  it('reads encoded spaces and directory indexes using a selected root symlink', async () => {
    await mkdir(path.join(root, 'a b'));
    await writeFile(path.join(root, 'a b/index.html'), 'safe fixture');
    const alias = path.join(temp, 'alias');
    await symlink(root, alias);
    expect(await new LocalFileFetcher({ baseUrl, sourceDir: alias }).fetchText(baseUrl + 'a%20b/')).toBe('safe fixture');
  });
});

it('does not follow a cache-entry symlink for reads or writes', async () => {
  const key = 'GET:https://example.com/';
  const name = `${createHash('sha1').update(key).digest('hex')}.json`;
  await symlink(path.join(temp, 'outside/canary.html'), path.join(root, name));
  const cache = new FileSystemCacheStore(root);
  await expect(cache.get(key)).rejects.toThrow(/symbolic link/i);
  await expect(cache.set(key, { body: 'replacement', createdAt: 1 })).rejects.toThrow(/symbolic link/i);
  expect(await readFile(path.join(temp, 'outside/canary.html'), 'utf8')).toBe('outside-canary');
});

describe('metadata readers fail closed', () => {
  it.each(['{broken', 'null', '[]', '{}', '{"name":"Fixture","slug":42}'])('rejects corrupt metadata %s without replacing docs.json', async content => {
    await mkdir(path.join(root, 'fixture'));
    await writeFile(path.join(root, 'fixture/meta.json'), content);
    await writeFile(path.join(root, 'fixture/manifest.json'), content);
    await writeFile(path.join(root, 'docs.json'), 'previous');
    await expect(readDocMeta(root, 'fixture')).rejects.toThrow();
    await expect(readManifest(root, 'fixture')).rejects.toThrow();
    await expect(generateDocsManifest(root)).rejects.toThrow();
    expect(await readFile(path.join(root, 'docs.json'), 'utf8')).toBe('previous');
  });

  it('returns null only for missing metadata, not directories or invalid roots', async () => {
    expect(await readDocMeta(root, 'absent')).toBeNull();
    expect(await readManifest(root, 'absent')).toBeNull();
    await mkdir(path.join(root, 'fixture/meta.json'), { recursive: true });
    await expect(readDocMeta(root, 'fixture')).rejects.toThrow();
    await expect(generateDocsManifest(path.join(temp, 'outside/canary.html'))).rejects.toThrow();
  });

  it('does not follow metadata symlinks or accept an escaped manifest filename', async () => {
    await mkdir(path.join(root, 'fixture'));
    await writeFile(path.join(temp, 'outside/meta.json'), JSON.stringify(meta));
    await symlink(path.join(temp, 'outside/meta.json'), path.join(root, 'fixture/meta.json'));
    await expect(readDocMeta(root, 'fixture')).rejects.toThrow(/symbolic link/i);
    await expect(readManifest(root, '../outside')).rejects.toThrow(/path/i);
    await expect(generateDocsManifest(root, '../outside/catalog.json')).rejects.toThrow();
  });
});
