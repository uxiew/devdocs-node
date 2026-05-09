import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const SVELTE_RELEASE = '5.55.5';
const SVELTE_BASE_URL = 'https://svelte.dev/docs/svelte/';
const SVELTE_ATTRIBUTION = [
  '&copy; 2016&ndash;2025 Rich Harris and contributors',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 Svelte 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeSvelteText(text: string): string {
  return text.replace(/[\r\n\t]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 Svelte docs URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getSveltePagePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(SVELTE_BASE_URL).pathname;

  return parsed.pathname.replace(basePath, '').replace(/^\/+|\/+$/gu, '') || 'overview';
}

/**
 * @description 规范化 Svelte docs URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeSvelteUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs/svelte' || parsed.pathname === '/docs/svelte/') {
    parsed.pathname = '/docs/svelte/overview';
  }

  if (parsed.pathname.startsWith('/docs/svelte/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  return parsed.toString();
}

/**
 * @description 判断 Svelte URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitSvelteUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(SVELTE_BASE_URL);
  const pagePath = getSveltePagePath(url);

  return (
    parsed.origin === base.origin &&
    (parsed.pathname === '/docs/svelte' || parsed.pathname.startsWith(base.pathname)) &&
    !pagePath.includes('/') &&
    !/\.(?:txt|md|json|xml)$/u.test(pagePath)
  );
}

/**
 * @description 在 Svelte sidebar 中查找当前页面链接。
 * @param context entry 上下文。
 * @returns 当前页面链接节点。
 */
function findCurrentSvelteSidebarLink(context: RuleBasedDocEntryContext) {
  const pagePath = context.pagePath;

  return context.$('main nav ul.sidebar li ul li a[href]').filter((_index, element) => {
    const href = context.$(element).attr('href');

    if (!href) {
      return false;
    }

    return getSveltePagePath(new URL(href, context.url).toString()) === pagePath;
  }).first();
}

/**
 * @description 解析 Svelte 页面类型，对齐原版 sidebar category 逻辑。
 * @param context entry 上下文。
 * @returns 页面类型。
 */
function resolveSvelteType(context: RuleBasedDocEntryContext): string | undefined {
  const page = findCurrentSvelteSidebarLink(context);
  const category = page.parents('li').eq(1).find('> h3').first();

  return sanitizeSvelteText(category.text()) || undefined;
}

/**
 * @description 解析 Svelte 页面标题，对齐原版 sidebar link 文本优先级。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveSvelteTitle(context: RuleBasedDocPageContext): string {
  const pagePath = context.pagePath;
  const sidebarName = context.$('main nav ul.sidebar li ul li a[href]').filter((_index, element) => {
    const href = context.$(element).attr('href');

    if (!href) {
      return false;
    }

    return getSveltePagePath(new URL(href, context.url).toString()) === pagePath;
  }).first().text();

  return (
    sanitizeSvelteText(sidebarName) ||
    sanitizeSvelteText(context.container.find('h1').first().text()) ||
    context.doc.name
  );
}

/**
 * @description 归一 Svelte Shiki/Twoslash 代码块。
 * @param context 页面上下文。
 */
function normalizeSvelteCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    const lines = pre.find('.line');

    pre.find('.twoslash-popup-container').remove();

    if (lines.length) {
      pre.text(
        lines
          .map((_lineIndex, line) => context.$(line).text())
          .get()
          .join('\n')
          .trim()
      );
    } else {
      pre.text(pre.text().trim());
    }

    pre.removeAttr('class').removeAttr('style');
    pre.attr('data-language', 'typescript');
  });
}

/**
 * @description 清洗 Svelte 文档内容。
 * @param context 页面上下文。
 * @returns 清洗后的容器。
 */
function cleanSvelteContainer(context: RuleBasedDocPageContext) {
  context.container.find('> header > div.breadcrumbs').remove();
  context.container.find('> aside.on-this-page').remove();
  context.container.find('> p.edit').remove();
  context.container.find('> div.controls').remove();
  context.container.find('button, script').remove();
  normalizeSvelteCodeBlocks(context);
  rewriteInternalLinks(context.$, context.doc, context.url, '#docs-content a[href]', {
    pathResolver: (_doc, url) => getSveltePagePath(url)
  });

  return context.container;
}

/**
 * @description 获取 Svelte npm 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本。
 */
async function resolveSvelteVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/svelte/latest');

  return response.version;
}

/**
 * @description Svelte 文档定义，迁移原版 `svelte.rb` 的 sidebar entries 与 clean_html 行为。
 */
export const svelteDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'svelte',
  name: 'Svelte',
  slug: 'svelte',
  type: 'simple',
  baseUrl: SVELTE_BASE_URL,
  startUrls: [`${SVELTE_BASE_URL}overview`],
  currentVersion: SVELTE_RELEASE,
  release: SVELTE_RELEASE,
  attribution: SVELTE_ATTRIBUTION,
  runExpectations: {
    minPageCount: 70,
    minEntryCount: 70,
    requiredPaths: ['overview', '$state', 'basic-markup', 'svelte'],
    requiredTypes: ['Introduction', 'Runes', 'Template syntax', 'Reference'],
    requiredAttributionIncludes: ['MIT License']
  },
  links: {
    home: 'https://svelte.dev/',
    code: 'https://github.com/sveltejs/svelte'
  },
  canonicalizeUrl: canonicalizeSvelteUrl,
  shouldVisit: shouldVisitSvelteUrl,
  discoverLinkSelector: 'main nav ul.sidebar a[href]',
  resolveVersion: resolveSvelteVersion,
  transform: {
    container: '#docs-content',
    pathResolver: (_doc, url) => getSveltePagePath(url),
    cleanHtml: cleanSvelteContainer,
    titleResolver: resolveSvelteTitle,
    entryType: resolveSvelteType
  }
});
