import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];
const TREE_URL = 'https://api.github.com/repos/toss/es-toolkit/git/trees/v1.45.1?recursive=1';
const RAW_BASE_URL = 'https://raw.githubusercontent.com/toss/es-toolkit/v1.45.1/docs/';

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-es-toolkit-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('esToolkitDefinition', () => {
  it('should build pages from the original docs/reference markdown layout', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('es-toolkit');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('es-toolkit doc definition is not registered');
    }

    const htmlByUrl = new Map<string, string>([
      [
        TREE_URL,
        JSON.stringify({
          tree: [
            { path: 'docs/intro.md', type: 'blob' },
            { path: 'docs/reference/array/chunk.md', type: 'blob' },
            { path: 'docs/reference/compat/predicate/isNil.md', type: 'blob' },
            { path: 'docs/ko/reference/array/chunk.md', type: 'blob' }
          ]
        })
      ],
      [
        `${RAW_BASE_URL}intro.md`,
        [
          '# About es-toolkit',
          '',
          'See [reference](./reference/array/chunk.md).',
          '',
          '```typescript',
          'chunk([1, 2], 1)',
          '```'
        ].join('\n')
      ],
      [
        `${RAW_BASE_URL}reference/array/chunk.md`,
        [
          '# chunk',
          '',
          'Split arrays.',
          '',
          '### Signature',
          '',
          '```typescript',
          'chunk([1, 2, 3], 2)',
          '```'
        ].join('\n')
      ],
      [
        `${RAW_BASE_URL}reference/compat/predicate/isNil.md`,
        ['# isNil', '', 'Check nil values.'].join('\n')
      ]
    ]);
    const fetcher: Fetcher = {
      /**
       * @description 返回 es-toolkit fixture。
       * @param url 请求 URL。
       * @returns fixture 文本。
       */
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 当前测试不需要 JSON。
       * @returns 永不返回。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('Unexpected JSON fetch');
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'es-toolkit', 'index.json'), 'utf8')) as SearchEntry[];
    const chunkPage = await readFile(path.join(outputDir, 'es-toolkit', 'pages', 'array', 'chunk.html'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'chunk', path: 'array/chunk', type: 'Array' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'isNil', path: 'compat/predicate/isNil', type: '\u2063Compat Predicate' }));
    expect(chunkPage).toContain('<h4 id="signature">Signature</h4>');
    expect(chunkPage).toContain('data-language="typescript"');
    expect(chunkPage).not.toContain('<a href=');
  });
});
