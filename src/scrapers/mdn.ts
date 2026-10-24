import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type {
  DocDefinition,
  DocRunExpectations,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import { getFirstMatchedContainer } from '../html-core/structure.js';
import {
  annotateLists,
  annotateTables,
  ensureHeadingIds,
  normalizeAdmonitions,
  normalizeHeadingHierarchy
} from '../html-core/semantics.js';
import { isUrlInsideBaseUrl } from '../pipeline/base-urls.js';
import { toDocPath } from '../pipeline/path.js';
import {
  createRemoveNodesFilter,
  createReplaceIframesWithLinksFilter
} from '../runtime/html-filters.js';
import { rewriteInternalLinks } from '../html-core/links.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const MDN_CONTENT_SELECTORS = 'main, article, #content';
const MDN_LINK_SELECTORS = 'main a[href], article a[href], #content a[href]';

/**
 * @description MDN 内容通用版权声明。
 */
export const MDN_ATTRIBUTION = [
  '&copy; 2005&ndash;2026 MDN contributors.',
  'Licensed under the Creative Commons Attribution-ShareAlike License v2.5 or later.'
].join('<br>');

/**
 * @description MDN family scraper 的 URL 和内容处理配置。
 */
export interface MdnReferenceDefinitionOptions {
  /** @description 文档 ID。 */
  id: string;
  /** @description 文档展示名。 */
  name: string;
  /** @description DevDocs slug；默认等于 id。 */
  slug?: string;
  /** @description MDN 文档根 URL。 */
  baseUrl: string;
  /** @description 起始抓取 URL；默认等于 baseUrl。 */
  startUrls?: string[];
  /** @description mdn/content 仓库中的相对目录，用于文档链接说明。 */
  contentPath: string;
  /** @description 当前人工标记版本，作为版本解析失败时的兜底。 */
  currentVersion?: string;
  /** @description live summary 的质量基线。 */
  runExpectations?: DocRunExpectations;
  /** @description 旧版 MDN URL 前缀，规范化时会替换成 baseUrl。 */
  legacyPrefixes?: string[];
  /** @description URL 解析前的轻量字符串修正。 */
  rewriteUrl?: (url: string) => string;
  /** @description 相对路径替换表，用于旧 slug 到当前 slug 的归一。 */
  pathReplacements?: Record<string, string>;
  /** @description 需要跳过的相对路径。 */
  skipPaths?: string[];
  /** @description 需要跳过的相对路径模式。 */
  skipPatterns?: RegExp[];
  /** @description 额外 shouldVisit 判定，返回 false 时跳过。 */
  shouldVisitPath?: (pagePath: string, url: string, referrer?: string) => boolean;
  /** @description 站点专用内容清理钩子。 */
  cleanHtml?: (context: RuleBasedDocPageContext) => void;
  /** @description 页面标题到搜索条目名称的映射。 */
  resolveName?: (context: RuleBasedDocEntryContext) => string;
  /** @description 页面路径到搜索条目类型的映射。 */
  resolveType?: (context: RuleBasedDocEntryContext) => string | undefined;
  /** @description 额外搜索条目收集逻辑。 */
  collectEntries?: (context: RuleBasedDocEntryContext) => SearchEntry[];
}

/**
 * @description 清理 MDN 标题和条目文本。
 * @param text 原始文本。
 * @returns 清理后的文本。
 */
export function sanitizeMdnText(text: string): string {
  return text.replace(/§/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 确保 URL 字符串以斜杠结尾。
 * @param url 原始 URL。
 * @returns 带尾斜杠的 URL。
 */
function ensureTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

/**
 * @description 规范化替换表中的 MDN 相对路径。
 * @param path 原始路径。
 * @returns 无首尾斜杠、无 html 后缀的路径。
 */
function normalizeMdnReplacementPath(path: string): string {
  return path.replace(/^\/+|\/+$/gu, '').replace(/\.html?$/iu, '') || 'index';
}

/**
 * @description 构建稳定的路径替换表。
 * @param replacements 用户传入的路径替换表。
 * @returns 规范化后的替换表。
 */
function createMdnPathReplacementMap(replacements: Record<string, string> = {}): Map<string, string> {
  return new Map(
    Object.entries(replacements).map(([from, to]) => [
      normalizeMdnReplacementPath(from),
      normalizeMdnReplacementPath(to)
    ])
  );
}

/**
 * @description 规范化 MDN URL，兼容旧路径、大小写编码和 hash/search。
 * @param url 原始 URL。
 * @param options MDN scraper 配置。
 * @returns 规范化后的 URL。
 */
function canonicalizeMdnUrl(url: string, options: MdnReferenceDefinitionOptions): string {
  const replacements = createMdnPathReplacementMap(options.pathReplacements);
  let nextUrl = options.rewriteUrl?.(url) ?? url;

  for (const prefix of options.legacyPrefixes ?? []) {
    nextUrl = nextUrl.replace(prefix, ensureTrailingSlash(options.baseUrl).replace(/\/$/u, ''));
  }

  nextUrl = nextUrl
    .replace(/%3A/giu, ':')
    .replace(/%40/giu, '@')
    .replace(/%2A/giu, '*');

  const parsed = new URL(nextUrl);
  parsed.hash = '';
  parsed.search = '';

  const basePath = new URL(options.baseUrl).pathname;
  if (parsed.pathname === basePath.replace(/\/$/u, '')) {
    parsed.pathname = basePath;
  }

  if (!isUrlInsideBaseUrl(options.baseUrl, parsed.toString())) {
    return parsed.toString();
  }

  const relativePath = toDocPath(options.baseUrl, parsed.toString());
  const replacedPath = replacements.get(relativePath) ?? relativePath;

  if (replacedPath === 'index') {
    parsed.pathname = new URL(options.baseUrl).pathname;
    return parsed.toString();
  }

  parsed.pathname = new URL(replacedPath, ensureTrailingSlash(options.baseUrl)).pathname;
  return parsed.toString();
}

/**
 * @description 判断 MDN URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @param referrer 来源 URL。
 * @param options MDN scraper 配置。
 * @returns 是否允许抓取。
 */
function shouldVisitMdnUrl(url: string, referrer: string | undefined, options: MdnReferenceDefinitionOptions): boolean {
  const pagePath = toDocPath(options.baseUrl, url);
  const skipPaths = new Set((options.skipPaths ?? []).map(normalizeMdnReplacementPath));

  if (skipPaths.has(pagePath) || /\.(?:json|md|txt)$/iu.test(pagePath)) {
    return false;
  }

  if ((options.skipPatterns ?? []).some((pattern) => pattern.test(pagePath))) {
    return false;
  }

  return options.shouldVisitPath?.(pagePath, url, referrer) ?? true;
}

/**
 * @description 从 MDN 页面页脚提取最近更新时间作为版本。
 * @param fetcher 内容获取器。
 * @param startUrl 文档起始页。
 * @param fallback 解析失败时返回的兜底版本。
 * @returns 版本时间字符串。
 */
async function resolveMdnVersionFromPage(
  fetcher: Fetcher,
  startUrl: string,
  fallback?: string
): Promise<string | undefined> {
  try {
    const html = await fetcher.fetchText(startUrl);
    return html.match(/article-footer__last-modified[\s\S]*?<time[^>]+datetime="([^"]+)"/iu)?.[1] ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * @description 选择 MDN 主内容容器。
 * @param context 页面转换上下文。
 * @returns 主内容容器。
 */
function resolveMdnContainer(context: PageTransformContext): Cheerio<AnyNode> {
  return getFirstMatchedContainer(context.$, ['#content', 'main', 'article']);
}

/**
 * @description 执行 MDN family 通用 HTML 清理与语义标注。
 * @param context 规则化页面上下文。
 * @param options MDN scraper 配置。
 * @returns 清理后的内容容器。
 */
function cleanMdnContainer(
  context: RuleBasedDocPageContext,
  options: MdnReferenceDefinitionOptions
): Cheerio<AnyNode> {
  const container = context.container;

  ensureHeadingIds(context.$, MDN_CONTENT_SELECTORS);
  normalizeHeadingHierarchy(context.$, MDN_CONTENT_SELECTORS);
  normalizeAdmonitions(context.$, 'main .notecard, main .admonition, article .notecard, article .admonition, #content .notecard, #content .admonition');
  annotateTables(context.$, 'main table, article table, #content table');
  annotateLists(context.$, 'main ul, main ol, article ul, article ol, #content ul, #content ol');

  container.find('.article-footer, mdn-content-feedback, .document-toc-container, .prevnext').remove();
  options.cleanHtml?.(context);
  rewriteInternalLinks(context.$, context.doc, context.url, MDN_LINK_SELECTORS);

  return container;
}

/**
 * @description 提取 MDN 页面主标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveMdnTitle(context: RuleBasedDocPageContext): string {
  return sanitizeMdnText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 创建 MDN family 文档定义。
 * @param options MDN scraper 配置。
 * @returns 可注册的文档定义。
 */
export function createMdnReferenceDefinition(options: MdnReferenceDefinitionOptions): DocDefinition {
  const startUrls = options.startUrls ?? [options.baseUrl];

  return createRuleBasedDocDefinition({
    id: options.id,
    name: options.name,
    slug: options.slug ?? options.id,
    type: 'mdn',
    baseUrl: options.baseUrl,
    startUrls,
    currentVersion: options.currentVersion,
    attribution: MDN_ATTRIBUTION,
    runExpectations: options.runExpectations,
    links: {
      home: options.baseUrl,
      code: `https://github.com/mdn/content/tree/main/${options.contentPath}`
    },
    canonicalizeUrl: (url) => canonicalizeMdnUrl(url, options),
    shouldVisit: (url, referrer) => shouldVisitMdnUrl(url, referrer, options),
    discoverLinkSelector: MDN_LINK_SELECTORS,
    resolveSourceVersion: (fetcher) => resolveMdnVersionFromPage(fetcher, startUrls[0]!),
    resolveVersion: (fetcher) => resolveMdnVersionFromPage(fetcher, startUrls[0]!, options.currentVersion),
    htmlFilters: [
      createRemoveNodesFilter(
        ['main script', 'main style', 'article script', 'article style', '#content script', '#content style'],
        'mdnRemoveScriptsAndStyles'
      ),
      createRemoveNodesFilter(
        ['section.Quick_links', '#Quick_Links', '.prevnext'],
        'mdnRemoveQuickLinks'
      ),
      createReplaceIframesWithLinksFilter(
        'main iframe, article iframe, #content iframe',
        'View example',
        'interactive-examples-link',
        'mdnReplaceIframes'
      )
    ],
    transform: {
      container: resolveMdnContainer,
      cleanHtml: (context) => cleanMdnContainer(context, options),
      titleResolver: resolveMdnTitle,
      descriptionResolver: (context) =>
        context.$('meta[name="description"]').attr('content')?.trim() || undefined,
      entryType: (context) => options.resolveType?.(context),
      rootEntryResolver: (context) => ({
        name: options.resolveName?.(context) ?? context.title,
        path: context.pagePath,
        type: options.resolveType?.(context),
        description: context.description
      }),
      collectEntries: options.collectEntries
    }
  });
}
