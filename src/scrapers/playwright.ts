import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const PLAYWRIGHT_RELEASE = '1.59.1';
const PLAYWRIGHT_BASE_URL = 'https://playwright.dev/docs/';
const PLAYWRIGHT_ATTRIBUTION = [
  '&copy; 2026 Microsoft',
  'Licensed under the Apache License, Version 2.0.'
].join('<br>');

/**
 * @description 清理 Playwright 标题与侧边栏文本。
 * @param text 原始文本。
 * @returns 归一化后的文本。
 */
function sanitizePlaywrightText(text: string): string {
  return text.replace(/\s*#\s*$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Playwright Docusaurus URL，避免 hash/search 和尾斜杠重复。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizePlaywrightUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/intro';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Playwright URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitPlaywrightUrl(url: string): boolean {
  const { pathname } = new URL(url);

  return pathname.startsWith('/docs/') && !pathname.startsWith('/docs/next/');
}

/**
 * @description 清洗 Docusaurus token-line 代码块。
 * @param context 页面上下文。
 */
function normalizePlaywrightCodeBlocks(context: RuleBasedDocPageContext): void {
  normalizeTokenLineCodeBlocks(context.$, '.markdown pre');

  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const content = node.text().trim();
    const themeBlock = node.parents('.theme-code-block').first();

    node.text(content);
    node.removeAttr('style');
    node.attr('data-language', node.attr('data-language') ?? (/^\s*</u.test(content) ? 'html' : 'javascript'));

    if (themeBlock.length) {
      themeBlock.replaceWith(node);
    }
  });
}

/**
 * @description 清洗 Playwright 主体 HTML。
 * @param context 页面上下文。
 */
function cleanPlaywrightContainer(context: RuleBasedDocPageContext): void {
  normalizePlaywrightCodeBlocks(context);
  context.container.find('x-search, hr, .list-anchor').remove();
  context.container.find('font').filter((_index, element) => context.$(element).text().includes('Added in')).remove();

  context.container.find('.alert').each((_index, element) => {
    const node = context.$(element);
    node.find('svg').remove();
    element.tagName = 'blockquote';
  });

  context.container.find('*').each((_index, element) => {
    context.$(element).removeAttr('class').removeAttr('style');
  });

  rewriteInternalLinks(context.$, context.doc, context.url, '.markdown a[href]');
}

/**
 * @description 解析 Playwright 页面标题，忽略标题里的锚点/装饰节点。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolvePlaywrightTitle(context: RuleBasedDocPageContext): string {
  const heading = context.container.find('h1').first().clone();
  heading.find('a, svg').remove();

  return sanitizePlaywrightText(heading.text()) || context.doc.name;
}

/**
 * @description 从当前 Docusaurus 侧边栏推导条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolvePlaywrightType(context: RuleBasedDocEntryContext): string | undefined {
  const activeType = sanitizePlaywrightText(context.$('.menu__link--active').first().text());

  if (!activeType) {
    return context.pagePath === 'intro' ? 'Getting Started' : undefined;
  }

  return context.pagePath.startsWith('api/') ? `${activeType}: ${context.title}` : activeType;
}

/**
 * @description 收集页面内标题锚点，补充为搜索条目。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectPlaywrightEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = resolvePlaywrightType(context);

  context.container.find('h2[id], h3[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const name = sanitizePlaywrightText(node.text());

    if (!id || !name) {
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
 * @description 获取 Playwright 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolvePlaywrightVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/@playwright/test/latest'
  );

  return response.version;
}

/**
 * @description Playwright Docusaurus 文档定义，迁移原版 `playwright.rb`。
 */
export const playwrightDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'playwright',
  name: 'Playwright',
  slug: 'playwright',
  type: 'simple',
  baseUrl: PLAYWRIGHT_BASE_URL,
  startUrls: [`${PLAYWRIGHT_BASE_URL}intro`],
  currentVersion: PLAYWRIGHT_RELEASE,
  release: PLAYWRIGHT_RELEASE,
  attribution: PLAYWRIGHT_ATTRIBUTION,
  runExpectations: {
    minPageCount: 60,
    minEntryCount: 120,
    requiredPaths: ['intro', 'writing-tests', 'api/class-page'],
    requiredTypes: ['Getting Started', 'API'],
    requiredAttributionIncludes: ['Microsoft', 'Apache License']
  },
  links: {
    home: 'https://playwright.dev/',
    code: 'https://github.com/microsoft/playwright'
  },
  canonicalizeUrl: canonicalizePlaywrightUrl,
  shouldVisit: shouldVisitPlaywrightUrl,
  discoverLinkSelector: '.menu__link[href], .markdown a[href]',
  resolveVersion: resolvePlaywrightVersion,
  transform: {
    container: ({ $ }) => $('.markdown').first(),
    cleanHtml: cleanPlaywrightContainer,
    titleResolver: resolvePlaywrightTitle,
    entryType: resolvePlaywrightType,
    collectEntries: collectPlaywrightEntries
  }
});
