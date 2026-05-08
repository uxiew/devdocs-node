import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const HTMX_RELEASE = '2.0.7';
const HTMX_BASE_URL = 'https://htmx.org/';
const HTMX_ATTRIBUTION = 'Licensed under the Zero-Clause BSD License.';
const HTMX_SKIP_PATH_PATTERNS = [/^essays(?:\/|$)/u, /^examples(?:\/|$)/u, /^migration-guide(?:\/|$)/u, /^posts(?:\/|$)/u];

/**
 * @description 清理 htmx 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeHtmxText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 htmx URL，保留原版 trailing_slash 行为。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeHtmxUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (!parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 将 htmx URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getHtmxPagePath(url: string): string {
  return new URL(url).pathname.replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 判断 htmx URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitHtmxUrl(url: string): boolean {
  const pagePath = getHtmxPagePath(url);

  return !HTMX_SKIP_PATH_PATTERNS.some((pattern) => pattern.test(pagePath));
}

/**
 * @description 清洗 htmx 页面主体。
 * @param context 页面上下文。
 */
function cleanHtmxContainer(context: RuleBasedDocPageContext): void {
  if (context.pagePath === 'index' && !context.container.find('h1').length) {
    context.container.prepend('<h1>htmx</h1>');
  }

  context.container.find('.ad, .zola-anchor').remove();
  context.container.find('div').filter((_index, element) => context.$(element).text().includes('NEWS:')).remove();
  context.container.find('h2').filter((_index, element) => /sponsors/iu.test(context.$(element).text())).remove();
  context.container.find('#sponsor-table').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, '.content a[href]', {
    pathResolver: (_doc, url) => getHtmxPagePath(url)
  });
}

/**
 * @description 推导 htmx 类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveHtmxType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('attributes')) {
    return 'Attributes';
  }

  if (context.pagePath.startsWith('headers')) {
    return 'Headers';
  }

  if (context.pagePath.startsWith('events')) {
    return 'Events';
  }

  if (context.pagePath.startsWith('extensions')) {
    return 'Extensions';
  }

  return context.title;
}

/**
 * @description 收集 `h3 > code` 形式的 htmx API entries。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectHtmxEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = resolveHtmxType(context);

  context.container.find('h3[id]').has('code').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const name = sanitizeHtmxText(node.find('code').first().text());

    if (!id || !name) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 htmx npm 最新版本。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveHtmxVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/htmx.org/latest');

  return response.version;
}

/**
 * @description htmx 文档定义，迁移原版 `htmx.rb` 当前版本。
 */
export const htmxDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'htmx',
  name: 'htmx',
  slug: 'htmx',
  type: 'simple',
  baseUrl: HTMX_BASE_URL,
  startUrls: [`${HTMX_BASE_URL}reference/`],
  currentVersion: HTMX_RELEASE,
  release: HTMX_RELEASE,
  attribution: HTMX_ATTRIBUTION,
  runExpectations: {
    minPageCount: 40,
    minEntryCount: 80,
    requiredPaths: ['reference', 'attributes/hx-get', 'events'],
    requiredTypes: ['Attributes', 'Events'],
    requiredAttributionIncludes: ['Zero-Clause BSD']
  },
  links: {
    home: 'https://htmx.org/',
    code: 'https://github.com/bigskysoftware/htmx'
  },
  canonicalizeUrl: canonicalizeHtmxUrl,
  shouldVisit: shouldVisitHtmxUrl,
  discoverLinkSelector: '.content a[href], nav a[href]',
  resolveVersion: resolveHtmxVersion,
  transform: {
    container: '.content',
    pathResolver: (_doc, url) => getHtmxPagePath(url),
    cleanHtml: cleanHtmxContainer,
    titleResolver: (context) =>
      sanitizeHtmxText(context.container.find('h1').first().text()) || context.doc.name,
    entryType: resolveHtmxType,
    collectEntries: collectHtmxEntries
  }
});
