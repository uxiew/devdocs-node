import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext
} from './rule-based-doc.js';

const PRETTIER_ATTRIBUTION = '&copy; James Long and contributors';
const CATEGORY_TYPES_USING_PAGE_TITLE = new Set(['Configuring Prettier', 'Usage']);

/**
 * @description 清理 Docusaurus 标题中用于锚点展示的零宽字符和井号。
 * @param text 原始标题文本。
 * @returns 可用于索引的标题。
 */
function sanitizePrettierHeading(text: string): string {
  return text.replace(/\u200b/g, '').replace(/#$/u, '').trim();
}

/**
 * @description 规范化 Prettier 文档 URL，避免 hash/search 或尾斜杠造成重复抓取。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizePrettierUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Prettier 文档 URL 是否应进入抓取队列。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitPrettierUrl(url: string): boolean {
  const { pathname } = new URL(url);

  return !pathname.startsWith('/docs/next');
}

/**
 * @description 从 Docusaurus 侧边栏推导 DevDocs 条目类型，贴近原版 Prettier filter。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function getPrettierEntryType(context: RuleBasedDocEntryContext): string | undefined {
  const activeLink = context.$('.menu__link--active').first();
  const sidebarCategory = activeLink
    .parents('.theme-doc-sidebar-item-category-level-1')
    .first()
    .find('.menu__link--sublist')
    .first();
  const categoryName = sanitizePrettierHeading(sidebarCategory.text());
  const activeName = sanitizePrettierHeading(activeLink.text());
  const type = categoryName || activeName || context.title;

  return CATEGORY_TYPES_USING_PAGE_TITLE.has(type) ? context.title : type;
}

/**
 * @description 收集 Prettier 页面内二级标题，作为可搜索的锚点条目。
 * @param context 规则化条目上下文。
 * @returns 补充索引条目。
 */
function collectPrettierHeadingEntries(
  context: RuleBasedDocEntryContext
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = getPrettierEntryType(context);

  context.container.find('h2[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const name = sanitizePrettierHeading(node.text());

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
 * @description 清洗 Prettier Docusaurus 文档容器。
 * @param context 页面转换上下文。
 * @returns 清洗后的文档容器。
 */
function cleanPrettierContainer(context: PageTransformContext) {
  const container = context.$('article .markdown').first();

  normalizeTokenLineCodeBlocks(context.$, 'article .markdown pre');

  container
    .find(
      [
        '.hash-link',
        '.theme-edit-this-page',
        '.theme-doc-footer',
        '.pagination-nav',
        '.table-of-contents',
        'a.hash',
        'a.anchor',
        'hr',
        'iframe'
      ].join(', ')
    )
    .remove();

  container.find('pre').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
    node.removeAttr('tabindex');
  });

  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
    node.removeAttr('target');
  });

  rewriteInternalLinks(context.$, context.doc, context.url, 'article .markdown a[href]');

  return container;
}

/**
 * @description 获取 Prettier 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolvePrettierVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/prettier/latest'
  );

  return response.version;
}

/**
 * @description Prettier 文档定义。
 */
export const prettierDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'prettier',
  name: 'Prettier',
  slug: 'prettier',
  type: 'simple',
  baseUrl: 'https://prettier.io/docs/',
  startUrls: ['https://prettier.io/docs/'],
  currentVersion: '3.8.3',
  attribution: PRETTIER_ATTRIBUTION,
  runExpectations: {
    minPageCount: 20,
    minEntryCount: 70,
    requiredPaths: ['index', 'install', 'options', 'configuration'],
    requiredTypes: ['About', 'Install', 'Options'],
    requiredAttributionIncludes: ['James Long']
  },
  links: {
    home: 'https://prettier.io/',
    code: 'https://github.com/prettier/prettier'
  },
  canonicalizeUrl: canonicalizePrettierUrl,
  shouldVisit: shouldVisitPrettierUrl,
  discoverLinkSelector: '.menu__link[href], article .markdown a[href]',
  resolveVersion: resolvePrettierVersion,
  transform: {
    container: ({ $ }) => $('article .markdown').first(),
    cleanHtml: cleanPrettierContainer,
    titleResolver: (context) =>
      sanitizePrettierHeading(context.container.find('h1').first().text()) ||
      context.doc.name,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: getPrettierEntryType,
    collectEntries: collectPrettierHeadingEntries
  }
});
