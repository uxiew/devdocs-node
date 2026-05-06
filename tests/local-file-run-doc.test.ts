import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import { LocalFileFetcher } from '../src/fetcher/local-file-fetcher.js';
import { createCleanLocalUrlsFilter } from '../src/html-core/local-urls.js';
import { createGenericHtmlTransform } from '../src/pipeline/generic-html-transform.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时目录。
 * @returns 临时目录路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-local-run-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('runDoc with LocalFileFetcher', () => {
  it('should crawl local mirrored docs while keeping URL-based discovery', async () => {
    const sourceDir = await createTempDir();
    const outputDir = await createTempDir();
    await mkdir(path.join(sourceDir, 'guide'), { recursive: true });
    await writeFile(
      path.join(sourceDir, 'index.html'),
      [
        '<article>',
        '  <h1>Home</h1>',
        '  <p>Intro</p>',
        '  <a href="http://localhost/docs/guide/">Guide</a>',
        '  <img src="http://localhost/docs/logo.png" />',
        '</article>'
      ].join(''),
      'utf8'
    );
    await writeFile(
      path.join(sourceDir, 'guide', 'index.html'),
      '<article><h1>Guide</h1><p>Details</p></article>',
      'utf8'
    );

    const doc: DocDefinition = {
      id: 'local-doc',
      name: 'Local Doc',
      baseUrl: 'http://localhost/docs/',
      startUrls: ['http://localhost/docs/'],
      htmlFilters: [createCleanLocalUrlsFilter()],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    const report = await runDoc({
      doc,
      fetcher: new LocalFileFetcher({
        baseUrl: doc.baseUrl,
        sourceDir
      }),
      writer: new FileArtifactWriter(outputDir)
    });

    expect(report.pageCount).toBe(2);
    expect(report.failureCount).toBe(0);

    const homeHtml = await readFile(
      path.join(outputDir, 'local-doc', 'pages', 'index.html'),
      'utf8'
    );
    const guideHtml = await readFile(
      path.join(outputDir, 'local-doc', 'pages', 'guide.html'),
      'utf8'
    );

    expect(homeHtml).not.toContain('<img');
    expect(homeHtml).toContain('<span>Guide</span>');
    expect(guideHtml).toContain('Guide');
  });
});
