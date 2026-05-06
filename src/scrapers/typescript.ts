import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import { normalizeShikiCodeBlocks } from '../html-core/code-blocks.js';
import {
  extractHeadingSections,
  getFirstMatchedContainer
} from '../html-core/structure.js';
import {
  ensureHeadingIds,
  normalizeHeadingHierarchy
} from '../html-core/semantics.js';
import { createRemoveNodesFilter } from '../runtime/html-filters.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createRuleBasedDocDefinition } from './rule-based-doc.js';

const SKIP_PATTERNS = [
  /^\/branding/i,
  /^\/community/i,
  /^\/tools/i,
  /react.*webpack/i,
  /release-notes/i,
  /dt\/search/i,
  /\/play\/?/i,
  /\/tsconfig\/tsconfig\.json\.html$/i
] as const;

const DEPRECATED_HANDBOOK_PAGES = new Set([
  'advanced-types',
  'basic-types',
  'classes',
  'functions',
  'generics',
  'interfaces',
  'literal-types',
  'unions-and-intersections'
]);

/**
 * @description 获取页面路径的最后一段 slug。
 * 用于对齐原版 TypeScript scraper 中基于 slug 的规则判断。
 * @param pagePath 页面输出路径。
 * @returns 末尾 slug。
 */
function getTypescriptSlug(pagePath: string): string {
  return pagePath.split('/').filter(Boolean).at(-1) ?? pagePath;
}

/**
 * @description 获取 TypeScript 页面落盘路径。
 * `docs/` 为根页，`tsconfig/` 作为独立入口挂到 `tsconfig`。
 * @param _doc 文档定义。
 * @param url 页面地址。
 * @returns 规范化后的页面路径。
 */
function getTypescriptPath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(url);
  const pathname = parsed.pathname.replace(/\/+$/, '');

  if (pathname === '/docs') {
    return 'index';
  }

  if (pathname === '/tsconfig') {
    return 'tsconfig';
  }

  if (pathname.startsWith('/tsconfig/')) {
    return `tsconfig/${pathname.replace(/^\/tsconfig\//, '').replace(/\.html?$/i, '')}`;
  }

  return pathname
    .replace(/^\/docs\//, '')
    .replace(/\/index\.html?$/i, '')
    .replace(/\.html?$/i, '')
    .replace(/^\/+|\/+$/g, '') || 'index';
}

/**
 * @description 规范化 TypeScript 文档 URL。
 * @param url 原始地址。
 * @returns 去掉 hash/search 后的地址。
 */
function canonicalizeTypescriptUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs') {
    parsed.pathname = '/docs/';
    return parsed.toString();
  }

  if (parsed.pathname === '/tsconfig') {
    parsed.pathname = '/tsconfig/';
    return parsed.toString();
  }

  /**
   * @description TypeScript 站点里 handbook 子入口常同时出现有/无尾斜杠链接。
   * 为避免同一页面被重复入队，只对非根入口路径去掉尾斜杠。
   * `docs/` 与 `tsconfig/` 作为文档根入口仍保留尾斜杠，避免影响既有 startUrls。
   */
  if (
    parsed.pathname !== '/' &&
    parsed.pathname !== '/docs/' &&
    parsed.pathname !== '/tsconfig/'
  ) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 TypeScript URL 是否应进入抓取队列。
 * 只保留：
 * - `/docs` / `/docs/`
 * - `/docs/handbook/`
 * - `/tsconfig` / `/tsconfig/`
 * 并继续沿用原版的大部分 skip 规则。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitTypescriptUrl(url: string): boolean {
  const pathname = new URL(url).pathname;

  if (
    !(
      pathname === '/docs' ||
      pathname === '/docs/' ||
      pathname === '/docs/handbook' ||
      pathname.startsWith('/docs/handbook/') ||
      pathname === '/tsconfig' ||
      pathname.startsWith('/tsconfig/')
    )
  ) {
    return false;
  }

  return !SKIP_PATTERNS.some((pattern) => pattern.test(pathname));
}

/**
 * @description 解析 TypeScript 页面主内容容器。
 * handbook 页面和 tsconfig 页面结构差异较大，因此优先按站点类型匹配。
 * @param context 页面转换上下文。
 * @returns 内容容器。
 */
function getTypescriptContainer(context: PageTransformContext) {
  const pathname = new URL(context.url).pathname;

  if (pathname.startsWith('/tsconfig/')) {
    return getFirstMatchedContainer(context.$, ['main', '.compiler-content']);
  }

  if (pathname === '/docs/' || pathname === '/docs') {
    return getFirstMatchedContainer(context.$, ['main']);
  }

  return getFirstMatchedContainer(context.$, [
    'article > .whitespace > .markdown',
    'main .markdown',
    'main'
  ]);
}

/**
 * @description 清洗 TypeScript 页面内容。
 * 这里尽量贴近原版 clean_html：保留主内容，移除导航性元素，并把 shiki 代码块转为纯文本。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 清洗后的内容容器。
 */
function cleanTypescriptContainer(
  context: PageTransformContext,
  pagePath: string
) {
  const pathname = new URL(context.url).pathname;
  const container = getTypescriptContainer(context);

  /**
   * @description 原版 scraper 会把 deprecated 提示块移入正文顶部，并去掉提示标题与图标。
   * 这样旧 handbook 页面在本地 HTML/Markdown 中仍能保留“此页已弃用”的上下文。
   */
  if (pathname.startsWith('/docs/handbook/')) {
    const deprecated = context.$('#deprecated-content').first();

    if (deprecated.length > 0) {
      deprecated.find('h3, #deprecated-icon').remove();
      deprecated.addClass('deprecated');
      container.prepend(deprecated);
    }
  }

  normalizeShikiCodeBlocks(context.$, 'pre', pagePath === 'tsconfig' ? 'json' : 'typescript');
  ensureHeadingIds(context.$, 'main, article');
  normalizeHeadingHierarchy(context.$, 'main, article');

  if (pagePath === 'index') {
    /**
     * @description 对齐原版 root 清理逻辑：把首页 headline wrapper 中的 h1 提升出来，
     * 再移除展示型包裹层，避免首页产物保留无意义的 layout 容器。
     */
    const header = container.find('h1').first();
    const headerWrapper = header.parent();

    if (header.length > 0 && headerWrapper.get(0) !== container.get(0)) {
      headerWrapper.before(header);
      headerWrapper.remove();
    }

    container.find('h4').each((_index, element) => {
      context.$(element).prop('tagName', 'h2');
    });
  }

  context
    .$('.markdown, .compiler-option, .compiler-option-md, .compiler-content, pre')
    .each((_index, element) => {
      const node = context.$(element);
      node.removeAttr('class');
      node.removeAttr('style');
    });

  return container;
}

/**
 * @description 推导 TypeScript 页面名称。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 页面主名称。
 */
function getTypescriptTitle(
  context: PageTransformContext,
  pagePath: string
): string {
  if (pagePath === 'tsconfig') {
    return 'TSConfig Reference';
  }

  return (
    context.$('h1').first().text().trim() ||
    context.$('h2').first().text().trim() ||
    context.doc.name
  );
}

/**
 * @description 推导 TypeScript 页面分类。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @param title 页面标题。
 * @returns 页面分类。
 */
function getTypescriptEntryType(
  context: PageTransformContext,
  pagePath: string,
  title: string
): string | undefined {
  const slug = getTypescriptSlug(pagePath);

  if (pagePath === 'tsconfig' || pagePath.startsWith('tsconfig/')) {
    return 'TSConfig Reference';
  }

  if (DEPRECATED_HANDBOOK_PAGES.has(slug)) {
    return 'Handbook (deprecated)';
  }

  if (pagePath.includes('declaration-files')) {
    return 'Declaration Files';
  }

  if (slug === 'download' || slug === 'why-create-typescript') {
    return 'Handbook';
  }

  const button = context
    .$(`nav#sidebar > ul > li.open.highlighted > button`)
    .first()
    .text()
    .trim();

  return button || title;
}

/**
 * @description 收集 TypeScript tsconfig 页面附加索引项。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 索引项列表。
 */
function collectTsconfigEntries(
  context: PageTransformContext,
  pagePath: string
): SearchEntry[] {
  if (pagePath === 'tsconfig/tsconfig.json') {
    return [];
  }

  return extractHeadingSections(context.$, 'h3 > code', pagePath, 'TSConfig Reference');
}

/**
 * @description 收集 TypeScript handbook 页面附加索引项。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @param title 页面标题。
 * @returns 索引项列表。
 */
function collectHandbookEntries(
  context: PageTransformContext,
  pagePath: string,
  title: string
): SearchEntry[] {
  const slug = getTypescriptSlug(pagePath);

  if (DEPRECATED_HANDBOOK_PAGES.has(slug)) {
    return [];
  }

  return extractHeadingSections(
    context.$,
    'h2[id], h3:has(code)',
    pagePath,
    'Handbook',
    {
      nameResolver: (node) => `${title}: ${node.text().trim()}`
    }
  );
}

/**
 * @description 获取 TypeScript 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新 release 版本。
 */
async function resolveTypescriptVersion(
  fetcher: Fetcher
): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/microsoft/TypeScript/releases/latest'
  );

  return response.tag_name?.replace(/^v/, '');
}

/**
 * @description TypeScript 文档定义。
 * 该样板优先验证：
 * - 多 `baseUrls`
 * - handbook / tsconfig 两类页面结构
 * - shiki 代码块规整
 * - 原版风格的 entries/type 规则
 */
export const typescriptDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'typescript',
  name: 'TypeScript',
  type: 'typescript',
  baseUrl: 'https://www.typescriptlang.org/docs/',
  baseUrls: ['https://www.typescriptlang.org/tsconfig/'],
  startUrls: [
    'https://www.typescriptlang.org/docs/',
    'https://www.typescriptlang.org/docs/handbook/intro.html',
    'https://www.typescriptlang.org/tsconfig/'
  ],
  currentVersion: '6.0.3',
  runExpectations: {
    minPageCount: 70,
    minEntryCount: 300,
    requiredPaths: ['index', 'handbook/intro', 'handbook/2/everyday-types', 'tsconfig', 'tsconfig#strictNullChecks-config'],
    requiredTypes: ['Handbook', 'TSConfig Reference', 'Declaration Files']
  },
  links: {
    home: 'https://www.typescriptlang.org/',
    code: 'https://github.com/microsoft/TypeScript'
  },
  canonicalizeUrl: canonicalizeTypescriptUrl,
  shouldVisit: shouldVisitTypescriptUrl,
  resolveVersion: resolveTypescriptVersion,
  htmlFilters: [
    createRemoveNodesFilter(
      [
        'nav#sidebar a.anchor',
        '.anchor',
        'a:contains("Try")',
        'h2 a',
        'h3 a',
        'svg',
        '#full-option-list',
        'script',
        'style'
      ],
      'typescriptRemoveNoise'
    )
  ],
  transform: {
    container: getTypescriptContainer,
    pathResolver: getTypescriptPath,
    cleanHtml: (context) => {
      const container = cleanTypescriptContainer(context, context.pagePath);
      rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href], article a[href]');
      return container;
    },
    titleResolver: (context) =>
      getTypescriptTitle(context, context.pagePath),
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() ?? undefined,
    entryType: (context) =>
      getTypescriptEntryType(context, context.pagePath, context.title),
    collectEntries: (context) =>
      context.pagePath === 'tsconfig' || context.pagePath.startsWith('tsconfig/')
        ? collectTsconfigEntries(context, context.pagePath)
        : collectHandbookEntries(context, context.pagePath, context.title)
  }
});
