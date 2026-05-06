import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import { hydrateDocsWithManifest } from '../src/scrapers/hydrate-docs.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时目录。
 * @returns 临时目录路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-hydrate-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('hydrateDocsWithManifest', () => {
  it('should fill currentVersion from manifest when available', async () => {
    const outputDir = await createTempDir();
    const docId = 'babel';
    const manifestDir = path.join(outputDir, docId);
    await mkdir(manifestDir, { recursive: true });
    await writeFile(
      path.join(manifestDir, 'manifest.json'),
      JSON.stringify({
        id: docId,
        name: 'Babel',
        baseUrl: 'https://babeljs.io/docs/',
        version: '7.29.2',
        generatedAt: new Date().toISOString(),
        pageCount: 1,
        entryCount: 1
      }),
      'utf8'
    );

    const docs: DocDefinition[] = [
      {
        id: docId,
        name: 'Babel',
        baseUrl: 'https://babeljs.io/docs/',
        startUrls: ['https://babeljs.io/docs/'],
        transform: () => null
      }
    ];

    const hydrated = await hydrateDocsWithManifest(docs, outputDir);
    expect(hydrated[0]?.currentVersion).toBe('7.29.2');
  });
});
