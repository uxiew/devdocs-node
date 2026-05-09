import type { DocDefinition, Fetcher, LinkDiscoveryContext, SearchEntry } from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import { collectScopedInternalLinks, rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const JEST_RELEASE = '30.4.2';
const JEST_BASE_URL = 'https://jestjs.io/docs/';
const JEST_ATTRIBUTION = [
  '&copy; OpenJS Foundation and Jest contributors.',
  'Licensed under the MIT License.'
].join('<br>');
const API_ENTRY_SKIP_PATHS = new Set(['environment-variables', 'code-transformation']);

/**
 * @description 清理 Jest / Docusaurus 标题中的锚点装饰与零宽字符。
 * @param text 原始标题文本。
 * @returns 可用于页面标题与搜索索引的文本。
 */
function sanitizeJestText(text: string): string {
  return text.replace(/\u200b/gu, '').replace(/\s*#\s*$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 Jest 文档 URL 归一到稳定页面 URL，避免 hash/search 与尾斜杠造成重复抓取。
 * @param url 原始 URL。
 * @returns 规范化后的绝对 URL。
 */
function canonicalizeJestUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/getting-started';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Jest 文档 URL 是否应进入抓取队列，贴近原版 skip_patterns。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitJestUrl(url: string): boolean {
  const pathname = new URL(url).pathname;

  if (!pathname.startsWith('/docs/')) {
    return false;
  }

  const relativePath = pathname.slice('/docs/'.length);

  return ![
    /^next(?:\/|$)/u,
    /upgrading-to-/u,
    /(?:^|\/)\d+\.[\dx](?:\/|$)/u
  ].some((pattern) => pattern.test(relativePath));
}

/**
 * @description 只从 Docusaurus sidebar 收集 Jest 文档链接，避免正文历史链接扩大抓取范围。
 * @param context 链接发现上下文。
 * @returns 需要进入队列的 URL 列表。
 */
function discoverJestLinks(context: LinkDiscoveryContext): string[] {
  return collectScopedInternalLinks(
    context.$,
    context.doc,
    context.url,
    'nav.menu a.menu__link[href], .theme-doc-sidebar-menu a.menu__link[href]'
  );
}

/**
 * @description 解析当前页面的输出路径。
 * @param context 条目上下文。
 * @returns 页面路径。
 */
function getJestPagePath(context: RuleBasedDocEntryContext): string {
  return context.pagePath;
}

/**
 * @description 从 Docusaurus 当前 sidebar 状态推导 DevDocs 条目类型，迁移原版 Jest EntriesFilter。
 * @param context 条目上下文。
 * @returns 搜索条目类型。
 */
function getJestEntryType(context: RuleBasedDocEntryContext): string | undefined {
  const activeSublist = context.$('.menu__link--sublist.menu__link--active').first();
  const sidebarType = sanitizeJestText(activeSublist.text());
  const type = sidebarType || 'API Reference';

  if (type === 'Introduction') {
    return 'Guides: Introduction';
  }

  if (type === 'API Reference') {
    return context.title;
  }

  return type;
}

/**
 * @description 判断当前页面是否为 Jest 根页。
 * @param context 条目上下文。
 * @returns 是否为根页。
 */
function isJestRootPage(context: RuleBasedDocEntryContext | RuleBasedDocPageContext): boolean {
  return context.pagePath === 'getting-started';
}

/**
 * @description 将原版 Jest API h3 code 标题规范化为搜索条目名。
 * @param text code 节点文本。
 * @param pagePath 当前页面路径。
 * @returns 条目名。
 */
function normalizeJestApiEntryName(text: string, pagePath: string): string {
  let name = sanitizeJestText(text).replace(/\(.*\)/u, '()').replace(/[\s=<].*/u, '');

  if (name.startsWith('--')) {
    name = `jest ${name}`;
  }

  if (pagePath === 'configuration') {
    name = `Config: ${name}`;
  }

  return name;
}

/**
 * @description 收集 Jest API 页 h3 code 额外条目，保留原版 method/config/CLI 索引行为。
 * @param context 条目上下文。
 * @returns 补充搜索索引。
 */
function collectJestEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = getJestEntryType(context);

  if (isJestRootPage(context) || type !== context.title || API_ENTRY_SKIP_PATHS.has(context.pagePath)) {
    return [];
  }

  const entries: SearchEntry[] = [];

  context.container.find('h3[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const code = heading.find('code').first();

    if (!id || !code.length) {
      return;
    }

    const name = normalizeJestApiEntryName(code.text(), getJestPagePath(context));

    if (!name) {
      return;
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
 * @description 规整 Jest Docusaurus token-line 代码块为纯文本 pre[data-language]。
 * @param context 页面上下文。
 */
function normalizeJestCodeBlocks(context: RuleBasedDocPageContext): void {
  normalizeTokenLineCodeBlocks(context.$, '.markdown pre');

  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const language =
      node.attr('data-language') ??
      node.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      node.find('code').attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      'typescript';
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
 * @description 清理 Jest 主体 HTML，迁移原版 clean_html 过滤器并补充现代 Docusaurus 噪声清理。
 * @param context 页面上下文。
 */
function cleanJestContainer(context: RuleBasedDocPageContext): void {
  const h1 = context.container.find('h1').first();

  if (isJestRootPage(context) && h1.length) {
    h1.text('Jest Documentation');
  }

  normalizeJestCodeBlocks(context);
  context.container
    .find(
      [
        'hr',
        '.hash-link',
        'a.hash-link',
        'button',
        '.badge',
        '.theme-edit-this-page',
        '.theme-doc-footer',
        '.pagination-nav',
        '.table-of-contents'
      ].join(', ')
    )
    .remove();

  context.container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('style');
    node.removeAttr('target');
  });

  rewriteInternalLinks(context.$, context.doc, context.url, '.markdown a[href]');
}

/**
 * @description 解析 Jest 页面标题，根页标题与原版 CleanHtmlFilter 保持一致。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveJestTitle(context: RuleBasedDocPageContext): string {
  if (isJestRootPage(context)) {
    return 'Jest Documentation';
  }

  return sanitizeJestText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 获取 Jest 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveJestVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/jest/latest');

  return response.version;
}

/**
 * @description Jest Docusaurus 文档定义，迁移原版 `jest.rb` + `filters/jest/*`。
 */
export const jestDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'jest',
  name: 'Jest',
  slug: 'jest',
  type: 'simple',
  baseUrl: JEST_BASE_URL,
  startUrls: [`${JEST_BASE_URL}getting-started`, `${JEST_BASE_URL}expect`],
  currentVersion: JEST_RELEASE,
  release: JEST_RELEASE,
  attribution: JEST_ATTRIBUTION,
  runExpectations: {
    minPageCount: 20,
    minEntryCount: 100,
    requiredPaths: ['getting-started', 'expect', 'configuration', 'cli'],
    requiredTypes: ['Guides: Introduction', 'Expect', 'Configuring Jest', 'Jest CLI Options'],
    requiredAttributionIncludes: ['OpenJS Foundation', 'MIT License']
  },
  links: {
    home: 'https://jestjs.io/',
    code: 'https://github.com/jestjs/jest'
  },
  canonicalizeUrl: canonicalizeJestUrl,
  shouldVisit: shouldVisitJestUrl,
  discoverLinks: discoverJestLinks,
  resolveVersion: resolveJestVersion,
  transform: {
    container: ({ $ }) => $('article .markdown, .markdown').first(),
    cleanHtml: cleanJestContainer,
    titleResolver: resolveJestTitle,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: getJestEntryType,
    collectEntries: collectJestEntries
  }
});
