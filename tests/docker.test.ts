import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { dockerDefinition } from '../src/scrapers/docker.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-docker-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Docker 当前站点形态 fixture 页面。
 * @param title 页面标题。
 * @param body article 主体。
 * @param links sidebar/nav 链接。
 * @returns 完整 HTML。
 */
function createDockerPage(title: string, body: string, links: string[]): string {
  return [
    '<html><head><meta name="description" content="Docker docs"></head><body>',
    '<main><aside>',
    links.map((href) => `<a href="${href}">${href}</a>`).join(''),
    '</aside><article class="prose" data-pagefind-body>',
    '<nav id="breadcrumbs"><a href="/">Home</a></nav>',
    '<div class="flex"><h1>', title, '</h1><div class="md-dropdown"><button>Copy as Markdown</button></div></div>',
    body,
    '</article></main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('dockerDefinition', () => {
  it('should crawl Docker docs, keep scoped paths and clean current HTML', async () => {
    const outputDir = await createTempDir();
    const commonLinks = [
      '/get-started/docker-overview/',
      '/engine/security/rootless/',
      '/engine/api/v1.44/',
      '/engine/api/latest/',
      '/engine/reference/api/',
      '/engine/userguide/networking/get-started-overlay/',
      '/compose/install/',
      '/reference/cli/docker/container/run/',
      '/reference/cli/docker/compose/up/',
      '/guides/java/',
      '/glossary/'
    ];
    const htmlByUrl = new Map<string, string>([
      [
        'https://docs.docker.com/engine/release-notes/',
        '<html><body><article><h1>Docker Engine version 29 release notes</h1><h2 class="scroll-mt-20"><a>29.4.3</a></h2></article></body></html>'
      ],
      [
        'https://docs.docker.com/get-started/',
        createDockerPage('Get started', '<p>Start here.</p>', commonLinks)
      ],
      [
        'https://docs.docker.com/engine/',
        createDockerPage('Docker Engine', '<p>Engine root.</p>', commonLinks)
      ],
      [
        'https://docs.docker.com/compose/',
        createDockerPage('Docker Compose', '<p>Compose root.</p>', commonLinks)
      ],
      [
        'https://docs.docker.com/reference/cli/docker/',
        createDockerPage('docker', '<p>CLI root.</p>', commonLinks)
      ],
      [
        'https://docs.docker.com/get-started/docker-overview/',
        createDockerPage('What is Docker?', '<p>Overview.</p>', commonLinks)
      ],
      [
        'https://docs.docker.com/engine/security/rootless/',
        createDockerPage(
          'Rootless mode',
          [
            '<blockquote class="admonition admonition-note not-prose"><div class="admonition-header"><span class="admonition-icon"><svg></svg></span><span class="admonition-title">Note</span></div><div class="admonition-content"><p>Use carefully.</p></div></blockquote>',
            '<div class="group"><button title="copy">copy</button><div class="highlight"><pre class="chroma"><code class="language-console" data-lang="console"><span class="line"><span class="cl">docker info</span></span></code></pre></div></div>',
            '<p><a href="/compose/install/">Compose install</a></p>'
          ].join(''),
          commonLinks
        )
      ],
      [
        'https://docs.docker.com/compose/install/',
        createDockerPage('Install Docker Compose', '<h2 id="install">Install</h2>', commonLinks)
      ],
      [
        'https://docs.docker.com/reference/cli/docker/container/run/',
        createDockerPage('docker container run', '<h2 id="description">Description</h2>', commonLinks)
      ],
      [
        'https://docs.docker.com/reference/cli/docker/compose/up/',
        createDockerPage('docker compose up', '<h2 id="description">Description</h2>', commonLinks)
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Docker fixture 页面。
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
       * @description Docker fixture 不需要 JSON 请求。
       * @param url JSON URL。
       * @returns 永不返回。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc: dockerDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const enginePage = await readFile(path.join(outputDir, 'docker', 'pages', 'engine.html'), 'utf8');
    const rootlessPage = await readFile(path.join(outputDir, 'docker', 'pages', 'engine', 'security', 'rootless.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'docker', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'docker', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(9);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.docker.com/engine/api/v1.44/');
    expect(fetchedUrls).not.toContain('https://docs.docker.com/engine/api/latest/');
    expect(fetchedUrls).not.toContain('https://docs.docker.com/engine/reference/api/');
    expect(fetchedUrls).not.toContain('https://docs.docker.com/engine/userguide/networking/get-started-overlay/');
    expect(fetchedUrls).not.toContain('https://docs.docker.com/guides/java/');
    expect(fetchedUrls).not.toContain('https://docs.docker.com/glossary/');
    expect(enginePage).not.toContain('breadcrumbs');
    expect(rootlessPage).not.toContain('title="copy"');
    expect(rootlessPage).not.toContain('<svg');
    expect(rootlessPage).toContain('data-language="console"');
    expect(rootlessPage).toContain('href="../../compose/install.html"');
    expect(indexContent).toContain('"name": "Engine"');
    expect(indexContent).toContain('"type": "Engine"');
    expect(indexContent).toContain('"type": "Engine: Security"');
    expect(indexContent).toContain('"type": "Compose: CLI"');
    expect(manifestContent).toContain('"version": "29.4.3"');
  });

  it('should keep current Docker paths instead of applying stale legacy redirects', () => {
    expect(dockerDefinition.canonicalizeUrl?.('https://docs.docker.com/engine/swarm/networking/')).toBe(
      'https://docs.docker.com/engine/swarm/networking/'
    );
    expect(dockerDefinition.shouldVisit?.('https://docs.docker.com/engine/reference/api/')).toBe(false);
    expect(dockerDefinition.shouldVisit?.('https://docs.docker.com/engine/api/latest/')).toBe(false);
  });
});
