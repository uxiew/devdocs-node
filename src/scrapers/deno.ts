import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, PageTransformContext } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const DENO_RELEASE = '2.4.4';
const DENO_BASE_URL = 'https://docs.deno.com/';
const DENO_ATTRIBUTION = [
  '&copy; 2018–2025 the Deno authors',
  'Licensed under the MIT License.'
].join('<br>');
const DENO_ONLY_PATH_PATTERNS = [/^runtime(?:\/|$)/u, /^api\/deno\/~/u, /^deploy(?:\/|$)/u, /^subhosting(?:\/|$)/u];
const DENO_SKIP_PATH_PATTERNS = [
  /^runtime\/manual(?:\/|$)/u,
  /^api\/deno\/.+\.prototype$/u,
  /^api\/deno\/~\/Deno\.jupyter\.MediaBundle/u,
  /^api\/deno\/~\/Deno\.OpMetrics$/u
];

/**
 * @description 清理 Deno 页面文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeDenoText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 获取 Deno 文档输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getDenoPagePath(url: string): string {
  return new URL(url).pathname.replace(/^\/+|\/+$/gu, '') || 'runtime';
}

/**
 * @description 规范化 Deno docs URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeDenoUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname !== '/' && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Deno 文档 URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitDenoUrl(url: string): boolean {
  const pagePath = getDenoPagePath(url);

  return (
    DENO_ONLY_PATH_PATTERNS.some((pattern) => pattern.test(pagePath)) &&
    !DENO_SKIP_PATH_PATTERNS.some((pattern) => pattern.test(pagePath))
  );
}

/**
 * @description 按页面类型选择 Deno 主内容容器。
 * @param context 页面转换上下文。
 * @returns 主内容容器。
 */
function resolveDenoContainer(context: PageTransformContext): Cheerio<AnyNode> {
  const pagePath = getDenoPagePath(context.url);

  if (pagePath.startsWith('api/deno/')) {
    const apiArticle = context.$('main[id!="content"] article').first();
    return apiArticle.length ? apiArticle : context.$('main[id!="content"]').first();
  }

  const markdownBody = context.$('main article .markdown-body').first();
  return markdownBody.length ? markdownBody : context.$('main article, main').first();
}

/**
 * @description 归一化 Deno 代码块语言。
 * @param context 页面上下文。
 */
function normalizeDenoCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('code').each((_index, element) => {
    const node = context.$(element);
    const language = node.attr('class')?.match(/language-([\w-]+)/u)?.[1];

    node.attr('data-language', language ?? 'ts');
    node.removeAttr('class');

    if (node.parent().is('div')) {
      node.text(node.text().trim());
    }
  });
}

/**
 * @description 清洗 Deno Runtime/API 页面。
 * @param context 页面上下文。
 */
function cleanDenoContainer(context: RuleBasedDocPageContext): void {
  const pageTitle = context.$('.text-2xl').first();

  if (pageTitle.length) {
    pageTitle.each((_index, element) => {
      element.tagName = 'h1';
    });
    pageTitle.removeAttr('class');
    pageTitle.remove();
    context.container.prepend(pageTitle);
  }

  normalizeDenoCodeBlocks(context);
  context.container.find('a.header-anchor, .breadcrumbs').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href]');
}

/**
 * @description 解析 Deno 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveDenoTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath.startsWith('api/deno/')) {
    return sanitizeDenoText(
      context.$('main[id!="content"]').first().attr('id')?.match(/^symbol_([.\w]+)/u)?.[1] ??
        context.container.find('h1').first().text()
    );
  }

  return sanitizeDenoText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 推导 Deno 条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveDenoType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('api/deno/')) {
    return 'API';
  }

  if (context.pagePath.startsWith('runtime/reference/cli')) {
    return 'CLI';
  }

  return (
    sanitizeDenoText(context.$('main article nav ul span').first().text()) ||
    context.pagePath.split('/')[0]?.replace(/^\w/u, (char) => char.toUpperCase()) ||
    'Docs'
  );
}

/**
 * @description 获取 Deno 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveDenoVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/denoland/deno/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description Deno 2 文档定义，迁移原版 `deno.rb` 当前版本。
 */
export const denoDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'deno',
  name: 'Deno',
  slug: 'deno',
  type: 'simple',
  baseUrl: DENO_BASE_URL,
  startUrls: [`${DENO_BASE_URL}runtime`],
  currentVersion: DENO_RELEASE,
  release: DENO_RELEASE,
  attribution: DENO_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 100,
    requiredPaths: ['runtime', 'runtime/reference/cli', 'api/deno/~/Deno.readTextFile'],
    requiredTypes: ['API', 'CLI'],
    requiredAttributionIncludes: ['Deno authors', 'MIT License']
  },
  links: {
    home: 'https://deno.com/',
    code: 'https://github.com/denoland/deno'
  },
  canonicalizeUrl: canonicalizeDenoUrl,
  shouldVisit: shouldVisitDenoUrl,
  discoverLinkSelector: 'main a[href], nav a[href]',
  resolveVersion: resolveDenoVersion,
  transform: {
    container: resolveDenoContainer,
    pathResolver: (_doc, url) => getDenoPagePath(url),
    cleanHtml: cleanDenoContainer,
    titleResolver: resolveDenoTitle,
    entryType: resolveDenoType
  }
});
