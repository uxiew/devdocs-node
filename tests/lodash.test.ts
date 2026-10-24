import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { lodashDefinition } from '../src/scrapers/lodash.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-lodash-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

describe('lodashDefinition', () => {
  it('should build the single page docs, clean examples and index toc entries', async () => {
    const outputDir = await createTempDir();
    const html = [
      '<html>',
      '  <head><title>Lodash Documentation</title></head>',
      '  <body>',
      '    <select id="version"><option selected>4.18.1</option></select>',
      '    <div class="doc-container">',
      '      <div><div>',
      '        <div class="toc-container">',
      '          <section>',
      '            <h2>Array</h2>',
      '            <a href="#chunk">_.chunk</a>',
      '            <a href="#compact">_.compact</a>',
      '          </section>',
      '          <section>',
      '            <h2>Collection</h2>',
      '            <a href="#forEach">_.each -&gt; forEach</a>',
      '          </section>',
      '          <section>',
      '            <h2>Object</h2>',
      '            <a href="#assign">_.assign</a>',
      '          </section>',
      '        </div>',
      '        <h2><code>“Array” Methods</code></h2>',
      '        <h3 id="chunk"><code>_.chunk(array, [size=1])</code></h3>',
      '        <p><a href="#chunk">source</a> <a href="#chunk">npm package</a></p>',
      '        <div class="highlight"><p>Highlight wrapper should be unwrapped.</p></div>',
      [
        '        <pre class="highlight" style="color:red">',
        "          <div>_.<span>chunk</span>([&nbsp;'a',&nbsp;'b' ], 2);</div>",
        "          <div>// =&gt; [['a'], ['b']]</div>",
        '        </pre>'
      ].join(''),
      '      </div></div>',
      '    </div>',
      '  </body>',
      '</html>'
    ].join('');
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);

        if (url === 'https://lodash.com/docs/' || url === 'https://lodash.com/docs/4.18.1/') {
          return html;
        }

        throw new Error(`Unexpected URL: ${url}`);
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: lodashDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const page = await readFile(path.join(outputDir, 'lodash', 'pages', 'index.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'lodash', 'index.json'), 'utf8');
    const manifestContent = await readFile(
      path.join(outputDir, 'lodash', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(1);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).toContain('https://lodash.com/docs/4.18.1/');
    expect(fetchedUrls).not.toContain('https://lodash.com/docs/');
    expect(page).toContain('data-language="javascript"');
    expect(page).toContain('_.chunk');
    expect(page).toContain('_heading-links');
    expect(page).not.toContain('class="highlight"');
    expect(page).not.toContain('<code>_.chunk');
    expect(JSON.parse(indexContent)).toHaveLength(5);
    expect(indexContent).toContain('"name": "lodash"');
    expect(indexContent).toContain('"name": "_.chunk"');
    expect(indexContent).toContain('"path": "index#chunk"');
    expect(indexContent).toContain('"type": "Array"');
    expect(indexContent).toContain('"name": "_.each"');
    expect(indexContent).toContain('"type": "Collection"');
    expect(indexContent).toContain('"type": "Object"');
    expect(manifestContent).toContain('"version": "4.18.1"');
  });
});
