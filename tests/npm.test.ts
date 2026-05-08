import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { npmDefinition } from '../src/scrapers/npm.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-npm-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 npm docs fixture 页面。
 * @param title 页面标题。
 * @param type 面包屑类型。
 * @param body 主体 HTML。
 * @returns 完整 HTML。
 */
function createNpmPage(title: string, type: string, body: string): string {
  return [
    '<html><body><main>',
    `<nav aria-label="Breadcrumbs"><ol><li>${type}</li></ol></nav>`,
    `<h1>${title}</h1>`,
    body,
    '</main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('npmDefinition', () => {
  it('should crawl npm docs, apply duplicate URL fixes and collect settings entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://api.github.com/repos/npm/cli/releases/latest', JSON.stringify({ tag_name: 'v10.2.5' })],
      [
        'https://docs.npmjs.com/',
        createNpmPage(
          'npm Docs',
          'Home',
          [
            '<a href="/cli/install">install</a>',
            '<a href="/files/package.json">package.json</a>',
            '<a href="/cli/config">config</a>',
            '<a href="/enterprise/security">enterprise</a>',
            '<a href="/organizations/">organizations</a>'
          ].join('')
        )
      ],
      [
        'https://docs.npmjs.com/cli/v10/commands/npm-install',
        createNpmPage('install', 'CLI Commands', '<p>Install packages.</p>')
      ],
      [
        'https://docs.npmjs.com/cli/v10/configuring-npm/package-json',
        createNpmPage('package.json', 'Configuring npm', '<h3 id="scripts">scripts</h3>')
      ],
      [
        'https://docs.npmjs.com/cli/v10/commands/npm-config',
        createNpmPage(
          'config',
          'CLI Commands',
          '<details>hidden</details><pre><span class="token-line">npm config get registry</span></pre><h4 id="registry">registry</h4>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 npm docs fixture 页面。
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
      doc: npmDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'npm', 'pages', 'index.html'), 'utf8');
    const configPage = await readFile(path.join(outputDir, 'npm', 'pages', 'cli', 'v10', 'commands', 'npm-config.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'npm', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'npm', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.npmjs.com/enterprise/security');
    expect(fetchedUrls).not.toContain('https://docs.npmjs.com/organizations/');
    expect(rootPage).toContain('href="cli/v10/configuring-npm/package-json.html"');
    expect(configPage).not.toContain('<details');
    expect(configPage).toContain('data-language="javascript"');
    expect(indexContent).toContain('"name": "scripts"');
    expect(indexContent).toContain('"type": "Package.json Settings"');
    expect(indexContent).toContain('"name": "registry"');
    expect(indexContent).toContain('"type": "Config Settings"');
    expect(manifestContent).toContain('"version": "10.2.5"');
  });
});
