import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const DART_RELEASE = '2.18.5';
const DART_BASE_URL = `https://api.dart.dev/stable/${DART_RELEASE}/`;
const DART_ATTRIBUTION = [
  '&copy; 2012 the Dart project authors',
  'Licensed under the BSD 3-Clause "New" or "Revised" License.'
].join('<br>');

/**
 * @description 清理 Dart 文档文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeDartText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Dart API URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeDartUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  return parsed.toString();
}

/**
 * @description 判断 Dart API URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitDartUrl(url: string): boolean {
  const pathname = new URL(url).pathname;

  return pathname.endsWith('.html') || pathname.endsWith('/');
}

/**
 * @description Dart URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getDartPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(new URL(DART_BASE_URL).pathname, '')
      .replace(/\/index\.html$/u, '/index')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 解除包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapDartNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 清洗 Dart API 页面。
 * @param context 页面上下文。
 */
function cleanDartContainer(context: RuleBasedDocPageContext): void {
  const legacyTitle = context.$('h1.title').first();

  if (legacyTitle.length) {
    const name = sanitizeDartText(legacyTitle.children().last().text());
    const kind = sanitizeDartText(legacyTitle.find('.kind').first().text());
    context.container.prepend(`<h1>${name} ${kind}</h1>`);
  }

  if (context.pagePath === 'index' && !context.container.children('h1').length) {
    context.container.prepend('<h1>Dart SDK</h1>');
  }

  context.container.find('#external-links, .feature-null-safety').remove();
  context.container.find('div > h1').each((_index, element) => {
    const node = context.$(element);
    node.parent().replaceWith(node);
  });
  context.container.find('section:not(.multi-line-signature)').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const firstChild = node.children().first();

    if (id && firstChild.length && !firstChild.attr('id')) {
      firstChild.attr('id', id);
    }

    node.replaceWith(node.contents());
  });
  unwrapDartNodes(context, 'span');
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    node.attr('data-language', 'dart');
    node.text(node.text().trim());
  });
  context.container.find('.properties, .property, .callables, .callable').removeAttr('class');
  rewriteInternalLinks(context.$, context.doc, context.url, '.main-content a[href]', {
    pathResolver: (_doc, url) => getDartPagePath(url)
  });
}

/**
 * @description 从 Dart 面包屑推导库/分类。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveDartType(context: RuleBasedDocEntryContext): string {
  return sanitizeDartText(context.$('.breadcrumbs > li:nth-child(2)').first().text()).split(' ')[0] || 'Dart';
}

/**
 * @description 推导 Dart 条目名。
 * @param context 条目上下文。
 * @returns 条目名。
 */
function resolveDartRootName(context: RuleBasedDocEntryContext): string {
  const title = sanitizeDartText(context.container.children('h1').first().text() || context.title);
  const breadcrumbs = context.$('.breadcrumbs li:not(.self-crumb) > a').map((_index, element) => sanitizeDartText(context.$(element).text())).toArray();
  const name = title.replace(/\s+(?:class|library|function|property|method)$/iu, '');

  if (breadcrumbs.length >= 3) {
    return `${breadcrumbs[2]}.${name}`;
  }

  return breadcrumbs.length === 2 && !/\s+class$/iu.test(title) ? breadcrumbs[1] : name;
}

/**
 * @description 获取 Dart API 最新版本。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveDartVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://api.dart.dev/');
  const label = html.match(/<footer[^>]*>[\s\S]*?<span[^>]*>(.*?)<\/span>/iu)?.[1] ?? '';

  return sanitizeDartText(label.replace(/<[^>]+>/gu, '')).replace(/^Dart\s*/iu, '') || undefined;
}

/**
 * @description Dart API 文档定义，迁移原版 `dart.rb` 当前 v2 配置。
 */
export const dartDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'dart',
  name: 'Dart',
  slug: 'dart',
  type: 'dart',
  baseUrl: DART_BASE_URL,
  startUrls: [`${DART_BASE_URL}index.html`],
  currentVersion: DART_RELEASE,
  release: DART_RELEASE,
  attribution: DART_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 100,
    requiredPaths: ['index', 'dart-core/dart-core-library', 'dart-core/String-class'],
    requiredTypes: ['dart:core'],
    requiredAttributionIncludes: ['Dart project authors', 'BSD 3-Clause']
  },
  links: {
    home: 'https://dart.dev/',
    code: 'https://github.com/dart-lang/sdk'
  },
  canonicalizeUrl: canonicalizeDartUrl,
  shouldVisit: shouldVisitDartUrl,
  discoverLinkSelector: '.main-content a[href], .sidebar a[href]',
  resolveVersion: resolveDartVersion,
  transform: {
    container: ({ $ }) => $('.main-content').first(),
    pathResolver: (_doc, url) => getDartPagePath(url),
    cleanHtml: cleanDartContainer,
    titleResolver: (context) =>
      sanitizeDartText(context.container.children('h1').first().text()) || context.doc.name,
    entryType: resolveDartType,
    rootEntryResolver: (context) => ({
      name: resolveDartRootName(context),
      path: context.pagePath,
      type: resolveDartType(context),
      description: context.description
    })
  }
});
