import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const JQ_MANUAL_URL = 'https://jqlang.org/manual/v1.7/';
const JQ_RELEASE_URL = 'https://api.github.com/repos/jqlang/jq/releases/latest';
const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-jq-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('jqDefinition', () => {
  it('should crawl the single manual page and collect original section entries', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('jq');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('jq doc definition is not registered');
    }

    const manualHtml = [
      '<html><body><main>',
      '<h1>jq 1.7 Manual</h1>',
      '<section id="basic-filters">',
      '<h2>Basic filters</h2>',
      '<section id="identity"><h3>Identity: .</h3><p>The absolute simplest filter.</p></section>',
      '<section id="object-identifier-index"><h3>Object Identifier-Index: .foo</h3>',
      '<div><a data-toggle="collapse">Examples</a><div class="manual-example collapse"><pre><code>jq .foo</code></pre></div></div>',
      '</section>',
      '</section>',
      '<section id="builtin-operators-and-functions">',
      '<h2>Builtin operators and functions</h2>',
      '<section id="addition"><h3>Addition: +</h3><p>Add values.</p></section>',
      '</section>',
      '<a href="/manual/v1.7/dev/">ignored link</a>',
      '</main></body></html>'
    ].join('');
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 jq manual fixture。
       * @param url 请求 URL。
       * @returns fixture HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);

        if (url !== JQ_MANUAL_URL) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return manualHtml;
      },
      /**
       * @description 返回 jq release fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== JQ_RELEASE_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { tag_name: 'jq-1.7.1' } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'jq', 'index.json'), 'utf8')) as SearchEntry[];
    const page = await readFile(path.join(outputDir, 'jq', 'pages', 'index.html'), 'utf8');

    expect(report.pageCount).toBe(1);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toEqual([JQ_MANUAL_URL]);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Identity: .', path: 'identity', type: 'Basic filters' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Addition: +', path: 'addition', type: 'Builtin operators and functions' }));
    expect(entries).not.toContainEqual(expect.objectContaining({ path: 'index' }));
    expect(page).toContain('<h4>Examples</h4>');
    expect(page).toContain('jq .foo');
    expect(page).not.toContain('manual-example collapse');
  });
});
