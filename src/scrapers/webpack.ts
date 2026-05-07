import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const WEBPACK_ATTRIBUTION =
  '&copy; JS Foundation and other contributors<br>Licensed under the Creative Commons Attribution License 4.0.';
const WEBPACK_DIRECTORY_TYPES: Record<string, string> = {
  concepts: 'Concepts',
  guides: 'Guides',
  api: 'API',
  configuration: 'Configuration',
  loaders: 'Loaders',
  plugins: 'Plugins'
};
const WEBPACK_START_PATHS = [
  'concepts/',
  'guides/',
  'api/',
  'configuration/',
  'loaders/',
  'plugins/'
];

/**
 * @description 清理 Webpack 标题与目录文本。
 * @param text 原始文本。
 * @returns 可用于索引的文本。
 */
function sanitizeWebpackText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Webpack URL，保持目录页尾斜杠并移除 hash/search。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeWebpackUrl(url: string): string {
  const parsed = new URL(url);
  parsed.protocol = 'https:';
  parsed.hash = '';
  parsed.search = '';

  if (!parsed.pathname.endsWith('/') && !/\.[a-z0-9]+$/iu.test(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Webpack URL 是否属于当前文档迁移范围。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitWebpackUrl(url: string): boolean {
  const { pathname } = new URL(url);

  if (pathname.includes('/printable/')) {
    return false;
  }

  return /^\/(concepts|guides|api|configuration|loaders|plugins)(?:\/|$)/u.test(pathname);
}

/**
 * @description 用子节点替换包装节点。
 * @param context 页面转换上下文。
 * @param selector 需要解包的选择器。
 */
function unwrapWebpackNodes(context: PageTransformContext, selector: string): void {
  context.$(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 规整 Webpack 代码块为纯文本 pre[data-language]。
 * @param context 页面转换上下文。
 */
function normalizeWebpackCodeBlocks(context: PageTransformContext): void {
  context.$('main .markdown pre > code').each((_index, element) => {
    const code = context.$(element);
    const pre = code.parent();
    const language = code.attr('class')?.match(/language-(\w+)/u)?.[1];

    pre.text(pre.text().trim());
    pre.attr('data-language', language?.replace('jsx', 'js') ?? 'js');
    pre.removeAttr('class');
  });
}

/**
 * @description 清洗 Webpack 文档内容容器。
 * @param context 页面转换上下文。
 * @returns 清洗后的内容容器。
 */
function cleanWebpackContainer(context: PageTransformContext) {
  const container = context.$('main .markdown').first();

  if (context.url.endsWith('/guides/')) {
    container.find('h1').first().text('webpack');
  }

  container
    .find(
      [
        'hr',
        '.page__edit',
        '.adjacent-links',
        '.contributors',
        '.icon-link',
        '.header-link',
        '#maintainers',
        '#maintainers + table',
        '#maintainer',
        '#maintainer + table',
        '.page-links__link',
        '.page-links__gap'
      ].join(', ')
    )
    .remove();
  container.find('h2, h3').each((_index, element) => {
    const node = context.$(element);

    if (node.text().includes('Contributors')) {
      node.remove();
    }
  });
  unwrapWebpackNodes(context, 'main .markdown > div, main .markdown .tip-content');
  container.find('img[src*="shields.io"]').each((_index, element) => {
    context.$(element).parents('p').first().remove();
  });
  container.find('[class*="print:hidden"]').remove();
  normalizeWebpackCodeBlocks(context);
  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
  });
  rewriteInternalLinks(context.$, context.doc, context.url, 'main .markdown a[href]');

  return container;
}

/**
 * @description 推导 Webpack 页面类型。
 * @param pagePath 输出路径。
 * @returns 页面类型。
 */
function getWebpackTypeByPath(pagePath: string): string | undefined {
  return WEBPACK_DIRECTORY_TYPES[pagePath.split('/')[0]];
}

/**
 * @description 推导 Webpack 页面根条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function getWebpackEntryType(context: RuleBasedDocEntryContext): string | undefined {
  return getWebpackTypeByPath(context.pagePath);
}

/**
 * @description 解析 Webpack 页面标题，贴近原版 entries filter 的名称修正。
 * @param context 规则化条目上下文。
 * @returns 标题。
 */
function resolveWebpackTitle(context: RuleBasedDocPageContext): string {
  const title = sanitizeWebpackText(context.container.find('h1').first().text()) || context.doc.name;

  return title.replace(' - ', ': ');
}

/**
 * @description 从标题节点中提取锚点 id。
 * @param context 规则化条目上下文。
 * @param selector 标题选择器。
 * @returns id 与标题节点列表。
 */
function collectHeadingIds(
  context: RuleBasedDocEntryContext,
  selector: string
): Array<{ id: string; name: string }> {
  const headings: Array<{ id: string; name: string }> = [];

  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id') ?? node.find('[id]').first().attr('id');
    const name = sanitizeWebpackText(node.text());

    if (id && name) {
      headings.push({ id, name });
    }
  });

  return headings;
}

/**
 * @description 收集 Webpack 配置页与 API 页额外索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectWebpackEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = getWebpackEntryType(context);

  if (context.pagePath.startsWith('configuration')) {
    return collectHeadingIds(context, 'h2').map((heading) => ({
      name: heading.name,
      path: `${context.pagePath}#${heading.id}`,
      type
    }));
  }

  if (context.pagePath.startsWith('api') && context.pagePath !== 'api/parser') {
    return collectHeadingIds(context, 'h3').map((heading) => ({
      name: `${context.title.split(':')[0]}: ${heading.name.replace(/\(.+\)/u, '()')}`,
      path: `${context.pagePath}#${heading.id}`,
      type
    }));
  }

  return [];
}

/**
 * @description 获取 Webpack 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本。
 */
async function resolveWebpackVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/webpack/latest'
  );

  return response.version;
}

/**
 * @description Webpack 文档定义，用于压测多目录复杂文档迁移。
 */
export const webpackDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'webpack',
  name: 'webpack',
  type: 'webpack',
  baseUrl: 'https://webpack.js.org/',
  startUrls: WEBPACK_START_PATHS.map((path) => `https://webpack.js.org/${path}`),
  currentVersion: '5.106.2',
  attribution: WEBPACK_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 160,
    requiredPaths: ['guides', 'concepts', 'api', 'configuration', 'configuration/devtool'],
    requiredTypes: ['Guides', 'Concepts', 'API', 'Configuration'],
    requiredAttributionIncludes: ['JS Foundation', 'Creative Commons']
  },
  links: {
    home: 'https://webpack.js.org/',
    code: 'https://github.com/webpack/webpack'
  },
  canonicalizeUrl: canonicalizeWebpackUrl,
  shouldVisit: shouldVisitWebpackUrl,
  discoverLinkSelector: 'nav a[href], main .markdown a[href]',
  resolveVersion: resolveWebpackVersion,
  transform: {
    container: ({ $ }) => $('main .markdown').first(),
    cleanHtml: cleanWebpackContainer,
    titleResolver: resolveWebpackTitle,
    entryType: getWebpackEntryType,
    collectEntries: collectWebpackEntries
  }
});
