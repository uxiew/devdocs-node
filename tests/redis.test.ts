import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { redisDefinition } from '../src/scrapers/redis.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-redis-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Redis 命令页元数据。
 * @param title 命令标题。
 * @param group 命令分组。
 * @param description 命令描述。
 * @param syntax 命令语法。
 * @returns JSON 字符串。
 */
function createRedisMetadata(title: string, group: string, description: string, syntax: string): string {
  return JSON.stringify({ title, group, description, syntax_fmt: syntax });
}

/**
 * @description 创建 Redis 命令详情 fixture 页面。
 * @param title 命令标题。
 * @param group 命令分组。
 * @param description 命令描述。
 * @param syntax 命令语法。
 * @param extraBody 额外主体 HTML。
 * @returns 完整 HTML。
 */
function createRedisCommandPage(
  title: string,
  group: string,
  description: string,
  syntax: string,
  extraBody: string
): string {
  const metadata = createRedisMetadata(title, group, description, syntax);

  return [
    '<!doctype html><html><head>',
    `<title>${title} | Redis</title><script type="application/json" data-ai-metadata>${metadata}</script>`,
    '</head><body><main class="docs">',
    '<nav>Navigation</nav><aside>On this page</aside>',
    `<div hidden data-redis-metadata="page">${metadata}</div>`,
    '<section class="prose">',
    `<h1 class="command-name">${title}</h1>`,
    '<div class="tab-nav">Syntax tabs</div>',
    `<pre class="command-syntax"><code>${syntax}</code></pre>`,
    `<p class="lead" style="color:red">${description}</p>`,
    '<a class="anchor-link" href="#examples">#</a>',
    '<form class="redis-cli">SET key value\nGET key</form>',
    '<div class="highlight"><pre tabindex="0"><code class="language-python" data-lang="python">r.get("key")</code></pre></div>',
    extraBody,
    '<form id="page-feedback">Feedback</form>',
    '<script>window.copy = true</script>',
    '</section></main></body></html>'
  ].join('');
}

/**
 * @description 创建 Redis 命令列表 fixture 页面。
 * @returns 完整 HTML。
 */
function createRedisRootPage(): string {
  return [
    '<!doctype html><html><body><main><section class="prose"><h1>Redis commands</h1>',
    '<div id="commands-grid">',
    '<article data-group=""><h2>Redis 8.6 commands</h2><a href="/docs/latest/commands/redis-8-6-commands/">old version</a></article>',
    '<article data-group="string"><h2>GET</h2><p>Returns a value.</p><a href="/docs/latest/commands/get/">Learn more</a></article>',
    '<article data-group="hash"><h2>HSET</h2><p>Sets fields.</p><a href="/docs/latest/commands/hset/">Learn more</a></article>',
    '</div></section></main></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('redisDefinition', () => {
  it('should crawl Redis command grid, clean command pages and classify groups', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      ['https://redis.io/docs/latest/commands/', createRedisRootPage()],
      [
        'https://redis.io/docs/latest/commands/get/',
        createRedisCommandPage(
          'GET',
          'string',
          'Returns the string value of a key.',
          'GET key',
          '<p>See <a href="/docs/latest/commands/hset/">HSET</a>.</p>'
        )
      ],
      [
        'https://redis.io/docs/latest/commands/hset/',
        createRedisCommandPage('HSET', 'hash', 'Sets field values.', 'HSET key field value', '')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Redis fixture 页面。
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
       * @description 返回 Redis release fixture。
       * @param url JSON URL。
       * @returns JSON 响应。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== 'https://api.github.com/repos/redis/redis/releases/latest') {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { tag_name: '8.6.3' } as T;
      }
    };

    const report = await runDoc({
      doc: redisDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const rootPage = await readFile(path.join(outputDir, 'redis', 'pages', 'index.html'), 'utf8');
    const getPage = await readFile(path.join(outputDir, 'redis', 'pages', 'get.html'), 'utf8');
    const indexContent = await readFile(path.join(outputDir, 'redis', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'redis', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(3);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://redis.io/docs/latest/commands/redis-8-6-commands/');
    expect(rootPage).toContain('GET');
    expect(rootPage).not.toContain('Redis 8.6 commands');
    expect(getPage).toContain('<h1>GET</h1>');
    expect(getPage).toContain('<pre>GET key</pre>');
    expect(getPage).toContain('data-language="python"');
    expect(getPage).toContain('href="hset.html"');
    expect(getPage).not.toContain('page-feedback');
    expect(getPage).not.toContain('anchor-link');
    expect(getPage).not.toContain('style=');
    expect(indexContent).toContain('"name": "get"');
    expect(indexContent).toContain('"type": "Core: String"');
    expect(indexContent).toContain('"name": "hset"');
    expect(indexContent).toContain('"type": "Core: Hash"');
    expect(manifestContent).toContain('"version": "8.6.3"');
  });
});
