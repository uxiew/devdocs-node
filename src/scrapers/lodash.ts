import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext
} from './rule-based-doc.js';

const LODASH_RELEASE = '4.18.1';
const LODASH_ATTRIBUTION =
  '&copy; JS Foundation and other contributors<br>Licensed under the MIT License.';

/**
 * @description 清理 Lodash 文档中的标题与目录文本。
 * @param text 原始文本。
 * @returns 压缩空白后的文本。
 */
function sanitizeLodashText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将目录项转换为 DevDocs 风格的 API 名称。
 * @param text 目录项原始文本。
 * @returns 只保留第一个 API 名称的索引名称。
 */
function sanitizeLodashEntryName(text: string): string {
  return sanitizeLodashText(text).replace(/\s.*$/u, '');
}

/**
 * @description 规范化 Lodash 文档 URL，避免 `/docs` 与版本页产生重复输出路径。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeLodashUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = `/docs/${LODASH_RELEASE}/`;
  } else if (parsed.pathname === `/docs/${LODASH_RELEASE}`) {
    parsed.pathname = `/docs/${LODASH_RELEASE}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Lodash URL 是否属于当前版本的单页文档。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitLodashUrl(url: string): boolean {
  const { pathname } = new URL(url);

  return pathname === `/docs/${LODASH_RELEASE}/` || pathname === `/docs/${LODASH_RELEASE}`;
}

/**
 * @description 用子节点替换包装节点，贴近原版 Lodash clean_html filter。
 * @param context 页面转换上下文。
 * @param selector 需要解包的选择器。
 */
function unwrapLodashNodes(context: PageTransformContext, selector: string): void {
  context.$(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 规整 Lodash 示例代码块，去除高亮 span 并保留 JavaScript 语言标记。
 * @param context 页面转换上下文。
 */
function normalizeLodashCodeBlocks(context: PageTransformContext): void {
  context.$('.doc-container pre').each((_index, element) => {
    const node = context.$(element);
    const html = node.html() ?? '';

    node.html(
      html
        .replace(/<\/div>/giu, '</div>\n')
        .replace(/&nbsp;/giu, ' ')
        .replace(/&amp;ampamp;/giu, '&amp;amp;')
    );
    node.text(node.text().replace(/\u00a0/gu, ' ').trim());
    node.attr('data-language', 'javascript');
    node.removeAttr('class');
    node.removeAttr('style');
  });
}

/**
 * @description 清洗 Lodash 单页文档容器。
 * @param context 页面转换上下文。
 * @returns 清洗后的主内容容器。
 */
function cleanLodashContainer(context: PageTransformContext) {
  const container = context.$('.doc-container').first();

  unwrapLodashNodes(
    context,
    '.doc-container > div, .doc-container > div > div, .doc-container .highlight:not(pre)'
  );
  container.find('script, style').remove();

  container.find('h2, h3').each((_index, element) => {
    const node = context.$(element);
    node.text(sanitizeLodashText(node.text()));
  });

  container.find('h3 + p > a:first-child').each((_index, element) => {
    const link = context.$(element);
    const parent = link.parent();
    const heading = parent.prev();

    heading.append(`<div class="_heading-links">${parent.html() ?? ''}</div>`);
    parent.remove();
  });

  normalizeLodashCodeBlocks(context);
  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('style');
  });

  return container;
}

/**
 * @description 从 Lodash 目录收集 API 锚点索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引条目。
 */
function collectLodashEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.$('.toc-container h2').each((_index, heading) => {
    const headingNode = context.$(heading);
    const type = sanitizeLodashText(headingNode.text());

    headingNode.parent().find('a[href^="#"]').each((_linkIndex, link) => {
      const linkNode = context.$(link);
      const href = linkNode.attr('href');
      const name = sanitizeLodashEntryName(linkNode.text());

      if (!href || !name) {
        return;
      }

      entries.push({
        name,
        path: `${context.pagePath}${href}`,
        type
      });
    });
  });

  return entries;
}

/**
 * @description 从 Lodash 文档站点读取当前选中的文档版本。
 * @param fetcher 远程获取器。
 * @returns 当前 Lodash 文档版本。
 */
async function resolveLodashVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://lodash.com/docs/');
  const selectedVersion = html.match(/<option[^>]*selected[^>]*>\s*([^<\s]+)/iu)?.[1];

  return selectedVersion;
}

/**
 * @description Lodash 文档定义。
 */
export const lodashDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'lodash',
  name: 'lodash',
  slug: 'lodash',
  type: 'simple',
  baseUrl: `https://lodash.com/docs/${LODASH_RELEASE}/`,
  startUrls: [`https://lodash.com/docs/${LODASH_RELEASE}/`],
  currentVersion: LODASH_RELEASE,
  attribution: LODASH_ATTRIBUTION,
  runExpectations: {
    minPageCount: 1,
    minEntryCount: 300,
    requiredPaths: ['index'],
    requiredTypes: ['Array', 'Collection', 'Object'],
    requiredAttributionIncludes: ['JS Foundation', 'MIT License']
  },
  links: {
    home: 'https://lodash.com/',
    code: 'https://github.com/lodash/lodash/'
  },
  canonicalizeUrl: canonicalizeLodashUrl,
  shouldVisit: shouldVisitLodashUrl,
  resolveVersion: resolveLodashVersion,
  transform: {
    container: ({ $ }) => $('.doc-container').first(),
    cleanHtml: cleanLodashContainer,
    titleResolver: () => 'lodash',
    entryType: 'lodash',
    collectEntries: collectLodashEntries
  }
});
