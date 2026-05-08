import type { DocDefinition, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const C_BASE_URL = 'https://en.cppreference.com/w/c/';
const C_ATTRIBUTION = [
  '&copy; cppreference.com contributors',
  'Licensed under CC-BY-SA and GFDL.'
].join('<br>');
const ADDITIONAL_C_NAMES: Record<string, string[]> = {
  'Conditional inclusion': ['#if directive', '#else directive', '#elif directive', '#ifdef directive', '#ifndef directive', '#endif directive'],
  'Function specifiers': ['inline specifier', '_Noreturn specifier']
};
const REPLACE_C_NAMES: Record<string, string> = {
  'Error directive': '#error directive',
  'Filename and line information': '#line directive',
  'Implementation defined behavior control': '#pragma directive',
  'Replacing text macros': '#define directive',
  'Source file inclusion': '#include directive',
  'Warning directive': '#warning directive'
};

/**
 * @description 清理 C/cppreference 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeCText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 cppreference C URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeCUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/w/c') {
    parsed.pathname = '/w/c/';
  }

  return parsed.toString();
}

/**
 * @description 判断 cppreference C URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitCUrl(url: string): boolean {
  const pathname = new URL(url).pathname;

  return pathname.startsWith('/w/c/') && !pathname.includes('/edit') && !pathname.includes('/Talk:');
}

/**
 * @description cppreference C URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getCPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(/^\/w\/c\/?/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 解包 cppreference 展示包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapCNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 清洗 cppreference C 页面。
 * @param context 页面上下文。
 */
function cleanCContainer(context: RuleBasedDocPageContext): void {
  if (context.pagePath === 'index') {
    context.container.find('h1').remove();
    context.container.prepend('<h1>C Programming Language</h1>');
  }

  context.container
    .find(
      [
        '#siteSub',
        '#contentSub',
        '.printfooter',
        '.t-navbar',
        '.editsection',
        '#toc',
        '.t-dsc-sep',
        '.t-dcl-sep',
        '#catlinks',
        '.ambox-notice',
        '.mw-cite-backlink',
        '.t-example-live-link'
      ].join(', ')
    )
    .remove();
  unwrapCNodes(
    context,
    '#bodyContent, .mw-content-ltr, span[style], div[class^="t-ref"], .t-image, th > div, td > div, .t-dsc-see, .mainpagediv, code > b, tbody'
  );
  context.container.find('h2 > span[id], h3 > span[id], h4 > span[id], h5 > span[id], h6 > span[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');

    if (id) {
      node.parent().attr('id', id);
    }

    node.replaceWith(node.contents());
  });
  context.container.find('table[style], th[style], td[style]').removeAttr('style');
  context.container.find('table[cellpadding]').removeAttr('cellpadding');
  context.container.find('tt, span.source-c, span.source-cpp, span.t-c, span.t-lc, span.t-dsc-see-tt').each((_index, element) => {
    element.tagName = 'code';
    context.$(element).removeAttr('class');
  });
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const className = `${node.attr('class') ?? ''} ${node.parent().attr('class') ?? ''}`;
    node.attr('data-language', className.includes('cpp') ? 'cpp' : 'c');
    node.removeAttr('class');
    node.text(node.text().replace(/\t/gu, '        '));
  });
  context.container.find('code code, .mw-geshi').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getCPagePath(url)
  });
}

/**
 * @description 解析 cppreference C 页面标题原文。
 * @param context 条目上下文。
 * @returns 标题。
 */
function getCHeading(context: RuleBasedDocEntryContext): string {
  return sanitizeCText(context.$('#firstHeading').first().text() || context.container.find('h1').first().text());
}

/**
 * @description 解析 C 条目名称。
 * @param context 条目上下文。
 * @returns 条目名称。
 */
function resolveCName(context: RuleBasedDocEntryContext): string {
  let name = getCHeading(context)
    .replace('C keywords: ', '')
    .replace(/\s\(.+\)$/u, '')
    .split(',')[0]
    .trim();

  name = REPLACE_C_NAMES[name] ?? name;

  return name || context.doc.name;
}

/**
 * @description 解析 C 条目类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveCType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.includes('keyword')) {
    return 'C keywords';
  }

  const type = sanitizeCText(context.$('.t-navbar > div:nth-child(4) > :first-child').first().text())
    .replace(/\s+library$/u, '')
    .replace(/\s+utilities$/u, '');

  if (type) {
    return type;
  }

  if (context.pagePath.startsWith('string/')) {
    return 'String';
  }

  return 'C';
}

/**
 * @description 收集 C 页面别名条目。
 * @param context 条目上下文。
 * @returns 补充条目。
 */
function collectCEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const headingParts = getCHeading(context).split(',').slice(1).map((name) => sanitizeCText(name));
  const rootName = resolveCName(context);
  const names = [...headingParts, ...(ADDITIONAL_C_NAMES[rootName] ?? [])].filter(Boolean);

  return names.map((name) => ({
    name,
    path: context.pagePath,
    type: resolveCType(context),
    description: context.description
  }));
}

/**
 * @description cppreference C 文档定义，迁移原版 `cppref/c.rb` + `c/entries`。
 */
export const cDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'c',
  name: 'C',
  slug: 'c',
  type: 'cppref',
  baseUrl: C_BASE_URL,
  startUrls: [C_BASE_URL],
  attribution: C_ATTRIBUTION,
  runExpectations: {
    minPageCount: 200,
    minEntryCount: 250,
    requiredPaths: ['index', 'language/if', 'string/byte/memcpy'],
    requiredTypes: ['C keywords', 'String'],
    requiredAttributionIncludes: ['cppreference.com']
  },
  links: {
    home: 'https://en.cppreference.com/w/c',
    code: 'https://en.cppreference.com/w/Cppreference:Archives'
  },
  canonicalizeUrl: canonicalizeCUrl,
  shouldVisit: shouldVisitCUrl,
  discoverLinkSelector: 'a[href]',
  transform: {
    container: ({ $ }) => $('#content').first().length ? $('#content').first() : $('body').first(),
    pathResolver: (_doc, url) => getCPagePath(url),
    cleanHtml: cleanCContainer,
    titleResolver: (context) =>
      sanitizeCText(context.$('#firstHeading').first().text() || context.container.find('h1').first().text()) ||
      context.doc.name,
    entryType: resolveCType,
    rootEntryResolver: (context) => ({
      name: resolveCName(context),
      path: context.pagePath,
      type: resolveCType(context),
      description: context.description
    }),
    collectEntries: collectCEntries
  }
});
