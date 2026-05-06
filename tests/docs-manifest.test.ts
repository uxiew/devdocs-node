import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition, Fetcher } from '../src/domain/contracts.js';
import { createGenericHtmlTransform } from '../src/pipeline/generic-html-transform.js';
import { createVersionedDoc } from '../src/scrapers/versioned-doc.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { generateDocsManifest } from '../src/storage/docs-manifest.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-docs-manifest-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('generateDocsManifest', () => {
  it('should aggregate installed doc meta files into docs.json', async () => {
    const outputDir = await createTempDir();
    const fetcher: Fetcher = {
      async fetchText(): Promise<string> {
        return '<article><h1>Fixture</h1><p>Hello</p></article>';
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };
    const doc: DocDefinition = {
      id: 'fixture-doc',
      name: 'Fixture Doc',
      type: 'simple',
      alias: 'fd',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/guide.html'],
      currentVersion: '1.2.3',
      attribution: 'Fixture License',
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const result = await generateDocsManifest(outputDir);
    const docsJson = await readFile(path.join(outputDir, 'docs.json'), 'utf8');

    expect(result.docs).toHaveLength(1);
    expect(result.docs[0]).toMatchObject({
      name: 'Fixture Doc',
      slug: 'fixture-doc',
      type: 'simple',
      release: '1.2.3',
      alias: 'fd',
      attribution: 'Fixture License'
    });
    expect(docsJson).toContain('"slug": "fixture-doc"');
    expect(docsJson).toContain('"alias": "fd"');
    expect(docsJson).toContain('Fixture License');
  });

  it('should preserve versioned doc metadata in docs.json', async () => {
    const outputDir = await createTempDir();
    const fetcher: Fetcher = {
      async fetchText(): Promise<string> {
        return '<article><h1>React</h1><p>Hello</p></article>';
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };
    const baseDoc: DocDefinition = {
      id: 'react',
      name: 'React',
      type: 'react',
      slug: 'react',
      baseUrl: 'https://react.dev/',
      startUrls: ['https://react.dev/reference/react'],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };
    const doc = createVersionedDoc(baseDoc, {
      version: '18',
      release: '18.3.1',
      currentVersion: '18.3.1',
      baseUrl: 'https://18.react.dev/',
      startUrls: ['https://18.react.dev/reference/react']
    });

    await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const result = await generateDocsManifest(outputDir);

    expect(result.docs[0]).toMatchObject({
      slug: 'react~18',
      type: 'react',
      version: '18',
      release: '18.3.1'
    });
  });
});
