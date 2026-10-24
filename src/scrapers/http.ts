import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { collectScopedInternalLinks } from '../html-core/links.js';
import { rewriteInternalLinks } from '../html-core/links.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { MDN_ATTRIBUTION, sanitizeMdnText } from './mdn.js';

const HTTP_BASE_URL = 'https://developer.mozilla.org/en-US/docs/Web/HTTP/';
const IETF_BASE_URL = 'https://datatracker.ietf.org/doc/html/';
const HTTP_RFC_PATHS = ['rfc4918', 'rfc9110', 'rfc9111', 'rfc9112', 'rfc9113', 'rfc9114', 'rfc5023'];
const HTTP_START_URLS = [HTTP_BASE_URL, ...HTTP_RFC_PATHS.map((path) => `${IETF_BASE_URL}${path}`)];
const HTTP_RFC_PATH_SET = new Set(HTTP_RFC_PATHS);

/**
 * @description 判断 URL 是否为 datatracker RFC 页面。
 * @param url 页面 URL。
 * @returns 是否为 RFC 页面。
 */
function isHttpRfcUrl(url: string): boolean {
  return new URL(url).origin === new URL(IETF_BASE_URL).origin;
}

/**
 * @description 获取 HTTP 文档输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getHttpPagePath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(url);

  if (isHttpRfcUrl(url)) {
    return parsed.pathname.split('/').pop() ?? 'rfc';
  }

  const basePath = new URL(HTTP_BASE_URL).pathname;
  const relativePath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/, '');

  return relativePath.replace(/^\/+|\/+$/gu, '').replace(/\.html?$/iu, '') || 'index';
}

/**
 * @description 规范化 HTTP URL，迁移原版 Status/CORS/Reference 修正规则。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeHttpUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (isHttpRfcUrl(parsed.toString())) {
    return parsed.toString();
  }

  parsed.pathname = parsed.pathname
    .replace('/Web/HTTP/Access_control_CORS', '/Web/HTTP/CORS')
    .replace('/Web/HTTP/Headers/', '/Web/HTTP/Reference/Headers/')
    .replace('/Web/HTTP/Methods/', '/Web/HTTP/Reference/Methods/')
    .replace('/Web/HTTP/Status/', '/Web/HTTP/Reference/Status/');

  parsed.pathname = parsed.pathname.replace(/(\/Reference\/Status\/\d\d\d)_[^/]+$/u, '$1');

  if (parsed.pathname === HTTP_BASE_URL.replace(/\/$/u, '').replace(parsed.origin, '')) {
    parsed.pathname = new URL(HTTP_BASE_URL).pathname;
  }

  return parsed.toString();
}

/**
 * @description 判断 HTTP URL 是否在原版迁移范围内。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitHttpUrl(url: string): boolean {
  const parsed = new URL(url);

  if (isHttpRfcUrl(url)) {
    return HTTP_RFC_PATH_SET.has(parsed.pathname.split('/').pop() ?? '');
  }

  return parsed.origin === new URL(HTTP_BASE_URL).origin && parsed.pathname.startsWith(new URL(HTTP_BASE_URL).pathname);
}

/**
 * @description 选择 HTTP 页面内容容器。
 * @param context 页面上下文。
 * @returns 主体容器。
 */
function resolveHttpContainer(context: RuleBasedDocPageContext): Cheerio<AnyNode> {
  if (isHttpRfcUrl(context.url)) {
    const rfcContent = context.$('#content .rfchtml').first();
    return rfcContent.length ? rfcContent : context.$('#content').first();
  }

  const content = context.$('#content').first();
  return content.length ? content : context.$('main, article').first();
}

/**
 * @description 清理 MDN HTTP 页面中特有的 wrapper。
 * @param context 页面上下文。
 */
function cleanMdnHttpContainer(context: RuleBasedDocPageContext): void {
  context.container.find('.column-container, .column-half').each((_index, element) => {
    const node = context.$(element);
    node.before(node.children()).remove();
  });

  context.container.find('p > code + strong').each((_index, element) => {
    const strong = context.$(element);
    const code = strong.prev('code');
    if (/^[\s\d]+$/u.test(code.text())) {
      code.text(`${code.text().trim()} ${strong.text().trim()}`);
      strong.remove();
    }
  });

  context.container.find('strong > code').each((_index, element) => {
    const code = context.$(element);
    code.parent().before(code).remove();
  });
}

/**
 * @description 清理 datatracker RFC 页面。
 * @param context 页面上下文。
 */
function cleanHttpRfcContainer(context: RuleBasedDocPageContext): void {
  context.container.find(
    '.noprint, .invisible, span.grey, script, style, table.ears, .document-information, #toc, a[href^="#page-"]'
  ).remove();
  context.container.find('div, section').toArray().reverse().forEach((element) => {
    const wrapper = context.$(element);
    const heading = wrapper.children('h1, h2, h3, h4, h5, h6').first();
    const id = wrapper.attr('id');

    if (!heading.length) {
      return;
    }

    if (id && !heading.attr('id')) {
      heading.attr('id', id);
    }

    wrapper.before(wrapper.children()).remove();
  });
  context.container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    pre.replaceWith(context.$('<p></p>').text(pre.text().trim()));
  });
}


/**
 * @description 发现 HTTP 内部链接；datatracker RFC 页面按原版 skip_links 不继续扩展。
 * @param context 链接发现上下文。
 * @returns 可继续抓取的链接列表。
 */
function discoverHttpLinks(context: Parameters<NonNullable<DocDefinition['discoverLinks']>>[0]): string[] {
  if (isHttpRfcUrl(context.url)) {
    return [];
  }

  return collectScopedInternalLinks(context.$, context.doc, context.url, 'main a[href], article a[href], #content a[href]');
}

/**
 * @description 清理 HTTP 页面主体并重写内部链接。
 * @param context 页面上下文。
 * @returns 清洗后的容器。
 */
function cleanHttpContainer(context: RuleBasedDocPageContext): Cheerio<AnyNode> {
  const isRfcPage = isHttpRfcUrl(context.url);

  if (isRfcPage) {
    cleanHttpRfcContainer(context);
  } else {
    cleanMdnHttpContainer(context);
  }

  context.container.find('.article-footer, mdn-content-feedback, .document-toc-container, .prevnext').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: getHttpPagePath
  });

  return isRfcPage ? context.container.children() : context.container;
}

/**
 * @description 解析 HTTP 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveHttpTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'index') {
    return 'HTTP';
  }

  const headings = context.container.filter('h1').add(context.container.find('h1'));
  const firstHeading = sanitizeMdnText(headings.eq(0).text());
  const secondHeading = sanitizeMdnText(headings.eq(1).text());

  if (isHttpRfcUrl(context.url) && /^RFC\s+\d+$/iu.test(firstHeading) && secondHeading) {
    return `${firstHeading}: ${secondHeading}`;
  }

  return firstHeading || 'HTTP';
}

/**
 * @description 从 RFC 路径生成显示名。
 * @param pagePath 页面路径。
 * @returns RFC 显示名。
 */
function formatHttpRfcName(pagePath: string): string {
  return pagePath.replace(/^rfc/u, 'RFC ');
}

/**
 * @description 解析 HTTP 搜索条目名称。
 * @param context 条目上下文。
 * @returns 搜索条目名称。
 */
function resolveHttpName(context: RuleBasedDocEntryContext): string {
  const { pagePath, title } = context;

  if (HTTP_RFC_PATH_SET.has(pagePath)) {
    return `${formatHttpRfcName(pagePath)}: ${title.replace(/^RFC\s+\d+\s*:?\s*/iu, '').trim()}`;
  }

  if (pagePath === 'index') {
    return 'HTTP';
  }

  if (pagePath.startsWith('Reference/Status/')) {
    return sanitizeMdnText(context.container.find('code').first().text()) || (pagePath.split('/').pop() ?? title);
  }

  if (pagePath.startsWith('Reference/Headers/Content-Security-Policy')) {
    return sanitizeMdnText(title).replace(/^Content-Security-Policy\b/u, 'CSP: Content-Security-Policy');
  }

  return sanitizeMdnText(title)
    .replace(/^Basics of HTTP\.?\s*/u, '')
    .replace(/^Content-Security-Policy\./u, 'CSP.')
    .replace(/^HTTP\.\s*/u, '')
    .trim();
}

/**
 * @description 解析 HTTP 搜索条目类型。
 * @param context 条目上下文。
 * @returns 搜索条目类型。
 */
function resolveHttpType(context: RuleBasedDocEntryContext): string {
  const { pagePath } = context;

  if (HTTP_RFC_PATH_SET.has(pagePath)) {
    return resolveHttpName(context);
  }

  if (pagePath.startsWith('Reference/Headers/Content-Security-Policy')) {
    return 'CSP';
  }

  if (pagePath.startsWith('Reference/Headers')) {
    return 'Headers';
  }

  if (pagePath.startsWith('Reference/Methods')) {
    return 'Methods';
  }

  if (pagePath.startsWith('Reference/Status')) {
    return 'Status';
  }

  if (pagePath.startsWith('Basics_of_HTTP')) {
    return 'Guides: Basics';
  }

  return 'Guides';
}

/**
 * @description 从 RFC section 标题推导 entry 类型。
 * @param headingText 标题文本。
 * @param fallbackType 兜底类型。
 * @returns entry 类型。
 */
function resolveHttpRfcSectionType(headingText: string, fallbackType: string): string {
  if (/Header Fields/iu.test(headingText)) {
    return 'Headers';
  }

  if (/Status Codes/iu.test(headingText)) {
    return 'Status';
  }

  if (/Methods/iu.test(headingText)) {
    return 'Methods';
  }

  return fallbackType;
}

/**
 * @description 清理 RFC section 标题文本。
 * @param text 原始标题文本。
 * @returns 清理后的标题文本。
 */
function sanitizeHttpRfcSectionTitle(text: string): string {
  return sanitizeMdnText(text)
    .replace(/^\d+(?:\.\d+)*\.?\s*/u, '')
    .replace(/\.+\d*$/u, '')
    .trim();
}

/**
 * @description 从 RFC heading 提取章节编号，兼容旧 `section-*` 与当前 `name-*` 锚点。
 * @param id heading 锚点 ID。
 * @param rawTitle heading 原始标题。
 * @returns RFC 章节编号。
 */
function resolveHttpRfcSectionNumber(id: string | undefined, rawTitle: string): string {
  if (id?.startsWith('section-')) {
    return id.replace(/^section-/u, '');
  }

  return rawTitle.match(/^(\d+(?:\.\d+)*)\.?\s/u)?.[1] ?? '';
}

/**
 * @description 收集 RFC section 搜索条目。
 * @param context 条目上下文。
 * @returns RFC section 条目。
 */
function collectHttpRfcEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!HTTP_RFC_PATH_SET.has(context.pagePath)) {
    return [];
  }

  const rfcName = formatHttpRfcName(context.pagePath);
  let currentType = resolveHttpName(context);
  const entries: SearchEntry[] = [];

  context.container.filter('h2[id], h3[id], h4[id], h5[id]').add(
    context.container.find('h2[id], h3[id], h4[id], h5[id]')
  ).each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const rawTitle = sanitizeMdnText(heading.text());
    const title = sanitizeHttpRfcSectionTitle(rawTitle);
    const number = resolveHttpRfcSectionNumber(id, rawTitle);

    if (!id || !title || !number || number === 'abstract') {
      return;
    }

    if (/^\d+$/u.test(number)) {
      currentType = resolveHttpRfcSectionType(title, resolveHttpName(context));
    }

    entries.push({
      name: `${title} (${rfcName})`,
      path: `${context.pagePath}#${id}`,
      type: /^\d\d\d/u.test(title) ? 'Status' : currentType
    });
  });

  return entries;
}

/**
 * @description 解析 HTTP 文档版本，沿用 MDN 页面更新时间。
 * @param fetcher 远程获取器。
 * @returns 版本时间。
 */
async function resolveHttpVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText(HTTP_BASE_URL);
  return html.match(/article-footer[\s\S]*?<time[^>]+datetime="([^"]+)"/iu)?.[1] ?? undefined;
}

/**
 * @description HTTP 文档定义，迁移原版 `http.rb` 的 MDN + RFC 多源设计。
 */
export const httpDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'http',
  name: 'HTTP',
  slug: 'http',
  type: 'mdn',
  baseUrl: HTTP_BASE_URL,
  baseUrls: [IETF_BASE_URL],
  startUrls: HTTP_START_URLS,
  currentVersion: '2026-05-11',
  attribution: MDN_ATTRIBUTION,
  runExpectations: {
    minPageCount: 90,
    minEntryCount: 150,
    requiredPaths: ['index', 'Reference/Headers/Content-Security-Policy', 'Reference/Methods/GET', 'Reference/Status/404', 'rfc9110'],
    requiredTypes: ['Headers', 'Methods', 'Status', 'CSP'],
    requiredAttributionIncludes: ['MDN contributors', 'Creative Commons']
  },
  links: {
    home: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
    code: 'https://github.com/mdn/content/tree/main/files/en-us/web/http'
  },
  canonicalizeUrl: canonicalizeHttpUrl,
  shouldVisit: shouldVisitHttpUrl,
  discoverLinks: discoverHttpLinks,
  resolveSourceVersion: resolveHttpVersion,
  resolveVersion: resolveHttpVersion,
  transform: {
    container: (context) => resolveHttpContainer({
      ...context,
      container: context.$([]),
      pagePath: getHttpPagePath(context.doc, context.url)
    }),
    pathResolver: getHttpPagePath,
    cleanHtml: cleanHttpContainer,
    titleResolver: resolveHttpTitle,
    entryType: resolveHttpType,
    rootEntryResolver: (context) => ({
      name: resolveHttpName(context),
      path: context.pagePath,
      type: resolveHttpType(context),
      description: context.description
    }),
    collectEntries: collectHttpRfcEntries
  }
});
