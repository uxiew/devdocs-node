import type { DocDefinition, SearchEntry } from '../domain/contracts.js';
import { getRunMap } from '../runtime/run-state.js';
import { rewriteInternalLinks } from '../html-core/links.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const MAN_BASE_URL = 'https://man7.org/linux/man-pages/';
const MAN_ATTRIBUTION = 'Linux man-pages project documentation.';
const MAN_TYPES = Symbol('manTypes');

/**
 * @description 清理 man page 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeManText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Linux man-pages URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeManUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  return parsed.toString();
}

/**
 * @description 判断 Linux man-pages URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitManUrl(url: string): boolean {
  const pagePath = new URL(url).pathname
    .replace(new URL(MAN_BASE_URL).pathname, '')
    .replace(/\.html$/u, '')
    .replace(/^\/+|\/+$/gu, '');

  return pagePath === 'dir_by_project' || /^man\d[^/]*\/.+/u.test(pagePath);
}

/**
 * @description 将 URL 转为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getManPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(new URL(MAN_BASE_URL).pathname, '')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'dir_by_project'
  );
}

/**
 * @description 从目录页构建 man page 到项目分类的映射。
 * @param context 页面上下文。
 */
function buildManTypes(context: RuleBasedDocPageContext): void {
  if (context.pagePath !== 'dir_by_project') {
    return;
  }

  const manTypes = getRunMap<string, string>(context, MAN_TYPES);
  manTypes.clear();
  let currentType: string | undefined;

  context.container.find('*').each((_index, element) => {
    const node = context.$(element);

    if (element.tagName === 'h2') {
      currentType = sanitizeManText(node.text());
      return;
    }

    if (element.tagName === 'a' && currentType) {
      const href = node.attr('href');

      if (href?.startsWith('man')) {
        manTypes.set(href.replace(/\.html$/u, ''), currentType);
      }
    }
  });
}

/**
 * @description 清洗 Linux man-pages 页面。
 * @param context 页面上下文。
 */
function cleanManContainer(context: RuleBasedDocPageContext): void {
  buildManTypes(context);
  context.container
    .find(
      [
        '.page-top',
        '.nav-bar',
        '.nav-end',
        '.sec-table',
        'a[href="#top_of_page"]',
        '.end-man-text',
        '.start-footer',
        '.footer',
        '.end-footer',
        '.statcounter',
        'form[action="https://www.google.com/search"]'
      ].join(', ')
    )
    .remove();
  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getManPagePath(url)
  });
}

/**
 * @description 推导 Linux man-pages 条目名称。
 * @param context 条目上下文。
 * @returns 条目名。
 */
function resolveManRootEntry(context: RuleBasedDocEntryContext): SearchEntry {
  let name: string;

  if (context.pagePath.startsWith('man')) {
    name = context.pagePath.split('/').pop()?.replace(/\.(\d[^.]*)$/u, ' ($1)') ?? context.title;
  } else {
    name = sanitizeManText(context.container.find('h1').first().text()).replace(' — Linux manual page', '');
  }

  return {
    name,
    path: context.pagePath,
    type: resolveManType(context),
    description: context.description
  };
}

/**
 * @description 推导 Linux man-pages 条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveManType(context: RuleBasedDocEntryContext): string {
  return getRunMap<string, string>(context, MAN_TYPES).get(context.pagePath) ?? 'Linux manual page';
}

/**
 * @description Linux man-pages 文档定义，迁移原版 `man.rb`。
 */
export const manDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'man',
  name: 'Linux man pages',
  slug: 'man',
  type: 'simple',
  baseUrl: MAN_BASE_URL,
  startUrls: [`${MAN_BASE_URL}dir_by_project.html`],
  attribution: MAN_ATTRIBUTION,
  runExpectations: {
    minPageCount: 1000,
    minEntryCount: 1000,
    requiredPaths: ['dir_by_project', 'man2/open', 'man3/printf'],
    requiredTypes: ['Linux manual page'],
    requiredAttributionIncludes: ['Linux man-pages']
  },
  links: {
    home: MAN_BASE_URL
  },
  canonicalizeUrl: canonicalizeManUrl,
  shouldVisit: shouldVisitManUrl,
  discoverLinkSelector: 'a[href]',
  transform: {
    container: ({ $ }) => $('body').first(),
    pathResolver: (_doc, url) => getManPagePath(url),
    cleanHtml: cleanManContainer,
    titleResolver: (context) =>
      sanitizeManText(context.container.find('h1').first().text()) || context.doc.name,
    rootEntryResolver: resolveManRootEntry
  }
});
