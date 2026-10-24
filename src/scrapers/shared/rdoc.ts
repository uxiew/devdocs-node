import path from 'node:path';
import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LinkDiscoveryContext, SearchEntry } from '../../domain/contracts.js';
import { rewriteInternalLinks } from '../../html-core/links.js';
import type { RuleBasedDocEntryContext, RuleBasedDocPageContext } from '../rule-based-doc.js';

/**
 * @description RDoc URL 规则配置。
 */
export interface RdocUrlOptions {
  baseUrl: string;
  rootPath: string;
  skipPaths?: Set<string>;
  skipPatterns?: RegExp[];
}

const IGNORED_METHODS = new Set(['version', 'gem_version']);

/**
 * @description 压缩文本空白。
 * @param text 原始文本。
 * @returns 清理后的文本。
 */
export function sanitizeRdocText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 计算 RDoc URL 对应的相对文件路径。
 * @param url 页面 URL。
 * @param options RDoc URL 规则。
 * @returns 带 `.html` 后缀的相对文件路径。
 */
export function getRdocFilePath(url: string, options: RdocUrlOptions): string {
  const parsed = new URL(url, options.baseUrl);
  const basePath = new URL(options.baseUrl).pathname;
  const rawPath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/, '');
  let filePath = decodeURIComponent(rawPath).replace(/^\/+|\/+$/gu, '') || `${options.rootPath}.html`;

  if (!filePath.endsWith('.html')) {
    filePath = `${filePath}.html`;
  }

  return filePath;
}

/**
 * @description 计算 RDoc URL 对应的产物路径。
 * @param url 页面 URL。
 * @param options RDoc URL 规则。
 * @returns 不带扩展名的产物路径。
 */
export function getRdocPagePath(url: string, options: RdocUrlOptions): string {
  return getRdocFilePath(url, options).replace(/\.html$/iu, '') || options.rootPath;
}

/**
 * @description 规范化 RDoc URL。
 * @param url 原始 URL。
 * @param options RDoc URL 规则。
 * @returns 规范化后的 URL。
 */
export function canonicalizeRdocUrl(url: string, options: RdocUrlOptions): string {
  const parsed = new URL(url, options.baseUrl);
  const base = new URL(options.baseUrl);

  parsed.hash = '';
  parsed.search = '';

  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) {
    return parsed.toString();
  }

  parsed.pathname = path.posix.join(base.pathname, getRdocFilePath(parsed.toString(), options));
  return parsed.toString();
}

/**
 * @description 判断 RDoc URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @param options RDoc URL 规则。
 * @returns 是否抓取。
 */
export function shouldVisitRdocUrl(url: string, options: RdocUrlOptions): boolean {
  const parsed = new URL(url, options.baseUrl);
  const base = new URL(options.baseUrl);

  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) {
    return false;
  }

  const filePath = getRdocFilePath(parsed.toString(), options);
  const pagePath = filePath.replace(/\.html$/iu, '');

  if (options.skipPaths?.has(filePath) || options.skipPaths?.has(pagePath)) {
    return false;
  }

  if (options.skipPatterns?.some((pattern) => pattern.test(filePath) || pattern.test(pagePath))) {
    return false;
  }

  return filePath.endsWith('.html');
}

/**
 * @description 从 RDoc 根页收集页面和类链接，避免 method anchor 造成重复抓取。
 * @param context 链接发现上下文。
 * @param options RDoc URL 规则。
 * @returns 待抓取链接。
 */
export function discoverRdocRootLinks(context: LinkDiscoveryContext, options: RdocUrlOptions): string[] {
  if (getRdocPagePath(context.url, options) !== options.rootPath) {
    return [];
  }

  const links = new Set<string>();
  const selector = '#navigation a[href], main li.file > a[href], main li.class > a[href]';

  context.$(selector).each((_index, element) => {
    const href = context.$(element).attr('href');

    if (!href || href.startsWith('#') || href.startsWith('mailto:')) {
      return;
    }

    try {
      links.add(new URL(href, context.url).toString());
    } catch {
      // RDoc 生成物里可能存在残缺 href，和原版一样跳过。
    }
  });

  return [...links];
}

/**
 * @description 清理 RDoc 根页。
 * @param context 页面上下文。
 */
function cleanRdocRoot(context: RuleBasedDocPageContext): void {
  context.container.find('#methods + ul, li > ul').remove();
  context.container.find('li > span').each((_index, element) => {
    context.$(element).parent().remove();
  });
}

/**
 * @description 移动 RDoc 方法源码并标记语言。
 * @param context 页面上下文。
 */
function normalizeRdocSourceBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.method-source-code').each((_index, element) => {
    const node = context.$(element);
    const methodRoot = node.parents('.method-detail').first();
    const header = methodRoot.find('.method-header').first();
    const pre = node.find('pre').first();

    if (header.length) {
      header.after(node);
    }

    if (pre.length) {
      pre.attr('class', pre.find('.ruby-keyword').length ? 'ruby' : 'c');
    }
  });

  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const className = node.attr('class') ?? '';

    node.text(node.text().trim());
    if (className === 'c') {
      node.attr('data-language', 'c');
    } else if (className.includes('ruby')) {
      node.attr('data-language', 'ruby');
    }
  });
}

/**
 * @description 清理 RDoc 非根页。
 * @param context 页面上下文。
 */
function cleanRdocPage(context: RuleBasedDocPageContext): void {
  context.container.find('hr, ol[role="navigation"], .method-controls').remove();
  context.container.find('h1 > span, h2 > span, h3 > span, h4 > span, h5 > span, h6 > span').remove();
  context.container.find('.method-detail').each((_index, element) => {
    const node = context.$(element);
    const heading = node.find('.method-heading').first();

    if (heading.length && node.attr('id')) {
      heading.attr('id', node.attr('id'));
      node.removeAttr('id');
    }
  });
  context.container.find('.method-click-advice').each((_index, element) => {
    element.tagName = 'a';
    context.$(element).text('Show source');
  });
  normalizeRdocSourceBlocks(context);
}

/**
 * @description 清洗 RDoc 主体并重写内部链接。
 * @param context 页面上下文。
 * @param options RDoc URL 规则。
 * @returns 清洗后的主体。
 */
export function cleanRdocContainer(context: RuleBasedDocPageContext, options: RdocUrlOptions): Cheerio<AnyNode> {
  if (context.pagePath === options.rootPath) {
    cleanRdocRoot(context);
  } else {
    cleanRdocPage(context);
  }

  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getRdocPagePath(url, options)
  });

  return context.container;
}

/**
 * @description 解析 RDoc 页面标题。
 * @param context 页面上下文。
 * @param rootTitle 根页标题。
 * @returns 页面标题。
 */
export function resolveRdocTitle(context: RuleBasedDocPageContext, rootTitle?: string): string {
  if (rootTitle) {
    return rootTitle;
  }

  const title = sanitizeRdocText(context.container.find('h1, h2').first().text())
    .replace(/[¶↑]/gu, '')
    .replace(/^class\s+/u, '')
    .replace(/^module\s+/u, '');

  return title || context.doc.name;
}

/**
 * @description 解析 RDoc 默认类型。
 * @param name 条目名称。
 * @param container 页面主体。
 * @returns 类型。
 */
export function resolveRdocType(name: string, container: Cheerio<AnyNode>): string {
  const namespace = name.replace(/::.*/u, '');

  if (namespace !== name) {
    return namespace;
  }

  const parent = sanitizeRdocText(container.find('.meta-parent').first().text());
  return name.endsWith('Error') || parent.endsWith('Error') || parent.endsWith('Exception')
    ? 'Errors'
    : name;
}

/**
 * @description 从 RDoc 方法区收集额外搜索条目。
 * @param context 条目上下文。
 * @returns 方法搜索条目。
 */
export function collectRdocMethodEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.container.find('.method-detail, .method-title[id^="method-"]').each((_index, element) => {
    const node = context.$(element);
    const id =
      node.attr('id') ??
      node.find('.method-heading').first().attr('id') ??
      node.find('.method-title[id^="method-"]').first().attr('id');

    if (!id) {
      return;
    }

    let methodName = id.replace(/^\w+?-./u, '').replace(/^-(?!\d)/u, '');
    methodName = methodName.replace(/-/gu, '%');

    try {
      methodName = decodeURIComponent(methodName);
    } catch {
      return;
    }

    if (methodName.startsWith('_') || IGNORED_METHODS.has(methodName)) {
      return;
    }

    const separator = /^\w+-c-/u.test(id) ? '::' : '#';
    const name = `${context.title}${separator}${methodName}`;

    if (!entries.some((entry) => entry.name === name)) {
      entries.push({ name, path: `${context.pagePath}#${id}`, type: context.title });
    }
  });

  return entries;
}
