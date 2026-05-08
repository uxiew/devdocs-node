import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  RawPageContext,
  SearchEntry
} from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const GO_BASE_URL = 'http://localhost:6060/pkg/';
const GO_BASE_ORIGIN = new URL(GO_BASE_URL).origin;
const GO_RELEASE = '1.26.0';
const GO_PUBLIC_PKG_PREFIXES = ['https://golang.org/pkg/', 'https://go.dev/pkg/'];
const GO_ATTRIBUTION = [
  '&copy; Google, Inc.',
  'Licensed under the Creative Commons Attribution License 3.0.'
].join('<br>');

/**
 * @description 清理 godoc 页面标题和索引文本。
 * @param text 原始文本。
 * @returns 适合页面标题与索引的文本。
 */
function sanitizeGoText(text: string): string {
  return text.replace(/\u25be/giu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 判断 URL 路径是否像可抓取的 godoc package 目录。
 * @param pathname URL pathname。
 * @returns 是否为 package 目录。
 */
function isGoPackagePath(pathname: string): boolean {
  return pathname.startsWith('/pkg/') && !pathname.slice('/pkg/'.length).includes('//');
}

/**
 * @description 规范化 Go/godoc URL，兼容原版本地 godoc 与历史公开 pkg URL。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeGoUrl(url: string): string {
  let nextUrl = url.replace('/pkg//', '/pkg/');

  for (const prefix of GO_PUBLIC_PKG_PREFIXES) {
    nextUrl = nextUrl.replace(prefix, GO_BASE_URL);
  }

  const parsed = new URL(nextUrl);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.origin === GO_BASE_ORIGIN && parsed.pathname.startsWith('/pkg')) {
    parsed.pathname = parsed.pathname.replace(/\/{2,}/gu, '/');

    if (parsed.pathname === '/pkg' || !parsed.pathname.endsWith('/')) {
      parsed.pathname = `${parsed.pathname}/`;
    }
  }

  return parsed.toString();
}

/**
 * @description 将 godoc pathname 转换为输出路径。
 * @param pathname URL pathname。
 * @returns 输出路径。
 */
function normalizeGoPagePath(pathname: string): string {
  const relativePath = pathname
    .replace(/^\/pkg\/?/u, '')
    .replace(/^\/+|\/+$/gu, '');

  return relativePath || 'index';
}

/**
 * @description 将 godoc URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getGoPagePath(_doc: DocDefinition, url: string): string {
  return normalizeGoPagePath(new URL(url).pathname);
}

/**
 * @description 判断 godoc URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitGoUrl(url: string): boolean {
  const parsed = new URL(url);
  const pagePath = normalizeGoPagePath(parsed.pathname);

  return isGoPackagePath(parsed.pathname) && pagePath !== 'runtime/msan';
}

/**
 * @description 在解析前把 godoc textarea 示例转成 pre，避免 DOM parser 折叠代码空白。
 * @param context 原始页面上下文。
 * @returns 预处理后的 HTML。
 */
function preParseGoHtml(context: RawPageContext): string {
  return context.html.replace(
    /<textarea\b(?=[^>]*\bclass=["'][^"']*\bcode\b)[^>]*>([\s\S]*?)<\/textarea>/giu,
    '<pre class="code">$1</pre>'
  );
}

/**
 * @description 用子节点替换包装节点，并尽量把 wrapper id 转移到第一个子元素。
 * @param node 需要解包的节点。
 */
function unwrapGoNode(node: Cheerio<AnyNode>): void {
  const id = node.attr('id');
  const firstChild = node.children().first();

  if (id && firstChild.length && !firstChild.attr('id')) {
    firstChild.attr('id', id);
  }

  node.replaceWith(node.contents());
}

/**
 * @description 清理 Go 根 package 列表页。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function cleanGoRootPage(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('h1').first().text('Go Programming Language');
  container.find('tr:first-child + tr, th:first-child + th, td:first-child + td').remove();
  container.find('td + td:empty').each((_index, element) => {
    const emptyCell = context.$(element);
    const previousCell = emptyCell.prev();

    previousCell.text(previousCell.text());
  });
}

/**
 * @description 把 godoc 短导航 dl/dd 转成更稳定的 ul/li。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function normalizeGoNavigationLists(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('#short-nav, #manual-nav').each((_index, element) => {
    const nav = context.$(element);
    const items = nav.find('dd').toArray();

    nav.empty();
    element.tagName = 'ul';

    for (const item of items) {
      item.tagName = 'li';
      nav.append(item);
    }
  });
}

/**
 * @description 把 godoc playground 示例规整为普通 Go 代码块。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function normalizeGoExamples(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('.play').each((_index, element) => {
    const play = context.$(element);
    const code = play.find('.code').first();

    if (code.length) {
      play.html(code.html() ?? code.text());
    }

    element.tagName = 'pre';
  });
}

/**
 * @description 为源码链接保留可见 Source 标记，同时把标题中的链接文字解包。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function normalizeGoSourceLinks(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('h2 a, h3 a').each((_index, element) => {
    const link = context.$(element);
    const href = link.attr('href');

    if (!href?.includes('/src/')) {
      return;
    }

    const sourceLink = context.$('<a></a>');
    sourceLink.attr('href', href);
    sourceLink.attr('class', 'source');
    sourceLink.text('Source');
    link.after(sourceLink);
    link.replaceWith(link.contents());
  });
}

/**
 * @description 清洗 godoc 页面主体。
 * @param context 规则化页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanGoContainer(context: RuleBasedDocPageContext) {
  const container = context.container;

  if (context.pagePath === 'index') {
    cleanGoRootPage(context, container);
  }

  container.find('#plusone, #nav, .pkgGopher, #footer, .collapsed, .permalink, #pkg-callgraph').remove();
  container.find('span[style], .toggleVisible, .expanded, div.toggle').each((_index, element) => {
    unwrapGoNode(context.$(element));
  });
  normalizeGoSourceLinks(context, container);
  container.find('h2, .exampleHeading').each((_index, element) => {
    const node = context.$(element);
    node.html(node.html()?.replace(/\u25be/giu, '') ?? '');

    if (element.tagName !== 'h2') {
      element.tagName = 'h4';
    }
  });
  normalizeGoNavigationLists(context, container);
  normalizeGoExamples(context, container);
  container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    pre.attr('data-language', 'go');
    pre.text(pre.text());
  });
  container.find('td[style], ul[style]').removeAttr('style');
  container.find('.toggleButton[title]').removeAttr('title');
  container.find('.toggleButton').removeAttr('class');
  rewriteInternalLinks(context.$, context.doc, context.url, '#page .container a[href]', {
    pathResolver: getGoPagePath
  });

  return container;
}

/**
 * @description 从页面内容推导 Go package 名称。
 * @param container 内容容器。
 * @returns package 或页面名称。
 */
function resolveGoNameFromContainer(container: Cheerio<AnyNode>): string {
  const importName = container.find('code').text().match(/import "([\w/]+)"/u)?.[1];

  if (importName) {
    return importName;
  }

  return sanitizeGoText(container.find('h1').first().text()).replace(/^Package\s+/u, '');
}

/**
 * @description 解析 Go 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveGoTitle(context: RuleBasedDocPageContext): string {
  return resolveGoNameFromContainer(context.container) || context.doc.name;
}

/**
 * @description 判断当前页面是否为 package 目录索引页。
 * @param context 规则化条目上下文。
 * @returns 是否跳过默认 entry。
 */
function isGoPackageDirectoryPage(context: RuleBasedDocEntryContext): boolean {
  return context.container.find('h1').first().next('.pkg-dir').length > 0;
}

/**
 * @description 根据 Go package 路径推导条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveGoType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath === 'index') {
    return 'Packages';
  }

  const packageRoot = context.pagePath.split('/')[0] ?? context.title;

  if (['math', 'net'].includes(packageRoot)) {
    return context.title.split('/').slice(0, 2).join('/');
  }

  return packageRoot;
}

/**
 * @description 从 manual-nav 文案和锚点推导 Go API 成员名称。
 * @param packageName 当前 package 短名称。
 * @param text 导航链接文本。
 * @param href 导航链接 href。
 * @param fullName 当前 package 完整名称。
 * @returns 搜索条目名称。
 */
function resolveGoMemberEntryName(
  packageName: string,
  text: string,
  href: string,
  fullName: string
): string | undefined {
  const typeMatch = text.match(/^type\s+(\w+)/u);

  if (typeMatch?.[1]) {
    return `${packageName}.${typeMatch[1]}`;
  }

  const functionMatch = text.match(/^func\s+(?:\(.+\)\s+)?(\w+)[([]/u);

  if (functionMatch?.[1]) {
    const functionName = functionMatch[1];
    const owner = href.slice(1).match(new RegExp(`^(\\w+)\\.${functionName}$`, 'u'))?.[1];
    return `${packageName}.${owner ? `${owner}.` : ''}${functionName}()`;
  }

  if (text === 'Constants') {
    return `${fullName} constants`;
  }

  if (text === 'Variables') {
    return `${fullName} variables`;
  }

  return undefined;
}

/**
 * @description 收集 Go package 的 manual-nav API 索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectGoEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (context.pagePath === 'index') {
    return [];
  }

  const packageName = context.title.split('/').pop() ?? context.title;
  const entries: SearchEntry[] = [];

  context.container.find('#manual-nav a[href]').each((_index, element) => {
    const link = context.$(element);
    const href = link.attr('href') ?? '';
    const text = sanitizeGoText(link.text());
    const name = resolveGoMemberEntryName(packageName, text, href, context.title);

    if (!name || !href.startsWith('#')) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}${href}`,
      type: context.title,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 Go 当前 release 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本。
 */
async function resolveGoVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://go.dev/dl/');

  return html.match(/go(1[0-9.]+[0-9])/u)?.[1];
}

/**
 * @description Go/godoc 文档定义，用于压测本地源文档、目录页和 package API 索引。
 */
export const goDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'go',
  name: 'Go',
  slug: 'go',
  type: 'go',
  baseUrl: GO_BASE_URL,
  startUrls: [GO_BASE_URL],
  currentVersion: GO_RELEASE,
  release: GO_RELEASE,
  attribution: GO_ATTRIBUTION,
  runExpectations: {
    minPageCount: 200,
    minEntryCount: 600,
    requiredPaths: ['index', 'fmt', 'net/http'],
    requiredTypes: ['Packages', 'fmt', 'net/http'],
    requiredAttributionIncludes: ['Google', 'Creative Commons Attribution License 3.0']
  },
  links: {
    home: 'https://golang.org/',
    code: 'https://go.googlesource.com/go'
  },
  canonicalizeUrl: canonicalizeGoUrl,
  shouldVisit: shouldVisitGoUrl,
  preParse: preParseGoHtml,
  discoverLinkSelector: '#page .container a[href]',
  resolveVersion: resolveGoVersion,
  transform: {
    container: '#page .container',
    pathResolver: getGoPagePath,
    cleanHtml: cleanGoContainer,
    titleResolver: resolveGoTitle,
    entryType: resolveGoType,
    rootEntryResolver: (context) =>
      isGoPackageDirectoryPage(context)
        ? null
        : {
            name: context.title,
            path: context.pagePath,
            type: resolveGoType(context),
            description: context.description
          },
    collectEntries: collectGoEntries
  }
});
