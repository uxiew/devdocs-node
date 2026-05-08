import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { pythonDefinition } from '../src/scrapers/python.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-python-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 构造 Python 文档导航。
 * @returns 导航 HTML。
 */
function createPythonNav(): string {
  return [
    '<p>',
    '  <a href="/3.14/library/functions.html">Builtins</a>',
    '  <a href="/3.14/library/asyncio.html">asyncio</a>',
    '  <a href="/3.14/reference/lexical_analysis.html">Lexical</a>',
    '  <a href="/3.14/glossary.html">Glossary</a>',
    '  <a href="/3.14/download.html">Download</a>',
    '  <a href="/3.14/whatsnew/3.14.html">What is new</a>',
    '  <a href="/3.14/contents.html">Contents</a>',
    '  <a href="/3.14/search.html">Search</a>',
    '</p>'
  ].join('');
}

/**
 * @description 构造 Python/Sphinx 页面。
 * @param title 页面标题。
 * @param body 页面主体。
 * @param up 上级导航文本。
 * @returns 完整 HTML。
 */
function createPythonPage(title: string, body: string, up = ''): string {
  return [
    '<html><head><title>3.14.5rc1 Documentation</title></head><body>',
    '<div class="related">',
    up ? `<a accesskey="U">${up}</a>` : '',
    '</div>',
    '<div class="body">',
    createPythonNav(),
    '<section id="page-section">',
    `  <h1>${title}¶<a class="headerlink" href="#">#</a></h1>`,
    body,
    '</section>',
    '</div>',
    '</body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

describe('pythonDefinition', () => {
  it('should crawl Sphinx pages, clean markup and collect Python entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://docs.python.org/3.14/',
        [
          '<html><head><title>3.14.5rc1 Documentation</title></head><body>',
          '<div class="body">',
          '<h1>Python 3.14.5rc1 documentation</h1>',
          createPythonNav(),
          '</div>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://docs.python.org/3.14/library/functions.html',
        createPythonPage(
          'Built-in Functions',
          [
            '<div class="highlight-python3 notranslate"><pre><span>abs(-1)</span></pre></div>',
            '<dl class="py function"><dt id="abs">abs(number, /)¶</dt><dd>Return absolute.</dd></dl>',
            '<p><span class="pre">inline_code</span></p>'
          ].join(''),
          'The Python Standard Library'
        )
      ],
      [
        'https://docs.python.org/3.14/library/asyncio.html',
        createPythonPage(
          'asyncio — Asynchronous I/O',
          [
            '<section id="running-an-asyncio-program">',
            '<h2>Running an asyncio Program¶<a class="headerlink" href="#">#</a></h2>',
            '</section>',
            '<dl class="py class"><dt id="asyncio.Runner">asyncio.Runner¶</dt></dl>'
          ].join(''),
          'Networking and Interprocess Communication'
        )
      ],
      [
        'https://docs.python.org/3.14/reference/lexical_analysis.html',
        createPythonPage(
          '2. Lexical analysis',
          '<section id="line-structure"><h2>2.1. Line structure¶</h2></section>',
          'The Python Language Reference'
        )
      ],
      [
        'https://docs.python.org/3.14/glossary.html',
        createPythonPage(
          'Glossary',
          '<dl class="glossary"><dt id="term-iterator">iterator¶</dt><dd>Iterator term.</dd></dl>'
        )
      ],
      [
        'https://docs.python.org/3.14/download.html',
        createPythonPage(
          'Download',
          [
            '<a href="/3.14/archives/python-3.14-docs-html.zip">ZIP archive</a>',
            '<a href="/3.14/archives/">Archive index</a>',
            '<a href="/3.14/_downloads/example.py">Source download</a>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: pythonDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'python', 'pages', 'index.html'), 'utf8');
    const functionsPage = await readFile(
      path.join(outputDir, 'python', 'pages', 'library', 'functions.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'python', 'index.json'), 'utf8');
    const manifestContent = await readFile(
      path.join(outputDir, 'python', 'manifest.json'),
      'utf8'
    );

    expect(report.pageCount).toBe(6);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.python.org/3.14/whatsnew/3.14.html');
    expect(fetchedUrls).not.toContain('https://docs.python.org/3.14/contents.html');
    expect(fetchedUrls).not.toContain('https://docs.python.org/3.14/search.html');
    expect(fetchedUrls).not.toContain(
      'https://docs.python.org/3.14/archives/python-3.14-docs-html.zip'
    );
    expect(fetchedUrls).not.toContain('https://docs.python.org/3.14/archives/');
    expect(fetchedUrls).not.toContain('https://docs.python.org/3.14/_downloads/example.py');
    expect(rootPage).toContain('<h1>Python</h1>');
    expect(functionsPage).toContain('data-language="python"');
    expect(functionsPage).not.toContain('headerlink');
    expect(functionsPage).toContain('inline_code');
    expect(indexContent).toContain('"name": "Python"');
    expect(indexContent).toContain('"name": "Functions"');
    expect(indexContent).toContain('"name": "abs()"');
    expect(indexContent).toContain('"name": "Running an asyncio Program (asyncio)"');
    expect(indexContent).toContain('"name": "2.1. Line structure"');
    expect(indexContent).toContain('"name": "iterator"');
    expect(manifestContent).toContain('"version": "3.14.5rc1"');
  });
});
