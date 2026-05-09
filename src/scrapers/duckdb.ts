import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const DUCKDB_RELEASE = '1.5.2';
const DUCKDB_BASE_URL = 'https://duckdb.org/docs/current/';
const DUCKDB_ATTRIBUTION = [
  '&copy; Copyright 2018&ndash;2026 Stichting DuckDB Foundation',
  'Licensed under the MIT License.'
].join('<br>');
const DUCKDB_SKIP_PREFIXES = ['installation', 'archive', 'reference'];
const DUCKDB_SKIP_PATHS = new Set(['api', 'clients/c/api']);

/**
 * @description 清理 DuckDB 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeDuckDbText(text: string): string {
  return text.replace(/[\r\n\t]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

/**
 * @description DuckDB URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getDuckDbPagePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(DUCKDB_BASE_URL).pathname;
  const relativePath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/docs\/(?:current|stable|\d+(?:\.\d+)?)\//u, '');

  return relativePath.replace(/\.html$/u, '').replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 规范化 DuckDB 文档 URL，合并 stable/current、.html 与尾斜杠。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeDuckDbUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname
    .replace(/^\/docs\/stable\//u, '/docs/current/')
    .replace(/\.html$/u, '');

  if (parsed.pathname === '/docs/current/' || parsed.pathname === '/docs/current') {
    parsed.pathname = '/docs/current/index';
  } else if (parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  return parsed.toString();
}

/**
 * @description 判断 DuckDB URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitDuckDbUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(DUCKDB_BASE_URL);
  const pagePath = getDuckDbPagePath(url);

  return (
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(base.pathname) &&
    !DUCKDB_SKIP_PATHS.has(pagePath) &&
    !DUCKDB_SKIP_PREFIXES.some((prefix) => pagePath === prefix || pagePath.startsWith(`${prefix}/`))
  );
}

/**
 * @description 解除包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapDuckDbNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 归一 DuckDB Rouge 代码块。
 * @param context 页面上下文。
 */
function normalizeDuckDbCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('div.highlighter-rouge').each((_index, element) => {
    const block = context.$(element);
    const language = block.attr('class')?.match(/language-([\w+-]+)/u)?.[1];
    const pre = context.$('<pre></pre>');

    pre.text(block.text().trim());

    if (language) {
      pre.attr('data-language', language);
    }

    block.replaceWith(pre);
  });

  context.container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    pre.text(pre.text().trim());
  });
}

/**
 * @description 清洗 DuckDB 文档页面。
 * @param context 页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanDuckDbContainer(context: RuleBasedDocPageContext) {
  const title = sanitizeDuckDbText(context.container.find('.title').first().text()) || resolveDuckDbTitle(context);

  context.container.prepend(`<h1>${title}</h1>`);
  context.container
    .find('.headerline, .headlinebar, .landingmenu, .search_icon, #sidebar, .pagemeta, .toc_menu, .section-nav')
    .remove();
  normalizeDuckDbCodeBlocks(context);
  unwrapDuckDbNodes(context, 'a > h1, a > h2, a > h3');
  context.container.find('div, span, p').removeAttr('style').removeAttr('class');
  context.container.find('div, span').each((_index, element) => {
    const node = context.$(element);

    if (!sanitizeDuckDbText(node.text())) {
      node.remove();
    }
  });
  context.container.find('script').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, '#main_content_wrap a[href], main a[href]', {
    pathResolver: (_doc, url) => getDuckDbPagePath(url)
  });

  return context.container;
}

/**
 * @description 解析 DuckDB 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveDuckDbTitle(context: RuleBasedDocPageContext): string {
  const title =
    sanitizeDuckDbText(context.container.find('h1').first().text()) ||
    sanitizeDuckDbText(context.container.find('.title').first().text()) ||
    sanitizeDuckDbText(context.$('title').first().text()).replace(/\s+–\s+DuckDB$/u, '');

  return title || 'DuckDB';
}

/**
 * @description 按输出路径解析 DuckDB entry 类型。
 * @param pagePath 输出路径。
 * @returns entry 类型。
 */
function resolveDuckDbTypeForPath(pagePath: string): string {
  if (pagePath.startsWith('sql/')) {
    return 'SQL Reference';
  }

  if (pagePath.startsWith('api/')) {
    return 'Client APIs';
  }

  if (pagePath.startsWith('guides/')) {
    return 'How-to Guides';
  }

  if (pagePath.startsWith('data/')) {
    return 'Data Import';
  }

  if (pagePath.startsWith('operations_manual/')) {
    return 'Operations Manual';
  }

  if (pagePath.startsWith('dev/')) {
    return 'Development';
  }

  if (pagePath.startsWith('internals/')) {
    return 'Internals';
  }

  if (pagePath.startsWith('extensions/')) {
    return 'Extensions';
  }

  if (pagePath.startsWith('archive/')) {
    return 'Archive';
  }

  return 'Documentation';
}

/**
 * @description 解析 DuckDB entry 类型。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolveDuckDbType(context: RuleBasedDocEntryContext): string {
  return resolveDuckDbTypeForPath(context.pagePath);
}

/**
 * @description 收集 DuckDB h2/h3 额外 entries。
 * @param context 条目上下文。
 * @returns 额外 entries。
 */
function collectDuckDbEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolveDuckDbType(context);
  const entries: SearchEntry[] = [];

  context.container.find('h2[id], h3[id]').each((_index, element) => {
    const node = context.$(element);
    const name = sanitizeDuckDbText(node.text());
    const id = node.attr('id');

    if (name && id) {
      entries.push({ name, path: `${context.pagePath}#${id}`, type });
    }
  });

  return entries;
}

/**
 * @description 获取 DuckDB 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 最新版本。
 */
async function resolveDuckDbVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/duckdb/duckdb/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description DuckDB 文档定义，迁移原版 `duckdb.rb` 的当前线上文档形态。
 */
export const duckDbDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'duckdb',
  name: 'DuckDB',
  slug: 'duckdb',
  type: 'duckdb',
  baseUrl: DUCKDB_BASE_URL,
  startUrls: [`${DUCKDB_BASE_URL}index`],
  currentVersion: DUCKDB_RELEASE,
  release: DUCKDB_RELEASE,
  attribution: DUCKDB_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 200,
    requiredPaths: ['index', 'sql/introduction', 'data/csv/overview', 'guides/meta/explain'],
    requiredTypes: ['SQL Reference', 'Data Import', 'How-to Guides'],
    requiredAttributionIncludes: ['MIT License']
  },
  links: {
    home: 'https://duckdb.org/',
    code: 'https://github.com/duckdb/duckdb'
  },
  canonicalizeUrl: canonicalizeDuckDbUrl,
  shouldVisit: shouldVisitDuckDbUrl,
  discoverLinkSelector: '#main_content_wrap a[href], main a[href]',
  resolveVersion: resolveDuckDbVersion,
  transform: {
    container: ({ $ }) => $('#main_content_wrap, main').first(),
    pathResolver: (_doc, url) => getDuckDbPagePath(url),
    cleanHtml: cleanDuckDbContainer,
    titleResolver: resolveDuckDbTitle,
    entryType: resolveDuckDbType,
    collectEntries: collectDuckDbEntries
  }
});
