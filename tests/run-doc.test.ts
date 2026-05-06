import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocDefinition, Fetcher } from '../src/domain/contracts.js';
import { createGenericHtmlTransform } from '../src/pipeline/generic-html-transform.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录绝对路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('runDoc', () => {
  it('should write page, index and manifest artifacts', async () => {
    const outputDir = await createTempDir();

    const fetcher: Fetcher = {
      /**
       * @description 返回固定 HTML，用于测试运行时闭环。
       * @returns 固定 HTML 字符串。
       */
      async fetchText(): Promise<string> {
        return [
          '<html>',
          '  <head><meta name="description" content="Babel docs"></head>',
          '  <body>',
          '    <article class="page">',
          '      <h1>Getting Started</h1>',
          '      <p>Hello DevDocs Node</p>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('');
      },
      /**
       * @description 测试场景下无需 JSON 获取。
       * @returns 抛出未实现错误。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const doc: DocDefinition = {
      id: 'fixture-doc',
      name: 'Fixture Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/getting-started.html'],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1',
        descriptionSelector: 'meta[name="description"]',
        stripAttributes: ['class'],
        defaultType: 'Guide'
      })
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const pagePath = path.join(
      outputDir,
      'fixture-doc',
      'pages',
      'getting-started.html'
    );
    const indexPath = path.join(outputDir, 'fixture-doc', 'index.json');
    const manifestPath = path.join(outputDir, 'fixture-doc', 'manifest.json');
    const metaPath = path.join(outputDir, 'fixture-doc', 'meta.json');
    const markdownPath = path.join(
      outputDir,
      'fixture-doc',
      'pages',
      'getting-started.md'
    );
    const sectionsPath = path.join(
      outputDir,
      'fixture-doc',
      'pages',
      'getting-started.sections.json'
    );

    expect(report.pageCount).toBe(1);
    expect(report.failureCount).toBe(0);
    expect(await readFile(pagePath, 'utf8')).toContain('Getting Started');
    expect(await readFile(indexPath, 'utf8')).toContain('"path": "getting-started"');
    expect(await readFile(manifestPath, 'utf8')).toContain('"id": "fixture-doc"');
    expect(await readFile(metaPath, 'utf8')).toContain('"slug": "fixture-doc"');
    expect(await readFile(markdownPath, 'utf8')).toContain('# Getting Started');
    expect(await readFile(markdownPath, 'utf8')).toContain('Hello DevDocs Node');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"sections"');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"chunks"');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"docId": "fixture-doc"');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"pageTitle": "Getting Started"');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"sourceUrl": "https://example.com/docs/getting-started.html"');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"structureVersion": "v1"');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"sectionCount": 1');
    expect(await readFile(sectionsPath, 'utf8')).toContain('"estimatedTokens"');
  });

  it('should honor structured chunk options when writing sections artifact', async () => {
    const outputDir = await createTempDir();

    const fetcher: Fetcher = {
      async fetchText(): Promise<string> {
        return [
          '<html>',
          '  <body>',
          '    <article>',
          '      <h1>Guide</h1>',
          '      <p>First paragraph with several words.</p>',
          '      <p>Second paragraph with several words.</p>',
          '      <p>Third paragraph with several words.</p>',
          '    </article>',
          '  </body>',
          '</html>'
        ].join('');
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('Not implemented in test.');
      }
    };

    const doc: DocDefinition = {
      id: 'chunked-doc',
      name: 'Chunked Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/guide.html'],
      transform: createGenericHtmlTransform({
        containerSelector: 'article',
        titleSelector: 'article h1'
      })
    };

    await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir),
      structured: {
        maxChars: 500,
        maxParagraphs: 2
      }
    });

    const sectionsPath = path.join(
      outputDir,
      'chunked-doc',
      'pages',
      'guide.sections.json'
    );
    const structured = JSON.parse(await readFile(sectionsPath, 'utf8')) as {
      chunkCount: number;
      chunks: Array<{ path: string; hasHeadingContext: boolean }>;
    };

    expect(structured.chunkCount).toBeGreaterThan(1);
    expect(structured.chunks[1]?.path).toContain('::chunk-2');
    expect(structured.chunks[1]?.hasHeadingContext).toBe(true);
  });
});
