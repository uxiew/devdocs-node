import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const KOA_RELEASE = '3.0.0';
const KOA_BASE_URL = `https://github.com/koajs/koa/blob/v${KOA_RELEASE}/docs/`;
const KOA_INITIAL_PATHS = [
  'error-handling.md',
  'faq.md',
  'guide.md',
  'koa-vs-express.md',
  'migration.md',
  'troubleshooting.md',
  'api/index.md',
  'api/context.md',
  'api/request.md',
  'api/response.md'
];
const KOA_ATTRIBUTION = [
  '&copy; 2020 Koa contributors',
  'Licensed under the MIT License.'
].join('<br>');
const KOA_INTRODUCTION_HTML = [
  '<h1>Koa</h1>',
  '<h2 id="introduction">Introduction</h2>',
  '<p>Expressive HTTP middleware framework for node.js to make web applications and APIs more enjoyable to write.</p>',
  '<p>Koa is not bundled with any middleware.</p>'
].join('');

/**
 * @description 清理 Koa 标题和索引文本。
 * @param text 原始文本。
 * @returns 归一化后的文本。
 */
function sanitizeKoaText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 从当前 GitHub Markdown heading anchor 中解析稳定的 hash id。
 * @param anchorId GitHub anchor 自身 id，例如 user-content-ctxthrowmsg。
 * @param anchorHref GitHub anchor href，例如 #ctxthrowmsg。
 * @returns 可用于标题元素的 hash id。
 */
function resolveKoaHeadingId(anchorId: string | undefined, anchorHref: string | undefined): string | undefined {
  const hrefId = anchorHref?.trim().startsWith('#') ? anchorHref.trim().slice(1) : undefined;
  const fallbackId = anchorId?.trim().replace(/^user-content-/u, '');
  const id = hrefId || fallbackId;

  return id || undefined;
}

/**
 * @description 将 Koa GitHub docs URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getKoaPagePath(_doc: DocDefinition, url: string): string {
  const pathname = new URL(url).pathname;
  const basePath = new URL(KOA_BASE_URL).pathname;
  const relativePath = pathname.startsWith(basePath)
    ? pathname.slice(basePath.length)
    : pathname.replace(/^\/+/, '');

  return relativePath.replace(/\.md$/iu, '').replace(/^\/+|\/+$/gu, '') || 'api/index';
}

/**
 * @description 规范化 Koa 文档 URL。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeKoaUrl(url: string): string {
  let nextUrl = url.replace('https://koajs.com/#error-handling', `${KOA_BASE_URL}error-handling.md`);
  const parsed = new URL(nextUrl);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.origin === 'https://github.com' && parsed.pathname.startsWith(new URL(KOA_BASE_URL).pathname)) {
    if (!parsed.pathname.endsWith('.md') && !parsed.pathname.endsWith('.gif')) {
      parsed.pathname = `${parsed.pathname.replace(/\/+$/u, '')}.md`;
    }
  }

  nextUrl = parsed.toString();
  return nextUrl;
}

/**
 * @description 判断 Koa 文档 URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitKoaUrl(url: string): boolean {
  const parsed = new URL(url);

  return parsed.pathname.startsWith(new URL(KOA_BASE_URL).pathname) && !parsed.pathname.endsWith('.gif');
}

/**
 * @description 缩小 Koa API 根页标题级别并补充简介。
 * @param context 规则化页面上下文。
 */
function fixKoaHomePage(context: RuleBasedDocPageContext): void {
  for (let level = 5; level >= 1; level -= 1) {
    context.container.find(`h${level}`).each((_index, element) => {
      element.tagName = `h${level + 1}`;
    });
  }

  context.container.prepend(KOA_INTRODUCTION_HTML);
}

/**
 * @description 兼容当前 GitHub Markdown DOM：heading 无 id，id 位于相邻 a.anchor。
 * @param context 规则化页面上下文。
 */
function normalizeKoaMarkdownHeadingIds(context: RuleBasedDocPageContext): void {
  context.container.find('.markdown-heading').each((_index, element) => {
    const wrapper = context.$(element);
    const heading = wrapper.children('h1, h2, h3, h4, h5, h6').first();

    if (heading.length === 0 || heading.attr('id')) {
      return;
    }

    const anchor = wrapper.children('a.anchor').first();
    const id = resolveKoaHeadingId(anchor.attr('id'), anchor.attr('href'));

    if (id) {
      heading.attr('id', id);
    }
  });
}

/**
 * @description 清洗 Koa GitHub Markdown HTML。
 * @param context 规则化页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanKoaContainer(context: RuleBasedDocPageContext) {
  if (context.pagePath === 'api/index') {
    fixKoaHomePage(context);
  }

  normalizeKoaMarkdownHeadingIds(context);
  context.container.find('pre[data-language="shell"]').attr('data-language', 'bash');
  rewriteInternalLinks(context.$, context.doc, context.url, '.markdown-body a[href]', {
    pathResolver: getKoaPagePath
  });

  return context.container;
}

/**
 * @description 解析 Koa 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveKoaTitle(context: RuleBasedDocPageContext): string {
  return sanitizeKoaText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 根据 Koa 页面路径推导条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveKoaType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath === 'api/index') {
    return 'API';
  }

  if (context.pagePath.startsWith('api/')) {
    return context.title;
  }

  return 'Guides';
}

/**
 * @description 收集 Koa API 页小节索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectKoaEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!context.pagePath.startsWith('api/')) {
    return [];
  }

  const entries: SearchEntry[] = [];
  let type = context.title;

  /**
   * API 根页会先整体下调标题层级：原始 h2/h3 变为 h3/h4。
   * 因此这里同时采集 h4，避免方法级条目在清洗后丢失。
   */
  context.container.find('h2[id], h3[id], h4[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const rawName = sanitizeKoaText(node.text());

    if (!id || rawName === 'API' || (context.pagePath === 'api/index' && !rawName.includes('.'))) {
      return;
    }

    const name = rawName.replace(/\(.*\)$/u, '()');

    if (type === 'Koa' && name.includes('.')) {
      type = 'API';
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
 * @description 获取 Koa 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveKoaVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/koa/latest');
  return response.version;
}

/**
 * @description Koa 当前版本文档定义，迁移原版 GitHub Markdown docs。
 */
export const koaDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'koa',
  name: 'Koa',
  slug: 'koa',
  type: 'koa',
  baseUrl: KOA_BASE_URL,
  startUrls: KOA_INITIAL_PATHS.map((path) => `${KOA_BASE_URL}${path}`),
  currentVersion: KOA_RELEASE,
  release: KOA_RELEASE,
  attribution: KOA_ATTRIBUTION,
  runExpectations: {
    minPageCount: 8,
    minEntryCount: 20,
    requiredPaths: ['api/index', 'api/context', 'api/request', 'api/response'],
    requiredTypes: ['API', 'Context', 'Request', 'Response', 'Guides'],
    requiredAttributionIncludes: ['Koa contributors', 'MIT License']
  },
  links: {
    home: 'https://koajs.com/',
    code: 'https://github.com/koajs/koa'
  },
  canonicalizeUrl: canonicalizeKoaUrl,
  shouldVisit: shouldVisitKoaUrl,
  discoverLinkSelector: '.markdown-body a[href]',
  resolveVersion: resolveKoaVersion,
  transform: {
    container: '.markdown-body',
    pathResolver: getKoaPagePath,
    cleanHtml: cleanKoaContainer,
    titleResolver: resolveKoaTitle,
    entryType: resolveKoaType,
    collectEntries: collectKoaEntries
  }
});
