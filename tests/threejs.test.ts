import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { threeJsDefinition } from '../src/scrapers/threejs.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-threejs-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Three.js docs index fixture。
 * @returns HTML 字符串。
 */
function createThreeJsDocsIndex(): string {
  return [
    '<!doctype html><html><body><div id="content">',
    '<h2>Core</h2><h3>Core</h3><ul><li><a href="Object3D.html">Object3D</a></li></ul>',
    '<h2>Math</h2><h3>Vectors</h3><ul><li><a href="Vector3.html">Vector3</a></li></ul>',
    '<a href="prettify.js">ignored</a>',
    '</div></body></html>'
  ].join('');
}

/**
 * @description 创建 Three.js API 页面 fixture。
 * @param name API 名称。
 * @param body 页面主体。
 * @returns HTML 字符串。
 */
function createThreeJsApiPage(name: string, body: string): string {
  return [
    '<!doctype html><html><head><title>',
    name,
    '</title><style>.x{}</style></head><body>',
    '<script>window.__three = true</script>',
    `<h1 translate="no">${name}</h1>`,
    body,
    '</body></html>'
  ].join('');
}

/**
 * @description 创建 Three.js manual 页面 fixture。
 * @returns HTML 字符串。
 */
function createThreeJsManualPage(): string {
  return [
    '<!doctype html><html><body><div class="container">',
    '<div class="lesson-title"><h1>Creating a scene</h1></div>',
    '<div class="lesson"><div class="lesson-main">',
    '<p>Use `renderer` and [link:https://example.com live example]. See [page:Vector3 vectors].</p>',
    '<h2>Before we start</h2>',
    '<pre class="prettyprint lang-js" translate="no">const scene = new THREE.Scene();</pre>',
    '</div></div></div><script src="lesson.js"></script></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('threeJsDefinition', () => {
  it('should crawl Three.js docs/manual indexes, clean tokens and collect member entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://threejs.org/docs/index.html', createThreeJsDocsIndex()],
      [
        'https://threejs.org/docs/pages/Object3D.html',
        createThreeJsApiPage(
          'Object3D',
          [
            '<h2>Properties</h2>',
            '<h3 id="position">.<a href="#position">position</a><span> : <a href="Vector3.html#x">Vector3</a></span></h3>',
            '<h2>Methods</h2>',
            '<h3 id="add">.<a href="#add">add</a><span>( object : <a href="Object3D.html">Object3D</a> ) : Object3D</span></h3>'
          ].join('')
        )
      ],
      [
        'https://threejs.org/docs/pages/Vector3.html',
        createThreeJsApiPage(
          'Vector3',
          '<h2>Methods</h2><h3 id="add">[method:this add] ( v : Vector3 )</h3>'
        )
      ],
      [
        'https://threejs.org/manual/list.json',
        JSON.stringify({ en: { 'Getting Started': { 'Creating a Scene': 'en/creating-a-scene' } } })
      ],
      ['https://threejs.org/manual/en/creating-a-scene.html', createThreeJsManualPage()]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Three.js fixture 页面或 JSON。
       * @param url 页面 URL。
       * @returns 页面文本。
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
       * @description 返回 three npm latest fixture。
       * @param url JSON URL。
       * @returns JSON 响应。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== 'https://registry.npmjs.org/three/latest') {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { version: '0.184.0' } as T;
      }
    };

    const report = await runDoc({
      doc: threeJsDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const objectPage = await readFile(path.join(outputDir, 'threejs', 'pages', 'api', 'Object3D.html'), 'utf8');
    const vectorPage = await readFile(path.join(outputDir, 'threejs', 'pages', 'api', 'Vector3.html'), 'utf8');
    const manualPage = await readFile(
      path.join(outputDir, 'threejs', 'pages', 'manual', 'en', 'creating-a-scene.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'threejs', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'threejs', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://threejs.org/docs/pages/prettify.js');
    expect(objectPage).toContain('href="Vector3.html#x"');
    expect(objectPage).not.toContain('<script>');
    expect(vectorPage).toContain('<code>this.add( v : Vector3 )</code>');
    expect(manualPage).toContain('<code>renderer</code>');
    expect(manualPage).toContain('href="https://example.com"');
    expect(manualPage).toContain('href="../../api/Vector3.html"');
    expect(manualPage).toContain('data-language="javascript"');
    expect(indexContent).toContain('"name": "Object3D"');
    expect(indexContent).toContain('"type": "Core"');
    expect(indexContent).toContain('"name": "position : Vector3"');
    expect(indexContent).toContain('"name": "Vector3"');
    expect(indexContent).toContain('"type": "Vectors"');
    expect(indexContent).toContain('"name": "Creating a scene"');
    expect(indexContent).toContain('"type": "Getting Started"');
    expect(indexContent).toContain('"name": "Before we start"');
    expect(manifestContent).toContain('"version": "184"');
  });
});
