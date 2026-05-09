import type {
  DocDefinition,
  Fetcher,
  LinkDiscoveryContext,
  RawPageContext,
  SearchEntry
} from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const REDIS_RELEASE = '8.6.3';
const REDIS_BASE_URL = 'https://redis.io/docs/latest/commands/';
const REDIS_ATTRIBUTION = [
  '&copy; 2006&ndash;2022 Salvatore Sanfilippo',
  'Licensed under the Creative Commons Attribution-ShareAlike License 4.0.'
].join('<br>');
const REDIS_GROUP_NAMES = new Map<string, string>([
  ['bf', 'Stack: Bloom Filter'],
  ['bitmap', 'Core: Bitmap'],
  ['cf', 'Stack: Cuckoo Filter'],
  ['cluster', 'Core: Cluster management'],
  ['cms', 'Stack: Count-min Sketch'],
  ['connection', 'Core: Connection management'],
  ['generic', 'Core: Generic'],
  ['geo', 'Core: Geospatial indices'],
  ['graph', 'Stack: Graph'],
  ['hash', 'Core: Hash'],
  ['hyperloglog', 'Core: HyperLogLog'],
  ['json', 'Stack: JSON'],
  ['list', 'Core: List'],
  ['pubsub', 'Core: Pub/Sub'],
  ['scripting', 'Core: Scripting and Functions'],
  ['search', 'Stack: Search'],
  ['server', 'Core: Server management'],
  ['set', 'Core: Set'],
  ['sorted-set', 'Core: Sorted Set'],
  ['stream', 'Core: Stream'],
  ['string', 'Core: String'],
  ['suggestion', 'Stack: Auto-Suggest'],
  ['tdigest', 'Stack: T-Digest'],
  ['timeseries', 'Stack: Time Series'],
  ['topk', 'Stack: Top-K'],
  ['transactions', 'Core: Transactions'],
  ['vector_set', 'Stack: Vector Set']
]);

interface RedisMetadata {
  description?: string;
  group?: string;
  syntax_fmt?: string;
  title?: string;
}

/**
 * @description 清理 Redis 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeRedisText(text: string): string {
  return text.replace(/[\r\n\t]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 Redis docs URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getRedisPagePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(REDIS_BASE_URL).pathname;

  if (parsed.pathname === '/commands') {
    return 'index';
  }

  return parsed.pathname.replace(basePath, '').replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 规范化 Redis 命令文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeRedisUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/commands' || parsed.pathname === '/commands/') {
    parsed.pathname = new URL(REDIS_BASE_URL).pathname;
  }

  if (parsed.pathname === '/docs/latest/commands') {
    parsed.pathname = '/docs/latest/commands/';
  } else if (parsed.pathname.startsWith('/docs/latest/commands/') && !parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Redis URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitRedisUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(REDIS_BASE_URL);
  const pagePath = getRedisPagePath(url);

  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) {
    return false;
  }

  if (pagePath === 'index') {
    return true;
  }

  return (
    !pagePath.includes('/') &&
    !/^redis-\d+-\d+-commands$/u.test(pagePath) &&
    !/\.(?:md|xml|json)$/u.test(pagePath)
  );
}

/**
 * @description 预处理 Redis HTML，把交互式 CLI form 转成普通 pre，贴近原版 parse 钩子。
 * @param context 原始页面上下文。
 * @returns 预处理后的 HTML。
 */
function preParseRedisHtml(context: RawPageContext): string {
  return context.html.replace(/<form\b/giu, '<pre').replace(/<\/form>/giu, '</pre>');
}

/**
 * @description 从 Redis 页面读取嵌入的命令元数据。
 * @param context 页面上下文。
 * @returns Redis 命令元数据。
 */
function readRedisMetadata(context: RuleBasedDocPageContext): RedisMetadata {
  const raw =
    context.$('script[data-ai-metadata]').first().text() ||
    context.$('[data-redis-metadata="page"]').first().text();

  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw) as RedisMetadata;
  } catch {
    return {};
  }
}

/**
 * @description 解析 Redis group 名称。
 * @param group Redis group 标识。
 * @returns DevDocs 风格类型名称。
 */
function resolveRedisGroupName(group: string | undefined): string | undefined {
  if (!group) {
    return undefined;
  }

  return REDIS_GROUP_NAMES.get(group) ?? `Redis: ${group}`;
}

/**
 * @description 从 Redis 输出路径生成原版风格 entry 名称。
 * @param pagePath 输出路径。
 * @returns entry 名称。
 */
function getRedisEntryName(pagePath: string): string {
  return pagePath.replace(/-/gu, ' ');
}

/**
 * @description 归一 Redis 代码块。
 * @param context 页面上下文。
 */
function normalizeRedisCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    const code = pre.find('code').first();
    const language =
      code.attr('data-lang') ??
      code.attr('class')?.match(/language-([\w#+.-]+)/u)?.[1] ??
      pre.attr('class')?.match(/language-([\w#+.-]+)/u)?.[1];

    pre.text(pre.text().trim());
    pre.removeAttr('class').removeAttr('tabindex');

    if (language) {
      pre.attr('data-language', language);
    }
  });
}

/**
 * @description 清洗 Redis 命令列表页。
 * @param context 页面上下文。
 */
function cleanRedisRoot(context: RuleBasedDocPageContext): void {
  context.container.find('article').each((_index, element) => {
    const article = context.$(element);

    if (!article.attr('data-group')) {
      article.remove();
      return;
    }

    article.removeAttr('class').removeAttr('data-group');
    article.find('div, span, p').removeAttr('class').removeAttr('style');
    article.find('a').removeAttr('class');
  });
}

/**
 * @description 清洗 Redis 命令详情页。
 * @param context 页面上下文。
 */
function cleanRedisCommand(context: RuleBasedDocPageContext): void {
  const metadata = readRedisMetadata(context);
  const title = metadata.title ?? sanitizeRedisText(context.container.find('h1').first().text());
  const syntax =
    metadata.syntax_fmt ?? sanitizeRedisText(context.container.find('pre.command-syntax').first().text());
  const h1 = context.container.find('h1').first();

  if (h1.length) {
    h1.text(title.split(' ')[0] ?? title);

    h1.removeAttr('class');

    if (syntax) {
      const syntaxBlock = context.$('<pre></pre>');
      syntaxBlock.text(syntax);
      h1.after(syntaxBlock);
    }
  }

  context.container
    .find(
      'nav, aside, script, [data-redis-metadata], #page-feedback, .page-feedback, .anchor-link, .tab-nav, .generic-tabs, .codetabs, a.relative, pre.command-syntax, button'
    )
    .remove();
  normalizeRedisCodeBlocks(context);
  context.container.find('h1, h2, h3, h4, h5, h6').removeAttr('class');
  context.container.find('div, span, p, dl, dt, dd').removeAttr('class').removeAttr('style');
  rewriteInternalLinks(context.$, context.doc, context.url, 'section a[href]', {
    pathResolver: (_doc, url) => getRedisPagePath(url)
  });
}

/**
 * @description 清洗 Redis 文档容器。
 * @param context 页面上下文。
 * @returns 清洗后的容器。
 */
function cleanRedisContainer(context: RuleBasedDocPageContext) {
  if (context.pagePath === 'index') {
    cleanRedisRoot(context);
    return context.container;
  }

  cleanRedisCommand(context);
  return context.container;
}

/**
 * @description 解析 Redis 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveRedisTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'index') {
    return 'Redis';
  }

  return readRedisMetadata(context).title ?? (sanitizeRedisText(context.container.find('h1').first().text()) || 'Redis');
}

/**
 * @description 解析 Redis 页面描述。
 * @param context 页面上下文。
 * @returns 描述文本。
 */
function resolveRedisDescription(context: RuleBasedDocPageContext): string | undefined {
  return readRedisMetadata(context).description;
}

/**
 * @description 解析 Redis entry 类型。
 * @param context entry 上下文。
 * @returns entry 类型。
 */
function resolveRedisType(context: RuleBasedDocEntryContext): string | undefined {
  if (context.pagePath === 'index') {
    return 'Redis';
  }

  return resolveRedisGroupName(readRedisMetadata(context).group);
}

/**
 * @description 解析 Redis 根 entry。
 * @param context entry 上下文。
 * @returns 搜索 entry。
 */
function resolveRedisRootEntry(context: RuleBasedDocEntryContext): SearchEntry {
  if (context.pagePath === 'index') {
    return {
      name: 'Redis',
      path: context.pagePath,
      type: 'Redis',
      description: context.description
    };
  }

  return {
    name: getRedisEntryName(context.pagePath),
    path: context.pagePath,
    type: resolveRedisType(context),
    description: context.description
  };
}

/**
 * @description 只从 Redis 命令列表页发现命令详情链接，贴近原版 follow_links root-only 行为。
 * @param context 链接发现上下文。
 * @returns 待抓取链接。
 */
function discoverRedisLinks(context: LinkDiscoveryContext): string[] {
  if (getRedisPagePath(context.url) !== 'index') {
    return [];
  }

  const links = new Set<string>();

  context.$('#commands-grid article[data-group]').each((_index, element) => {
    const article = context.$(element);

    if (!article.attr('data-group')) {
      return;
    }

    const href = article.find('a[href]').first().attr('href');

    if (!href) {
      return;
    }

    links.add(new URL(href, context.url).toString());
  });

  return [...links];
}

/**
 * @description 获取 Redis 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 最新版本。
 */
async function resolveRedisVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/redis/redis/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description Redis 命令文档定义，迁移原版 `redis.rb` 的命令网格与命令页 filters。
 */
export const redisDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'redis',
  name: 'Redis',
  slug: 'redis',
  type: 'redis',
  baseUrl: REDIS_BASE_URL,
  startUrls: [REDIS_BASE_URL],
  currentVersion: REDIS_RELEASE,
  release: REDIS_RELEASE,
  attribution: REDIS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 300,
    minEntryCount: 300,
    requiredPaths: ['index', 'get', 'hset', 'xadd'],
    requiredTypes: ['Core: String', 'Core: Hash', 'Core: Stream'],
    requiredAttributionIncludes: ['Creative Commons Attribution-ShareAlike License 4.0']
  },
  links: {
    home: 'https://redis.io/',
    code: 'https://github.com/redis/redis'
  },
  canonicalizeUrl: canonicalizeRedisUrl,
  shouldVisit: shouldVisitRedisUrl,
  preParse: preParseRedisHtml,
  discoverLinks: discoverRedisLinks,
  resolveVersion: resolveRedisVersion,
  transform: {
    container: ({ $, url }) => (getRedisPagePath(url) === 'index' ? $('#commands-grid').first() : $('section').first()),
    pathResolver: (_doc, url) => getRedisPagePath(url),
    cleanHtml: cleanRedisContainer,
    titleResolver: resolveRedisTitle,
    descriptionResolver: resolveRedisDescription,
    entryType: resolveRedisType,
    rootEntryResolver: resolveRedisRootEntry
  }
});
