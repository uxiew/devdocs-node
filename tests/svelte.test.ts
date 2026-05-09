import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { svelteDefinition } from '../src/scrapers/svelte.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-svelte-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Svelte sidebar fixture。
 * @returns sidebar HTML。
 */
function createSvelteSidebar(): string {
  return [
    '<nav><ul class="sidebar">',
    '<li><h3>Introduction</h3><ul><li><a href="/docs/svelte/overview">Overview</a></li></ul></li>',
    '<li><h3>Runes</h3><ul><li><a href="/docs/svelte/$state">$state</a></li></ul></li>',
    '<li><h3>Template syntax</h3><ul><li><a href="/docs/svelte/basic-markup">Basic markup</a></li></ul></li>',
    '<li><h3>Reference</h3><ul><li><a href="/docs/svelte/svelte">svelte</a></li></ul></li>',
    '<li><h3>Ignored</h3><ul><li><a href="/docs/svelte/llms.txt">LLMs</a></li></ul></li>',
    '</ul></nav>'
  ].join('');
}

/**
 * @description 创建 Svelte fixture 页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @returns 完整 HTML。
 */
function createSveltePage(title: string, body: string): string {
  return [
    '<!doctype html><html><head>',
    `<title>${title} • Svelte Docs</title>`,
    '<meta name="description" content="Svelte fixture description.">',
    '</head><body><main>',
    createSvelteSidebar(),
    '<div class="page content"><div id="docs-content">',
    `<header><div class="breadcrumbs">Svelte / ${title}</div><h1>${title}</h1></header>`,
    '<aside class="on-this-page"><input><a href="#example">Example</a></aside>',
    body,
    '<p class="edit">Edit this page</p>',
    '<div class="controls">Next page</div>',
    '<button>Copy</button><script>window.__svelte = true</script>',
    '</div></div></main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('svelteDefinition', () => {
  it('should crawl Svelte sidebar docs, clean content and classify entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://svelte.dev/docs/svelte/overview',
        createSveltePage(
          'Overview',
          '<p>Start with <a href="/docs/svelte/$state#deep-state">state</a>.</p>'
        )
      ],
      [
        'https://svelte.dev/docs/svelte/$state',
        createSveltePage('$state', '<p>Deep state reference.</p>')
      ],
      [
        'https://svelte.dev/docs/svelte/basic-markup',
        createSveltePage(
          'Basic markup',
          [
            '<p>Template syntax.</p>',
            '<pre class="shiki"><code>',
            '<span class="line"><span>let count = 0;</span></span>',
            '<span class="twoslash-popup-container">popup</span>',
            '<span class="line"><span>count += 1;</span></span>',
            '</code></pre>'
          ].join('')
        )
      ],
      ['https://svelte.dev/docs/svelte/svelte', createSveltePage('svelte', '<p>Reference module.</p>')]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Svelte fixture 页面。
       * @param url 页面 URL。
       * @returns 页面 HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 返回 Svelte npm latest fixture。
       * @param url JSON URL。
       * @returns JSON 响应。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== 'https://registry.npmjs.org/svelte/latest') {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { version: '5.55.5' } as T;
      }
    };

    const report = await runDoc({
      doc: svelteDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const overviewPage = await readFile(path.join(outputDir, 'svelte', 'pages', 'overview.html'), 'utf8');
    const markupPage = await readFile(path.join(outputDir, 'svelte', 'pages', 'basic-markup.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'svelte', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'svelte', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://svelte.dev/docs/svelte/llms.txt');
    expect(overviewPage).toContain('href="$state.html#deep-state"');
    expect(overviewPage).not.toContain('breadcrumbs');
    expect(overviewPage).not.toContain('on-this-page');
    expect(overviewPage).not.toContain('Edit this page');
    expect(overviewPage).not.toContain('Next page');
    expect(overviewPage).not.toContain('<button>');
    expect(markupPage).toContain('data-language="typescript"');
    expect(markupPage).toContain('let count = 0;\ncount += 1;');
    expect(markupPage).not.toContain('twoslash-popup-container');
    expect(indexContent).toContain('"name": "Overview"');
    expect(indexContent).toContain('"type": "Introduction"');
    expect(indexContent).toContain('"name": "$state"');
    expect(indexContent).toContain('"type": "Runes"');
    expect(indexContent).toContain('"name": "Basic markup"');
    expect(indexContent).toContain('"type": "Template syntax"');
    expect(indexContent).toContain('"name": "svelte"');
    expect(indexContent).toContain('"type": "Reference"');
    expect(manifestContent).toContain('"version": "5.55.5"');
  });
});
