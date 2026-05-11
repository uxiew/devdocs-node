import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, LinkDiscoveryContext, PageTransformContext, SearchEntry } from '../domain/contracts.js';
import {
  cleanRdocContainer,
  collectRdocMethodEntries,
  getRdocFilePath,
  resolveRdocType,
  sanitizeRdocText,
  shouldVisitRdocUrl
} from './shared/rdoc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createRuleBasedDocDefinition, type RuleBasedDocEntryContext, type RuleBasedDocPageContext } from './rule-based-doc.js';
import {
  RAILS_API_BASE_URL,
  RAILS_API_OPTIONS,
  RAILS_ATTRIBUTION,
  RAILS_GUIDES_BASE_URL,
  RAILS_RELEASE,
  RAILS_ROOT_PATH,
  RAILS_SEARCH_INDEX_PATH,
  TYPE_BY_NAME_MATCHES,
  TYPE_BY_NAME_STARTS_WITH
} from './rails/constants.js';

/**
 * @description 判断 URL 是否属于 Rails Guides。
 * @param url 待检查 URL。
 * @returns 是否为 guides URL。
 */
function isRailsGuideUrl(url: string): boolean {
  const parsed = new URL(url, RAILS_GUIDES_BASE_URL);
  return parsed.hostname === 'guides.rubyonrails.org';
}

/**
 * @description 判断产物路径是否属于 Rails Guides。
 * @param pagePath 产物路径。
 * @returns 是否为 guides 页面。
 */
function isRailsGuidePath(pagePath: string): boolean {
  return pagePath.startsWith('guides/');
}

/**
 * @description 解析 Rails URL 对应的产物路径。
 * @param url 页面 URL。
 * @returns 不带扩展名的产物路径。
 */
function getRailsPagePath(url: string): string {
  const parsed = new URL(url, RAILS_API_BASE_URL);

  if (parsed.origin === new URL(RAILS_API_BASE_URL).origin && parsed.pathname.endsWith('/js/search_index.js')) {
    return RAILS_SEARCH_INDEX_PATH;
  }

  if (isRailsGuideUrl(parsed.toString())) {
    const base = new URL(RAILS_GUIDES_BASE_URL);
    const rawPath = parsed.pathname.startsWith(base.pathname)
      ? parsed.pathname.slice(base.pathname.length)
      : parsed.pathname.replace(/^\/+/, '');
    const filePath = rawPath.replace(/^\/+|\/+$/gu, '') || 'index.html';
    const normalizedPath = filePath.endsWith('.html') ? filePath : `${filePath}.html`;
    return `guides/${normalizedPath.replace(/\.html$/iu, '')}`;
  }

  return getRdocFilePath(parsed.toString(), RAILS_API_OPTIONS).replace(/\.html$/iu, '');
}

/**
 * @description 规范化 Rails API 与 Guides URL。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeRailsUrl(url: string): string {
  const parsed = new URL(url, RAILS_API_BASE_URL);

  parsed.hash = '';
  parsed.search = '';

  if (parsed.hostname === 'guides.rubyonrails.org') {
    const base = new URL(RAILS_GUIDES_BASE_URL);
    const rawPath = parsed.pathname.startsWith(base.pathname)
      ? parsed.pathname.slice(base.pathname.length)
      : parsed.pathname.replace(/^\/+/, '');
    const filePath = rawPath.replace(/^\/+|\/+$/gu, '') || 'index.html';

    parsed.protocol = base.protocol;
    parsed.pathname = `${base.pathname}${filePath.endsWith('.html') ? filePath : `${filePath}.html`}`;
    return parsed.toString();
  }

  if (parsed.origin === new URL(RAILS_API_BASE_URL).origin) {
    if (parsed.pathname.endsWith('/js/search_index.js')) {
      return parsed.toString();
    }

    const filePath = getRdocFilePath(parsed.toString(), RAILS_API_OPTIONS);
    parsed.pathname = `/${filePath}`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Rails URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitRailsUrl(url: string): boolean {
  const parsed = new URL(url, RAILS_API_BASE_URL);

  if (parsed.hostname === 'guides.rubyonrails.org') {
    const pagePath = getRailsPagePath(parsed.toString());
    return pagePath.startsWith('guides/') && (pagePath.endsWith('index') || !/release_notes/u.test(pagePath));
  }

  if (parsed.origin !== new URL(RAILS_API_BASE_URL).origin) {
    return false;
  }

  if (getRailsPagePath(parsed.toString()) === RAILS_SEARCH_INDEX_PATH) {
    return true;
  }

  if (!shouldVisitRdocUrl(parsed.toString(), RAILS_API_OPTIONS)) {
    return false;
  }

  const pagePath = getRailsPagePath(parsed.toString());
  const normalizedPagePath = pagePath.replace(/^classes\//u, '');
  const normalizedFilePath = `${normalizedPagePath}.html`;

  return !(
    RAILS_API_OPTIONS.skipPaths?.has(normalizedPagePath) ||
    RAILS_API_OPTIONS.skipPaths?.has(normalizedFilePath) ||
    RAILS_API_OPTIONS.skipPatterns?.some((pattern) => pattern.test(normalizedPagePath) || pattern.test(normalizedFilePath))
  );
}

/**
 * @description 从 Rails search_index.js 还原出链接列表 HTML。
 * @param html search_index.js 原始文本。
 * @returns 可供 Cheerio 发现链接的 HTML。
 */
function convertRailsSearchIndexToHtml(html: string): string {
  const match = html.match(/var\s+search_data\s*=\s*(\{.*\});?\s*$/su);

  if (!match?.[1]) {
    return '<html><body></body></html>';
  }

  const data = JSON.parse(match[1]) as { index?: { info?: Array<[string, string, string]> } };
  const links = new Set<string>();

  for (const item of data.index?.info ?? []) {
    const href = item[2]?.replace(/#.*/u, '');

    if (href?.endsWith('.html')) {
      links.add(href);
    }
  }

  return `<html><body><main data-rails-search-index="true">${[...links]
    .map((href) => `<a data-rdoc-search="true" href="../${href}">${href}</a>`)
    .join('')}</main></body></html>`;
}

/**
 * @description Rails 页面预处理，支持把 API search index 转为链接页。
 * @param context 原始页面上下文。
 * @returns HTML。
 */
function preParseRailsPage(context: { url: string; html: string }): string {
  return getRailsPagePath(context.url) === RAILS_SEARCH_INDEX_PATH
    ? convertRailsSearchIndexToHtml(context.html)
    : context.html;
}

/**
 * @description 发现 Rails API 和 Guides 链接。
 * @param context 链接发现上下文。
 * @returns 链接列表。
 */
function discoverRailsLinks(context: LinkDiscoveryContext): string[] {
  const pagePath = getRailsPagePath(context.url);

  if (pagePath === RAILS_SEARCH_INDEX_PATH) {
    return context.$('a[data-rdoc-search][href]').map((_index, element) => {
      const href = context.$(element).attr('href') ?? '';
      return href ? new URL(href, context.url).toString() : '';
    }).get();
  }

  if (pagePath === RAILS_ROOT_PATH) {
    return context.$('main a[href]').map((_index, element) => {
      const href = context.$(element).attr('href') ?? '';
      return href ? new URL(href, context.url).toString() : '';
    }).get();
  }

  if (pagePath === 'guides/index') {
    return context.$('#mainCol a[href], #column-main a[href]').map((_index, element) => {
      const href = context.$(element).attr('href') ?? '';
      return href ? new URL(href, context.url).toString() : '';
    }).get();
  }

  return [];
}

/**
 * @description 选择 Rails transform 容器。
 * @param context 页面转换上下文。
 * @returns 页面主体。
 */
function resolveRailsContainer(context: PageTransformContext): Cheerio<AnyNode> {
  return getRailsPagePath(context.url) === RAILS_SEARCH_INDEX_PATH
    ? context.$([])
    : context.$('main').first();
}

/**
 * @description 从 Rails Guides 代码块解析语言。
 * @param className code class。
 * @returns 语言。
 */
function parseGuideCodeLanguage(className: string | undefined): string | undefined {
  return className?.match(/(?:highlight|language)[ -]?([\w-]+)/u)?.[1];
}

/**
 * @description 清理 Rails Guides 主体。
 * @param context 页面上下文。
 * @returns 清理后的主体。
 */
function cleanRailsGuideContainer(context: RuleBasedDocPageContext): Cheerio<AnyNode> {
  const content = context.container.find('#mainCol, #column-main').first();
  const simple = context.$('<div class="_simple"></div>');
  const heading = context.container.find('h1').first();
  const feature = context.container.find('#feature .wrapper').first();

  if (heading.length) {
    simple.append(heading.clone());
  }

  feature.children().each((_index, element) => {
    if (element.type !== 'tag' || element.tagName !== 'h1') {
      simple.append(context.$(element).clone());
    }
  });

  simple.append(content.length ? content.contents().clone() : context.container.contents().clone());
  simple.find('h2, h3, h4, h5, h6').each((_index, element) => {
    element.tagName = `h${Number(element.tagName.slice(1)) - 1}`;
  });
  simple.find('#subCol, .code_container').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
  simple.find('pre').each((_index, element) => {
    const node = context.$(element);
    const code = node.find('code').first();
    const language = parseGuideCodeLanguage(code.attr('class'));

    if (language && language !== 'plain') {
      node.attr('data-language', language);
    }

    code.removeAttr('class');
    node.text(node.text().trim());
  });

  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getRailsPagePath(url)
  });

  return simple;
}

/**
 * @description 清理 Rails API 旧 RDoc 主体。
 * @param context 页面上下文。
 * @returns 清理后的主体。
 */
function cleanRailsApiContainer(context: RuleBasedDocPageContext): Cheerio<AnyNode> {
  const container = cleanRdocContainer(context, RAILS_API_OPTIONS);

  container.find('.dyn-source pre').each((_index, element) => {
    const node = context.$(element);
    node.text(node.text().trim());
    node.attr('data-language', 'ruby');
  });
  container.find('a[href^="javascript:toggleSource"]').text('Show source');

  return container;
}

/**
 * @description 清理 Rails 页面主体。
 * @param context 页面上下文。
 * @returns 清理后的主体。
 */
function cleanRailsContainer(context: RuleBasedDocPageContext): Cheerio<AnyNode> {
  return isRailsGuidePath(context.pagePath)
    ? cleanRailsGuideContainer(context)
    : cleanRailsApiContainer(context);
}

/**
 * @description 从 API 产物路径推导类/模块名。
 * @param pagePath 产物路径。
 * @returns 类/模块名。
 */
function resolveRailsApiNameFromPath(pagePath: string): string | undefined {
  return pagePath.startsWith('classes/')
    ? pagePath.replace(/^classes\//u, '').replace(/\//gu, '::')
    : undefined;
}

/**
 * @description 解析 Rails 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveRailsTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === RAILS_ROOT_PATH) {
    return 'Ruby on Rails';
  }

  if (isRailsGuidePath(context.pagePath)) {
    return sanitizeRdocText(context.container.find('h1').first().text()).replace(/\s\(.+\)$/u, '') || 'Guides';
  }

  return resolveRailsApiNameFromPath(context.pagePath) ?? sanitizeRdocText(context.container.find('h1, h2').first().text());
}

/**
 * @description 判断 Rails API 页面是否包含正文。
 * @param context 条目上下文。
 * @returns 是否包含正文段落。
 */
function hasRailsApiContent(context: RuleBasedDocEntryContext): boolean {
  return context.container.find('p').toArray().some((element) => sanitizeRdocText(context.$(element).text()).length > 0);
}

/**
 * @description 解析 Rails 搜索类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveRailsType(context: RuleBasedDocEntryContext): string {
  if (isRailsGuidePath(context.pagePath)) {
    return 'Guides';
  }

  const parent = sanitizeRdocText(context.container.find('.meta-parent').first().text());

  if ([context.title, parent].some((value) => value.endsWith('Error') || value.endsWith('Exception'))) {
    return 'Errors';
  }

  for (const [pattern, type] of TYPE_BY_NAME_MATCHES) {
    if (pattern.test(context.title)) {
      return type;
    }
  }

  for (const [prefix, type] of TYPE_BY_NAME_STARTS_WITH) {
    if (context.title.startsWith(prefix)) {
      return type;
    }
  }

  return resolveRdocType(context.title, context.container);
}

/**
 * @description 解析 Rails 默认搜索条目。
 * @param context 条目上下文。
 * @returns 搜索条目或 null。
 */
function resolveRailsRootEntry(context: RuleBasedDocEntryContext): SearchEntry | null {
  if (!isRailsGuidePath(context.pagePath) && context.pagePath !== RAILS_ROOT_PATH && !hasRailsApiContent(context)) {
    return null;
  }

  return {
    name: context.title,
    path: context.pagePath,
    type: resolveRailsType(context),
    description: context.description
  };
}

/**
 * @description 收集 Rails 方法 entries。
 * @param context 条目上下文。
 * @returns 搜索条目。
 */
function collectRailsEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (isRailsGuidePath(context.pagePath) || !hasRailsApiContent(context)) {
    return [];
  }

  const type = resolveRailsType(context);
  return collectRdocMethodEntries(context).map((entry) => ({ ...entry, type }));
}

/**
 * @description 从 Rails 官网解析当前版本。
 * @param fetcher 远程获取器。
 * @returns Rails 最新版本。
 */
async function resolveRailsVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://rubyonrails.org/');
  return html.match(/Rails\s+(\d+\.\d+\.\d+)/u)?.[1];
}

export const railsDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'rails',
  name: 'Ruby on Rails',
  slug: 'rails',
  type: 'rdoc',
  baseUrl: RAILS_API_BASE_URL,
  baseUrls: [RAILS_GUIDES_BASE_URL],
  startUrls: [
    `${RAILS_API_BASE_URL}index.html`,
    `${RAILS_API_BASE_URL}js/search_index.js`,
    `${RAILS_GUIDES_BASE_URL}index.html`
  ],
  currentVersion: '8.1',
  release: RAILS_RELEASE,
  attribution: RAILS_ATTRIBUTION,
  links: {
    home: 'https://rubyonrails.org/',
    code: 'https://github.com/rails/rails'
  },
  runExpectations: {
    minPageCount: 1200,
    minEntryCount: 6000,
    requiredPaths: ['classes/ActiveRecord/Base', 'classes/ActionController/Base', 'guides/getting_started'],
    requiredTypes: ['ActiveRecord', 'ActionController', 'Guides'],
    requiredAttributionIncludes: ['David Heinemeier Hansson']
  },
  canonicalizeUrl: canonicalizeRailsUrl,
  shouldVisit: shouldVisitRailsUrl,
  preParse: preParseRailsPage,
  discoverLinks: discoverRailsLinks,
  resolveVersion: resolveRailsVersion,
  transform: {
    container: resolveRailsContainer,
    pathResolver: (_doc, url) => getRailsPagePath(url),
    cleanHtml: cleanRailsContainer,
    titleResolver: resolveRailsTitle,
    entryType: resolveRailsType,
    rootEntryResolver: resolveRailsRootEntry,
    collectEntries: collectRailsEntries
  }
});
