import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const ELECTRON_BASE_URL = 'https://www.electronjs.org/docs/latest';
const ELECTRON_RELEASE = '20.0.0';
const ELECTRON_RELEASE_URL = 'https://api.github.com/repos/electron/electron/releases/latest';
const ELECTRON_ATTRIBUTION = [
  '&copy; GitHub Inc.',
  'Licensed under the MIT license.'
].join('<br>');
const ELECTRON_SKIP_PATHS = new Set(['guides', 'development', 'tutorial', 'versions', 'all']);

/**
 * @description 清理 Electron 文档文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeElectronText(text: string): string {
  return text.replace(/\u200b/gu, '').replace(/\s*#\s*$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 判断 URL path 是否为 Electron docs 根路径。
 * @param pathname URL pathname。
 * @returns 是否为根路径。
 */
function isElectronRootPath(pathname: string): boolean {
  return pathname === '/docs/latest' || pathname === '/docs/latest/';
}

/**
 * @description 规范化 Electron 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeElectronUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/\/api\/web-view-tag\/?$/u, '/api/webview-tag');

  if (isElectronRootPath(parsed.pathname)) {
    parsed.pathname = '/docs/latest';
  } else {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 将 Electron 文档 URL 转为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getElectronPagePath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(canonicalizeElectronUrl(url));

  if (isElectronRootPath(parsed.pathname)) {
    return 'index';
  }

  return parsed.pathname
    .replace(/^\/docs\/latest\/?/u, '')
    .replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 判断 Electron URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitElectronUrl(url: string): boolean {
  const pagePath = getElectronPagePath({ baseUrl: ELECTRON_BASE_URL } as DocDefinition, url);

  if (ELECTRON_SKIP_PATHS.has(pagePath)) {
    return false;
  }

  return pagePath !== 'history' && !pagePath.endsWith('/history');
}

/**
 * @description 还原原版 Electron 条目名称清理规则。
 * @param name 原始标题。
 * @returns 条目名称。
 */
function cleanElectronEntryName(name: string): string {
  return sanitizeElectronText(name)
    .replace(/^Class:\s*/u, '')
    .replace(/ Object$/u, '')
    .replace(/ Function$/u, '')
    .replace(/ Option$/u, '')
    .replace(/ Tag$/u, '');
}

/**
 * @description 提取 Electron 页面主标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveElectronTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'api') {
    return 'API';
  }

  return cleanElectronEntryName(context.container.find('h1, h2').first().text()) || context.doc.name;
}

/**
 * @description 推导 Electron 页面分类。
 * @param context 条目上下文。
 * @returns 页面分类。
 */
function resolveElectronType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath === 'api') {
    return 'API';
  }

  if (
    context.pagePath.startsWith('tutorial/') ||
    context.pagePath === 'glossary' ||
    context.pagePath === 'faq'
  ) {
    return 'Guides';
  }

  if (context.pagePath.startsWith('development/')) {
    return 'Guides: Development';
  }

  if (context.pagePath === 'api/synopsis' || context.pagePath === 'api/chrome-command-line-switches') {
    return 'API';
  }

  if (/ Object\s*$/u.test(sanitizeElectronText(context.container.find('h1, h2').first().text()))) {
    return 'API: Objects';
  }

  return context.title;
}

/**
 * @description 清理 Electron API heading code 为搜索条目名。
 * @param name 原始 code 文本。
 * @param pageTitle 当前页面标题。
 * @returns 条目名。
 */
function cleanElectronApiEntryName(name: string, pageTitle: string): string {
  const normalized = sanitizeElectronText(name)
    .replace(/\(.*\)/u, '()')
    .replace(/^new\s+/u, '');

  if (pageTitle === '<webview>' && !normalized.startsWith('<webview>')) {
    return `<webview ${normalized}>`;
  }

  return normalized;
}

/**
 * @description 收集 Electron API 页面 heading code 条目。
 * @param context 条目上下文。
 * @returns API entries。
 */
function collectElectronApiEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!context.pagePath.startsWith('api/')) {
    return [];
  }

  const entries: SearchEntry[] = [];

  context.container.find('h3 > code, h4 > code').each((_index, element) => {
    const node = context.$(element);
    const id = node.parent().attr('id');
    const name = cleanElectronApiEntryName(node.text(), context.title);

    if (!id || !name || name === context.title) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type: context.title,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 清理 Electron Docusaurus 页面主体。
 * @param context 页面上下文。
 */
function cleanElectronContainer(context: RuleBasedDocPageContext): void {
  context.$('.theme-doc-toc-desktop, .theme-doc-toc-mobile, .clean-btn').remove();
  context.container.find('footer').remove();

  normalizeTokenLineCodeBlocks(context.$, '.markdown pre');
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    node.text(node.text().trim());
    node.attr('data-language', 'javascript');
    node.removeAttr('class');
    node.removeAttr('style');
  });

  rewriteInternalLinks(context.$, context.doc, context.url, '.markdown a[href]', {
    pathResolver: getElectronPagePath
  });
}

/**
 * @description 获取 Electron 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveElectronVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(ELECTRON_RELEASE_URL);
  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description Electron 文档定义，迁移原版 `electron.rb`。
 */
export const electronDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'electron',
  name: 'Electron',
  slug: 'electron',
  type: 'simple',
  baseUrl: ELECTRON_BASE_URL,
  startUrls: [ELECTRON_BASE_URL],
  currentVersion: ELECTRON_RELEASE,
  release: ELECTRON_RELEASE,
  attribution: ELECTRON_ATTRIBUTION,
  runExpectations: {
    minPageCount: 200,
    minEntryCount: 1000,
    requiredPaths: ['index', 'tutorial/tutorial-prerequisites', 'development/build-instructions-gn', 'api/app', 'api/browser-window', 'api/webview-tag'],
    requiredTypes: ['Guides', 'Guides: Development', 'app', 'BrowserWindow', '<webview>', 'API: Objects'],
    requiredAttributionIncludes: ['GitHub Inc.', 'MIT license']
  },
  links: {
    home: 'https://www.electronjs.org/',
    code: 'https://github.com/electron/electron'
  },
  canonicalizeUrl: canonicalizeElectronUrl,
  shouldVisit: shouldVisitElectronUrl,
  discoverLinkSelector: 'nav.menu a.menu__link[href], .theme-doc-sidebar-menu a[href], .markdown a[href]',
  resolveVersion: resolveElectronVersion,
  transform: {
    container: ({ $ }) => $('.markdown').first(),
    pathResolver: getElectronPagePath,
    cleanHtml: cleanElectronContainer,
    titleResolver: resolveElectronTitle,
    descriptionResolver: (context) => context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: resolveElectronType,
    collectEntries: collectElectronApiEntries
  }
});
