import path from 'node:path';
import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import { getMatchingBaseUrl } from '../pipeline/base-urls.js';
import { toDocPathForDoc } from '../pipeline/path.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const EXPRESS_ATTRIBUTION =
  '&copy; 2017 StrongLoop, IBM, and other expressjs.com contributors.<br>Licensed under the Creative Commons Attribution-ShareAlike License v3.0.';
const EXPRESS_API_PATH = '/en/5x/api.html';
const EXPRESS_PATH_TYPES: Record<string, string> = {
  starter: 'Getting started',
  guide: 'Guide',
  advanced: 'Advanced topics'
};
const SKIPPED_API_HEADINGS = new Set(['Methods', 'Properties']);

/**
 * @description 清理 Express 文档标题与索引文本。
 * @param text 原始文本。
 * @returns 压缩空白后的文本。
 */
function sanitizeExpressText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}


/**
 * @description 转义纯文本，确保重建 pre 标签时不会注入 HTML。
 * @param text 原始文本。
 * @returns HTML 安全文本。
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

/**
 * @description 判断路径是否为当前 Express API 根页面。
 * @param pathname URL pathname。
 * @returns 是否为 API 根页。
 */
function isExpressApiPath(pathname: string): boolean {
  return pathname === EXPRESS_API_PATH || pathname === '/en/4x/api.html';
}

/**
 * @description 规范化 Express URL，避免 hash/search 与 API 根页路径重复。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeExpressUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (isExpressApiPath(parsed.pathname)) {
    parsed.pathname = EXPRESS_API_PATH;
  }

  return parsed.toString();
}

/**
 * @description 判断 Express URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitExpressUrl(url: string): boolean {
  const { pathname } = new URL(url);

  return (
    pathname === EXPRESS_API_PATH ||
    /^\/en\/(starter|guide|advanced)\/[^/]+\.html$/u.test(pathname)
  );
}

/**
 * @description 将 Express 页面路径转换为输出路径，API 根页固定为 index。
 * @param doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function resolveExpressPath(doc: DocDefinition, url: string): string {
  const pathname = new URL(url).pathname;

  return isExpressApiPath(pathname) ? 'index' : toDocPathForDoc(doc, url);
}

/**
 * @description 用子节点替换包装节点。
 * @param context 页面转换上下文。
 * @param selector 需要解包的选择器。
 */

/**
 * @description 判断链接是否应跳过本地化重写。
 * @param href 原始 href。
 * @returns 是否跳过。
 */
function shouldSkipExpressHref(href: string | undefined): boolean {
  return !href || href.startsWith('#') || href.startsWith('mailto:');
}

/**
 * @description 用 Express 自定义 pathResolver 重写内部链接，覆盖 API 根页 index 映射。
 * @param context 页面规则上下文。
 */
function rewriteExpressInternalLinks(context: RuleBasedDocPageContext): void {
  const currentPath = `${context.pagePath}.html`;

  context.$('#api-doc a[href], main a[href], .content a[href]').each((_index, element) => {
    const node = context.$(element);
    const href = node.attr('href');

    if (shouldSkipExpressHref(href)) {
      return;
    }

    const resolvedUrl = new URL(href!, context.url);
    const hash = resolvedUrl.hash;
    const canonicalUrl = context.doc.canonicalizeUrl?.(resolvedUrl.toString()) ?? resolvedUrl.toString();

    if (!getMatchingBaseUrl(context.doc, canonicalUrl)) {
      return;
    }

    const targetPath = `${resolveExpressPath(context.doc, canonicalUrl)}.html`;

    if (targetPath === currentPath && hash) {
      node.attr('href', hash);
      return;
    }

    const relativePath =
      path.posix.relative(path.posix.dirname(currentPath), targetPath) ||
      path.posix.basename(targetPath);
    node.attr('href', `${relativePath}${hash}`);
  });
}

function unwrapExpressNodes(context: PageTransformContext, selector: string): void {
  context.$(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 根据 navmenu 中的同级顺序给指南页标题补充 data-level。
 * @param context 页面规则上下文。
 */
function applyExpressNavLevel(context: RuleBasedDocPageContext): void {
  const leafName = `${context.pagePath.split('/').at(-1) ?? context.pagePath}.html`;
  const activeLink = context
    .$('#navmenu .submenu-content a[href]')
    .filter((_index, element) => {
      const href = context.$(element).attr('href') ?? '';
      return href.split('/').at(-1) === leafName;
    })
    .first();

  if (!activeLink.length) {
    return;
  }

  let level = 1;
  let previous = activeLink.parent().prev();

  while (previous.length) {
    level += 1;
    previous = previous.prev();
  }

  context.container.find('h1').first().attr('data-level', String(level));
}

/**
 * @description 规整 Express 代码块，去除 highlighter 包装并保留语言标记。
 * @param context 页面转换上下文。
 */
function normalizeExpressCodeBlocks(context: PageTransformContext): void {
  context.$('figure.highlight').each((_index, element) => {
    const node = context.$(element);
    const language = node.find('code[data-lang]').first().attr('data-lang') ?? 'javascript';

    node.replaceWith(
      `<pre data-language="${language}">${escapeHtml(node.text().trim())}</pre>`
    );
  });

  context.$('pre > code').each((_index, element) => {
    const code = context.$(element);
    const pre = code.parent();
    const language = code.attr('class')?.match(/language-(\w+)/u)?.[1] ?? 'javascript';

    pre.text(pre.text().trim());
    pre.attr('data-language', language);
    pre.removeAttr('class');
  });
}

/**
 * @description 清洗 Express 页面容器，覆盖 API 根页与 starter/guide/advanced 页面。
 * @param context 页面规则上下文。
 * @returns 清洗后的容器。
 */
function cleanExpressContainer(context: RuleBasedDocPageContext) {
  const rootPage = context.pagePath === 'index';

  applyExpressNavLevel(context);
  context.container.find('nav').remove();
  unwrapExpressNodes(context, '#api-doc section, main section, .content section, div.highlighter-rouge');
  context.container.find('h2 + a[name]').each((_index, element) => {
    const anchor = context.$(element);
    anchor.prev().attr('id', anchor.attr('name') ?? undefined);
    anchor.remove();
  });
  context.container.find('table[border]').removeAttr('border');
  context.container.find('script, style').remove();
  context.container.find('#menu').remove();

  if (rootPage) {
    context.container.find('> h1, > header').remove();
  }

  normalizeExpressCodeBlocks(context);
  context.container.find('a[href]').each((_index, element) => {
    const node = context.$(element);
    const href = node.attr('href');

    if (href) {
      node.attr('href', href.replace('/en/4x/api.html', EXPRESS_API_PATH));
    }
  });
  rewriteExpressInternalLinks(context);

  return context.container;
}

/**
 * @description 根据页面路径推导 Express 条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function getExpressEntryType(context: RuleBasedDocEntryContext): string | undefined {
  const prefix = context.pagePath.split('/')[0];

  return EXPRESS_PATH_TYPES[prefix];
}

/**
 * @description 解析 Express 页面标题，指南页会保留原版 data-level 前缀。
 * @param context 页面规则上下文。
 * @returns 页面标题。
 */
function resolveExpressTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'index') {
    return 'Express';
  }

  const h1 = context.container.find('h1').first();
  const title = sanitizeExpressText(h1.text()) || context.doc.name;
  const type = EXPRESS_PATH_TYPES[context.pagePath.split('/')[0]];
  const level = h1.attr('data-level');

  return type && level ? `${level}. ${title}` : title;
}

/**
 * @description 清理 Express API 方法名，保留 DevDocs 风格的 `()` 名称。
 * @param text 原始标题文本。
 * @returns 可搜索的方法名。
 */
function sanitizeExpressApiName(text: string): string {
  const name = sanitizeExpressText(text).replace(/\(.+\)/u, '()');

  return name;
}

/**
 * @description 收集 Express API 根页中的 h2/h3 API 条目。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectExpressApiEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (context.pagePath !== 'index') {
    return [];
  }

  const entries: SearchEntry[] = [];
  let type = 'Application';

  context.container.children('h2, h3').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const text = sanitizeExpressText(node.text());

    if (node.is('h2')) {
      type = text;

      if (text === 'Middleware' && id) {
        entries.push({ name: text, path: `${context.pagePath}#${id}`, type: 'Application' });
      }

      return;
    }

    if (!id || type === 'Middleware' || SKIPPED_API_HEADINGS.has(text)) {
      return;
    }

    entries.push({
      name: sanitizeExpressApiName(text),
      path: `${context.pagePath}#${id}`,
      type
    });
  });

  return entries;
}

/**
 * @description 获取 Express 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本。
 */
async function resolveExpressVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/express/latest'
  );

  return response.version;
}

/**
 * @description Express 文档定义，用于验证复杂原版 scraper 在当前架构中的迁移效率。
 */
export const expressDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'express',
  name: 'Express',
  type: 'express',
  baseUrl: 'https://expressjs.com/en/',
  startUrls: [
    'https://expressjs.com/en/5x/api.html',
    'https://expressjs.com/en/starter/installing.html',
    'https://expressjs.com/en/guide/routing.html',
    'https://expressjs.com/en/advanced/developing-template-engines.html'
  ],
  currentVersion: '5.2.1',
  attribution: EXPRESS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 20,
    minEntryCount: 100,
    requiredPaths: ['index', 'starter/installing', 'guide/routing', 'advanced/developing-template-engines'],
    requiredTypes: ['Getting started', 'Guide', 'Advanced topics', 'Application'],
    requiredAttributionIncludes: ['StrongLoop', 'Creative Commons']
  },
  links: {
    home: 'https://expressjs.com/',
    code: 'https://github.com/strongloop/express/'
  },
  canonicalizeUrl: canonicalizeExpressUrl,
  shouldVisit: shouldVisitExpressUrl,
  discoverLinkSelector: '#navmenu .submenu-content a[href], #api-doc a[href], main a[href], .content a[href]',
  resolveVersion: resolveExpressVersion,
  transform: {
    pathResolver: resolveExpressPath,
    container: ({ $ }) => $('#api-doc').first().length ? $('#api-doc').first() : $('main, .content').first(),
    cleanHtml: cleanExpressContainer,
    titleResolver: resolveExpressTitle,
    entryType: getExpressEntryType,
    rootEntryResolver: (context) => ({
      name: context.title,
      path: context.pagePath,
      type: getExpressEntryType(context),
      description: context.description
    }),
    collectEntries: collectExpressApiEntries
  }
});
