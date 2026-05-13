import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createVersionedDocs } from './versioned-doc.js';

const SOCKET_IO_RELEASE = '4.5.2';
const SOCKET_IO_VERSION = '4';
const SOCKET_IO_BASE_URL = `https://socket.io/docs/v${SOCKET_IO_VERSION}/`;
const SOCKET_IO_ATTRIBUTION = [
  '&copy; 2014&ndash;2021 Automattic',
  'Licensed under the MIT License.'
].join('<br>');
const SOCKET_IO_SKIP_PATHS = new Set(['faq', 'glossary']);

/**
 * @description 清理 Socket.IO 文档文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeSocketIoText(text: string): string {
  return text.replace(/\u200b/gu, '').replace(/\s*#\s*$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 从 URL 中解析 Socket.IO 文档主版本。
 * @param url 页面 URL。
 * @returns 主版本号。
 */
function getSocketIoVersionFromUrl(url: string): string {
  return new URL(url).pathname.match(/^\/docs\/v(\d+)(?:\/|$)/u)?.[1] ?? SOCKET_IO_VERSION;
}

/**
 * @description 规范化 Socket.IO 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeSocketIoUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  const version = getSocketIoVersionFromUrl(parsed.toString());
  const versionRoot = `/docs/v${version}`;

  if (parsed.pathname === versionRoot) {
    parsed.pathname = `${versionRoot}/`;
  } else if (parsed.pathname.startsWith(`${versionRoot}/`) && parsed.pathname !== `${versionRoot}/`) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 将 Socket.IO 文档 URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getSocketIoPagePath(url: string): string {
  const parsed = new URL(canonicalizeSocketIoUrl(url));
  const version = getSocketIoVersionFromUrl(parsed.toString());
  const relativePath = parsed.pathname
    .replace(new RegExp(`^/docs/v${version}/?`, 'u'), '')
    .replace(/^\/+|\/+$/gu, '');

  return relativePath || 'index';
}

/**
 * @description 判断 Socket.IO 文档 URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitSocketIoUrl(url: string): boolean {
  return !SOCKET_IO_SKIP_PATHS.has(getSocketIoPagePath(url));
}

/**
 * @description 判断页面是否为 v2 文档。
 * @param context 条目上下文。
 * @returns 是否为 v2。
 */
function isSocketIoV2(context: RuleBasedDocEntryContext): boolean {
  return (context.doc.version ?? getSocketIoVersionFromUrl(context.url)) === '2';
}

/**
 * @description 按原版 Socket.IO slug 规则分类页面。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveSocketIoEntryType(context: RuleBasedDocEntryContext): string {
  if (!isSocketIoV2(context) && /(?:events|room|emit)/u.test(context.pagePath)) {
    return 'Events';
  }

  return 'Guides';
}

/**
 * @description 清理 Socket.IO 代码块。
 * @param context 页面上下文。
 */
function normalizeSocketIoCodeBlocks(context: RuleBasedDocPageContext): void {
  normalizeTokenLineCodeBlocks(context.$, 'article .theme-doc-markdown pre');

  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const language =
      node.attr('data-language') ??
      (node.text().trim().startsWith('<') ? 'html' : 'javascript');
    const themeBlock = node.parents('.theme-code-block').first();

    node.text(node.text().trim());
    node.attr('data-language', language);
    node.removeAttr('class');
    node.removeAttr('style');
    node.removeAttr('tabindex');

    if (themeBlock.length) {
      themeBlock.replaceWith(node);
    }
  });
}

/**
 * @description 清理 Socket.IO Docusaurus 页面主体。
 * @param context 页面上下文。
 */
function cleanSocketIoContainer(context: RuleBasedDocPageContext): void {
  context.container.find('p > br').each((_index, element) => {
    const br = context.$(element);
    const next = br[0]?.next;
    const nextText = next ? context.$(next).text() : '';

    if (!/^\s*-/u.test(nextText)) {
      br.remove();
    }
  });

  context.container.find('header h1').each((_index, element) => {
    const heading = context.$(element);
    heading.parent().replaceWith(heading);
  });
  context.container.find('footer, aside').remove();
  context.container
    .find(
      [
        '.theme-doc-version-badge',
        '.theme-doc-toc-mobile',
        '.admonition-heading',
        '.hash-link',
        '.themedImage--dark_oUvU',
        '.theme-edit-this-page',
        '.theme-doc-footer',
        '.pagination-nav',
        '.table-of-contents'
      ].join(', ')
    )
    .remove();

  normalizeSocketIoCodeBlocks(context);
  context.container.removeAttr('class');
  context.container.removeAttr('style');
  context.container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
    node.removeAttr('target');
  });

  rewriteInternalLinks(context.$, context.doc, context.url, 'article .theme-doc-markdown a[href]', {
    pathResolver: (_doc, url) => getSocketIoPagePath(url)
  });
}

/**
 * @description 收集 Socket.IO API 页 h3 条目。
 * @param context 条目上下文。
 * @returns API entries。
 */
function collectSocketIoApiEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!context.pagePath.endsWith('api')) {
    return [];
  }

  const type = context.title.replace(/\s+API$/u, '');
  const entries: SearchEntry[] = [];

  context.container.find('h3[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const name = sanitizeSocketIoText(heading.text());

    if (!id || !name) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type
    });
  });

  return entries;
}

/**
 * @description 获取 Socket.IO 最新 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveSocketIoVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/socket.io/latest'
  );

  return response.version;
}

/**
 * @description Socket.IO v4 文档定义，迁移原版 `socketio.rb`。
 */
export const socketIoDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'socketio',
  name: 'Socket.IO',
  slug: 'socketio',
  type: 'sphinx',
  baseUrl: SOCKET_IO_BASE_URL,
  startUrls: [SOCKET_IO_BASE_URL],
  currentVersion: SOCKET_IO_RELEASE,
  release: SOCKET_IO_RELEASE,
  attribution: SOCKET_IO_ATTRIBUTION,
  runExpectations: {
    minPageCount: 40,
    minEntryCount: 60,
    requiredPaths: ['index', 'client-api', 'server-api', 'emitting-events', 'rooms'],
    requiredTypes: ['Guides', 'Events', 'Client', 'Server'],
    requiredAttributionIncludes: ['Automattic', 'MIT License']
  },
  links: {
    home: 'https://socket.io/',
    code: 'https://github.com/socketio/socket.io'
  },
  canonicalizeUrl: canonicalizeSocketIoUrl,
  shouldVisit: shouldVisitSocketIoUrl,
  discoverLinkSelector: 'nav.menu a.menu__link[href], .theme-doc-sidebar-menu a.menu__link[href], article .theme-doc-markdown a[href]',
  resolveVersion: resolveSocketIoVersion,
  transform: {
    container: ({ $ }) => $('article .theme-doc-markdown').first(),
    pathResolver: (_doc, url) => getSocketIoPagePath(url),
    cleanHtml: cleanSocketIoContainer,
    titleResolver: (context) =>
      sanitizeSocketIoText(context.container.find('h1').first().text()) || context.doc.name,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: resolveSocketIoEntryType,
    collectEntries: collectSocketIoApiEntries
  }
});

/**
 * @description Socket.IO 历史版本定义，保留原版 DevDocs v3/v2。
 */
export const socketIoVersionedDefinitions = createVersionedDocs(socketIoDefinition, [
  {
    version: '3',
    release: '3.1.2',
    currentVersion: '3.1.2',
    baseUrl: 'https://socket.io/docs/v3/',
    startUrls: ['https://socket.io/docs/v3/'],
    runExpectations: {
      minPageCount: 25,
      minEntryCount: 100,
      requiredPaths: ['index', 'client-api', 'server-api', 'emitting-events', 'rooms'],
      requiredTypes: ['Guides', 'Events', 'Client', 'Server'],
      requiredAttributionIncludes: ['Automattic', 'MIT License']
    }
  },
  {
    version: '2',
    release: '2.4.0',
    currentVersion: '2.4.0',
    baseUrl: 'https://socket.io/docs/v2/',
    startUrls: ['https://socket.io/docs/v2/'],
    runExpectations: {
      minPageCount: 15,
      minEntryCount: 100,
      requiredPaths: ['index', 'client-api', 'server-api', 'rooms'],
      requiredTypes: ['Guides', 'Client', 'Server'],
      requiredAttributionIncludes: ['Automattic', 'MIT License']
    }
  }
]);
