import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { axiosDefinition } from '../src/scrapers/axios.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-axios-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Axios docs fixture 页面。
 * @param title 页面标题。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createAxiosPage(title: string, body: string): string {
  return `<html><body><main><div class="body"><h1>${title}</h1>${body}</div></main></body></html>`;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('axiosDefinition', () => {
  it('should crawl Axios docs, replace root page and clean examples', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://api.github.com/repos/axios/axios/releases/latest', JSON.stringify({ tag_name: 'v1.15.0' })],
      [
        'https://axios-http.com/docs/index',
        createAxiosPage(
          'Index',
          '<a href="/docs/intro">Intro</a><a href="/docs/api_intro">API</a><a href="/docs/sponsor">Sponsor</a>'
        )
      ],
      [
        'https://axios-http.com/docs/intro',
        createAxiosPage(
          'Introduction',
          '<div class="links">links</div><pre class="lang-js">axios.get("/user")</pre><a href="/docs/index">Home</a>'
        )
      ],
      [
        'https://axios-http.com/docs/api_intro',
        createAxiosPage('Axios API', '<div class="sponsors_container">sponsors</div>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Axios fixture 页面。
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
       * @description 返回 GitHub release fixture。
       * @param url JSON URL。
       * @returns JSON 数据。
       */
      async fetchJson<T>(url: string): Promise<T> {
        fetchedUrls.push(url);
        const json = htmlByUrl.get(url);

        if (!json) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return JSON.parse(json) as T;
      }
    };

    const report = await runDoc({
      doc: axiosDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const indexPage = await readFile(path.join(outputDir, 'axios', 'pages', 'index.html'), 'utf8');
    const introPage = await readFile(path.join(outputDir, 'axios', 'pages', 'intro.html'), 'utf8');
    const apiPage = await readFile(path.join(outputDir, 'axios', 'pages', 'api_intro.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'axios', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'axios', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://axios-http.com/docs/sponsor');
    expect(indexPage).toContain('Promise based HTTP client');
    expect(introPage).toContain('data-language="js"');
    expect(introPage).not.toContain('class="links"');
    expect(introPage).toContain('href="index.html"');
    expect(apiPage).not.toContain('sponsors_container');
    expect(indexContent).toContain('"name": "Introduction"');
    expect(indexContent).toContain('"type": "axios"');
    expect(manifestContent).toContain('"version": "1.15.0"');
  });
});
