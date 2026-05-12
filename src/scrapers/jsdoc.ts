import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const JSDOC_RELEASE = '3.6.7';
const JSDOC_BASE_URL = 'https://jsdoc.app/';
const JSDOC_ATTRIBUTION = [
  '&copy; 2011&ndash;2017 the contributors to the JSDoc 3 documentation project',
  'Licensed under the Creative Commons Attribution-ShareAlike Unported License v3.0.'
].join('<br>');

/**
 * @description 清理 JSDoc 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeJSDocText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 JSDoc 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeJSDocUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/index.html') {
    parsed.pathname = '/';
  } else if (parsed.pathname !== '/') {
    parsed.pathname = parsed.pathname
      .replace(/\.html?$/iu, '')
      .replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 将 JSDoc 页面 URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getJSDocPagePath(url: string): string {
  const pathname = new URL(canonicalizeJSDocUrl(url)).pathname;

  return pathname.replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 判断 JSDoc 页面是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitJSDocUrl(url: string): boolean {
  return getJSDocPagePath(url) !== 'about-license-jsdoc3';
}

/**
 * @description 从代码块 class 中提取语言。
 * @param className class 属性。
 * @returns 语言名。
 */
function extractJSDocCodeLanguage(className: string | undefined): string | undefined {
  return className?.match(/(?:lang|language)-([a-z0-9-]+)/iu)?.[1];
}

/**
 * @description 将代码块规整为 DevDocs 可消费的纯文本代码。
 * @param context 页面上下文。
 */
function normalizeJSDocCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.prettyprint').each((_index, element) => {
    const node = context.$(element);
    const language = extractJSDocCodeLanguage(node.attr('class'));

    node.text(node.text());
    node.removeAttr('class');

    if (language) {
      node.attr('data-language', language);
    }
  });

  context.container.find('pre > code').each((_index, element) => {
    const code = context.$(element);
    const pre = code.parent();
    const language = extractJSDocCodeLanguage(code.attr('class'));

    if (!language) {
      return;
    }

    pre.text(code.text());
    pre.attr('data-language', language);
    pre.removeAttr('class');
  });
}

/**
 * @description 将 figure/figcaption 转换为原版 DevDocs 的示例标题结构。
 * @param context 页面上下文。
 */
function unwrapJSDocFigures(context: RuleBasedDocPageContext): void {
  context.container.find('figcaption').each((_index, element) => {
    const caption = context.$(element);
    const heading = context.$('<div></div>');

    heading.addClass('_pre-heading');
    heading.html(caption.html() ?? caption.text());
    caption.replaceWith(heading);
  });

  context.container.find('figure').each((_index, element) => {
    const figure = context.$(element);
    figure.replaceWith(figure.contents());
  });
}

/**
 * @description 清洗 JSDoc 页面主体。
 * @param context 页面上下文。
 */
function cleanJSDocContainer(context: RuleBasedDocPageContext): void {
  if (context.pagePath === 'index') {
    context.container.find('h1').first().text('JSDoc');
  }

  normalizeJSDocCodeBlocks(context);
  unwrapJSDocFigures(context);
  context.container.find('script, style').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, 'article a[href]', {
    pathResolver: (_doc, url) => getJSDocPagePath(url)
  });
}

/**
 * @description 基于当前 JSDoc slug 推断缺失 h1 的 tag 页面标题。
 * @param pagePath 输出路径。
 * @returns 推断标题。
 */
function inferJSDocTitleFromPath(pagePath: string): string {
  if (pagePath.startsWith('tags-inline-')) {
    return `{@${pagePath.replace(/^tags-inline-/u, '')}}`;
  }

  if (pagePath.startsWith('tags-')) {
    return `@${pagePath.replace(/^tags-/u, '')}`;
  }

  return 'JSDoc';
}

/**
 * @description 生成原版 JSDoc entries 名称。
 * @param context 条目上下文。
 * @returns 条目名称。
 */
function resolveJSDocTitle(context: RuleBasedDocPageContext): string {
  const heading = sanitizeJSDocText(context.container.find('h1').first().text());
  const name = heading || inferJSDocTitleFromPath(context.pagePath);

  if (!name.includes('@') && !name.includes('JSDoc')) {
    return `JSDoc: ${name}`;
  }

  return name;
}

/**
 * @description 按原版 JSDoc slug 规则分类。
 * @param context 条目上下文。
 * @returns 类型名称。
 */
function resolveJSDocEntryType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('about-')) {
    return 'Getting Started';
  }

  if (context.pagePath.startsWith('plugins-')) {
    return 'Plugins';
  }

  if (context.pagePath.startsWith('howto-')) {
    return 'Examples';
  }

  if (context.pagePath.startsWith('tags-inline-')) {
    return 'Inline Tags';
  }

  if (context.pagePath.startsWith('tags-')) {
    return 'Tags';
  }

  return 'Miscellaneous';
}

/**
 * @description 从 npm registry 获取 JSDoc 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveJSDocVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/jsdoc/latest'
  );

  return response.version;
}

/**
 * @description JSDoc 文档定义，迁移原版 `jsdoc.rb`。
 */
export const jsdocDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'jsdoc',
  name: 'JSDoc',
  slug: 'jsdoc',
  type: 'simple',
  baseUrl: JSDOC_BASE_URL,
  startUrls: [JSDOC_BASE_URL],
  currentVersion: JSDOC_RELEASE,
  release: JSDOC_RELEASE,
  attribution: JSDOC_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 80,
    requiredPaths: ['index', 'about-getting-started', 'tags-param', 'tags-inline-link'],
    requiredTypes: ['Getting Started', 'Tags', 'Inline Tags', 'Plugins'],
    requiredAttributionIncludes: ['contributors to the JSDoc 3 documentation project', 'Creative Commons Attribution-ShareAlike']
  },
  links: {
    home: 'https://jsdoc.app/',
    code: 'https://github.com/jsdoc/jsdoc'
  },
  canonicalizeUrl: canonicalizeJSDocUrl,
  shouldVisit: shouldVisitJSDocUrl,
  discoverLinkSelector: 'article a[href]',
  resolveVersion: resolveJSDocVersion,
  transform: {
    container: 'article',
    pathResolver: (_doc, url) => getJSDocPagePath(url),
    cleanHtml: cleanJSDocContainer,
    titleResolver: resolveJSDocTitle,
    entryType: resolveJSDocEntryType
  }
});
