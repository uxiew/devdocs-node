import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { gitDefinition } from '../src/scrapers/git.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-git-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Git topics dropdown fixture。
 * @returns topics HTML。
 */
function createGitTopics(): string {
  return [
    '<div id="topics-dropdown">',
    '<h3 class="setup">Setup and Config</h3>',
    '<ul><li><a href="/docs/git">git</a></li><li><a href="/docs/git-config">config</a></li></ul>',
    '<h3 class="snapshotting">Basic Snapshotting</h3>',
    '<ul>',
    '<li><a href="/docs/git-status">status</a></li>',
    '<li><a href="/docs/git-commit">commit</a></li>',
    '<li><a href="/docs/api-index">API index</a></li>',
    '<li><a href="/docs/git/fr">French</a></li>',
    '</ul>',
    '</div>'
  ].join('');
}

/**
 * @description 创建 Git docs fixture 页面。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createGitPage(body: string): string {
  return `<html><body><div id="content">${createGitTopics()}<div id="main">${body}</div></div></body></html>`;
}

/**
 * @description 创建最小 Git manpage fixture。
 * @param slug 页面 slug。
 * @returns 完整 HTML。
 */
function createMinimalGitPage(slug: string): string {
  return createGitPage(`<div class="sect1"><h2>NAME</h2><p>${slug} - generated fixture</p></div>`);
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('gitDefinition', () => {
  it('should crawl Git manpages, classify topics and clean manual HTML', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://git-scm.com/', '<html><body><span class="version">2.54.0</span></body></html>'],
      [
        'https://git-scm.com/docs/git',
        createGitPage(
          '<div class="sect1"><h2>NAME</h2><p>git - the stupid content tracker</p></div>'
        )
      ],
      [
        'https://git-scm.com/docs/git-status',
        createGitPage(
          [
            '<div class="sect1"><h2>NAME</h2><div class="paragraph"><p>git-status - Show status</p></div></div>',
            '<div class="sect1"><h2>SYNOPSIS</h2><pre>git status --short</pre></div>',
            '<p><em>status</em> reads <tt>HEAD</tt>.</p>',
            '<a href="/docs/git-commit">Commit</a>'
          ].join('')
        )
      ],
      [
        'https://git-scm.com/docs/git-commit',
        createGitPage(
          [
            '<div class="sect1"><h2>NAME</h2><p>git-commit - Record changes</p></div>',
            '<div class="sect1"><h2>EXAMPLES</h2><pre>$ git commit</pre></div>'
          ].join('')
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Git fixture 页面。
       * @param url 页面 URL。
       * @returns 页面 HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (html) {
          return html;
        }

        if (url.startsWith('https://git-scm.com/docs/')) {
          return createMinimalGitPage(new URL(url).pathname.split('/').pop() ?? 'git');
        }

        throw new Error(`Unexpected URL: ${url}`);
      },
      /**
       * @description Git scraper 不使用 JSON 获取。
       * @param url JSON URL。
       * @returns 永不返回。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc: gitDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'git', 'pages', 'git.html'), 'utf8');
    const statusPage = await readFile(path.join(outputDir, 'git', 'pages', 'git-status.html'), 'utf8');
    const commitPage = await readFile(path.join(outputDir, 'git', 'pages', 'git-commit.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'git', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'git', 'manifest.json'), 'utf8');

    expect(report.failureCount).toBe(0);
    expect(report.pageCount).toBeGreaterThan(20);
    expect(fetchedUrls).not.toContain('https://git-scm.com/docs/api-index');
    expect(fetchedUrls).not.toContain('https://git-scm.com/docs/git/fr');
    expect(rootPage).toContain('<h1>Git</h1>');
    expect(statusPage).toContain('<h2>Name</h2>');
    expect(statusPage).toContain('data-language="shell"');
    expect(statusPage).toContain('<code>status</code>');
    expect(statusPage).toContain('<code>HEAD</code>');
    expect(statusPage).toContain('href="git-commit.html"');
    expect(statusPage).not.toContain('class="paragraph"');
    expect(commitPage).toContain('data-language="shell-session"');
    expect(indexContent).toContain('"name": "git status"');
    expect(indexContent).toContain('"type": "Basic Snapshotting"');
    expect(manifestContent).toContain('"version": "2.54.0"');
  });
});
