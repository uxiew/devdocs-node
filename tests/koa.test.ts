import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { koaDefinition } from '../src/scrapers/koa.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-koa-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 GitHub Markdown body fixture。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createKoaPage(body: string): string {
  return `<html><body><article class="markdown-body">${body}</article></body></html>`;
}

/**
 * @description 创建当前 GitHub Markdown heading DOM，id 位于相邻 anchor 而非 heading。
 * @param level 标题等级。
 * @param text 标题文本。
 * @param fragment GitHub 生成的 hash 片段。
 * @returns GitHub Markdown heading HTML。
 */
function createGithubHeading(level: number, text: string, fragment: string): string {
  return [
    '<div class="markdown-heading">',
    `<h${level} class="heading-element">${text}</h${level}>`,
    `<a id="user-content-${fragment}" class="anchor" href="#${fragment}">#</a>`,
    '</div>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('koaDefinition', () => {
  it('should crawl GitHub Markdown docs, fix homepage and collect API entries', async () => {
    const outputDir = await createTempDir();
    const baseUrl = 'https://github.com/koajs/koa/blob/v3.0.0/docs/';
    const htmlByUrl = new Map<string, string>([
      ['https://registry.npmjs.org/koa/latest', JSON.stringify({ version: '3.0.0' })],
      [
        `${baseUrl}api/index.md`,
        createKoaPage(
          [
            '<h1>Koa</h1>',
            createGithubHeading(2, 'Application', 'application'),
            createGithubHeading(2, 'app.context', 'appcontext'),
            createGithubHeading(3, 'app.listen(...)', 'applisten'),
            '<a href="../error-handling.md">Error Handling</a>',
            '<a href="context.md">Context</a>'
          ].join('')
        )
      ],
      [
        `${baseUrl}api/context.md`,
        createKoaPage(`<h1>Context</h1>${createGithubHeading(2, 'ctx.throw(msg)', 'ctxthrowmsg')}`)
      ],
      [
        `${baseUrl}api/request.md`,
        createKoaPage('<h1>Request</h1><h2 id="request-header">request.header</h2>')
      ],
      [
        `${baseUrl}api/response.md`,
        createKoaPage('<h1>Response</h1><h2 id="response-status">response.status</h2>')
      ],
      [
        `${baseUrl}error-handling.md`,
        createKoaPage('<h1>Error Handling</h1><pre data-language="shell">node app.js</pre>')
      ],
      [`${baseUrl}faq.md`, createKoaPage('<h1>FAQ</h1>')],
      [`${baseUrl}guide.md`, createKoaPage('<h1>Guide</h1>')],
      [`${baseUrl}koa-vs-express.md`, createKoaPage('<h1>Koa vs Express</h1>')],
      [`${baseUrl}migration.md`, createKoaPage('<h1>Migration</h1>')],
      [`${baseUrl}troubleshooting.md`, createKoaPage('<h1>Troubleshooting</h1>')]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 Koa fixture 页面。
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
       * @description 返回 Koa npm latest fixture。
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
      doc: koaDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const indexPage = await readFile(path.join(outputDir, 'koa', 'pages', 'api', 'index.html'), 'utf8');
    const errorPage = await readFile(path.join(outputDir, 'koa', 'pages', 'error-handling.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'koa', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'koa', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(10);
    expect(report.failureCount).toBe(0);
    expect(indexPage).toContain('<h1>Koa</h1>');
    expect(indexPage).toContain('href="../error-handling.html"');
    expect(errorPage).toContain('data-language="bash"');
    expect(indexContent).toContain('"name": "app.context"');
    expect(indexContent).toContain('"name": "app.listen()"');
    expect(indexContent).toContain('"name": "ctx.throw()"');
    expect(indexContent).toContain('"type": "Context"');
    expect(indexContent).toContain('"type": "Guides"');
    expect(manifestContent).toContain('"version": "3.0.0"');
    expect(fetchedUrls).toContain(`${baseUrl}api/index.md`);
  });
});
