import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, PageTransformContext, RawPageContext, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createRuleBasedDocDefinition, type RuleBasedDocEntryContext, type RuleBasedDocPageContext } from './rule-based-doc.js';

const RUST_ATTRIBUTION = [
  '&copy; 2010 The Rust Project Developers',
  'Licensed under the Apache License, Version 2.0 or the MIT license, at your option.'
].join('<br>');
const RUST_BASE_URL = 'https://doc.rust-lang.org/';
const RUST_START_URLS = [
  'https://doc.rust-lang.org/book/index.html',
  'https://doc.rust-lang.org/reference/introduction.html',
  'https://doc.rust-lang.org/std/index.html',
  'https://doc.rust-lang.org/error_codes/error-index.html'
];
const RUST_ALLOWED_PATH_PREFIXES = ['book/', 'reference/', 'std/', 'error_codes/'];
const RUST_SKIPPED_PATHS = new Set(['book/README', 'book/ffi']);

/**
 * @description 清理 Rust 文档标题、索引与代码文本。
 * @param text 原始文本。
 * @returns 适合输出的文本。
 */
function sanitizeRustText(text: string): string {
  return text.replace(/§|Copy item path/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 获取相对于 Rust 文档根的 URL 路径。
 * @param url 原始 URL。
 * @returns 相对路径。
 */
function getRustRelativePath(url: string): string {
  const pathname = new URL(url).pathname;
  const basePath = new URL(RUST_BASE_URL).pathname;

  return pathname.startsWith(basePath)
    ? pathname.slice(basePath.length)
    : pathname.replace(/^\/+/, '');
}

/**
 * @description 把 Rust URL 路径转换为产物路径。
 * @param relativePath Rust 根下的相对路径。
 * @returns 产物路径。
 */
function normalizeRustPagePath(relativePath: string): string {
  return (
    relativePath
      .replace(/\/index\.html$/u, '/index')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 规范化 Rust 文档 URL，合并 stable/nightly 别名与 index.html。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeRustUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/^\/(?:nightly|stable)\//u, '/');
  parsed.pathname = parsed.pathname.replace('/unicode/u_str', '/unicode/str/');
  parsed.pathname = parsed.pathname.replace('/std/std/', '/std/');

  if (parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}index.html`;
  }

  return parsed.toString();
}

/**
 * @description 将 Rust URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getRustPagePath(_doc: DocDefinition, url: string): string {
  return normalizeRustPagePath(getRustRelativePath(url));
}

/**
 * @description 判断 Rust 页面路径是否在迁移范围内。
 * @param pagePath 输出路径。
 * @returns 是否允许抓取。
 */
function isAllowedRustPagePath(pagePath: string): boolean {
  return RUST_ALLOWED_PATH_PREFIXES.some((prefix) => pagePath.startsWith(prefix));
}

/**
 * @description 判断 Rust URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitRustUrl(url: string): boolean {
  const relativePath = getRustRelativePath(url);
  const pagePath = normalizeRustPagePath(relativePath);
  const filename = pagePath.split('/').pop() ?? '';

  if (!isAllowedRustPagePath(pagePath) || RUST_SKIPPED_PATHS.has(pagePath)) {
    return false;
  }

  if (
    (relativePath && !relativePath.endsWith('/') && !relativePath.endsWith('.html')) ||
    filename === 'print' ||
    pagePath.startsWith('book/second-edition/')
  ) {
    return false;
  }

  return true;
}

/**
 * @description 跳过 Rust 站点上的重定向、404 与空响应。
 * @param context 原始页面上下文。
 * @returns 是否继续处理。
 */
function shouldProcessRustResponse(context: RawPageContext): boolean {
  return (
    context.html.trim().length > 0 &&
    !/http-equiv=["']refresh["']/iu.test(context.html) &&
    !/<title>Not Found<\/title>/iu.test(context.html)
  );
}

/**
 * @description 在解析前保护 Rust 标题式代码块与语法块的空白。
 * @param context 原始页面上下文。
 * @returns 预处理后的 HTML。
 */
function preParseRustHtml(context: RawPageContext): string {
  return context.html
    .replace(/<h([1-6]) class="code-header">([\s\S]*?)<\/h\1>/gu, '<pre class="code-header">$2</pre>')
    .replace(/<div class="grammar-container">([\s\S]+?)<\/div>/gu, '<pre class="grammar-container">$1</pre>');
}

/**
 * @description 用子节点替换包装节点。
 * @param context 页面转换上下文。
 * @param node 需要解包的节点。
 */
function unwrapRustNode(context: PageTransformContext, node: Cheerio<AnyNode>): void {
  node.replaceWith(node.contents());
}

/**
 * @description 判断 Rust 输出路径是否属于 mdBook 风格页面。
 * @param pagePath 输出路径。
 * @returns 是否为 book/reference/error codes 页面。
 */
function isRustBookLikePage(pagePath: string): boolean {
  return pagePath.startsWith('book/') || pagePath.startsWith('reference/') || pagePath.startsWith('error_codes/');
}

/**
 * @description 从 Rust 页面中选择主内容容器。
 * @param context 页面转换上下文。
 * @returns 主内容容器。
 */
function resolveRustContainer(context: PageTransformContext): Cheerio<AnyNode> {
  const pagePath = getRustPagePath(context.doc, context.url);

  return isRustBookLikePage(pagePath)
    ? context.$('main').first()
    : context.$('#main-content, #main, main').first();
}

/**
 * @description 规整 Rust 代码块语言与包装。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function normalizeRustCodeBlocks(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    const code = pre.children('code').first();
    const className = `${pre.attr('class') ?? ''} ${code.attr('class') ?? ''}`;
    const text = code.length ? code.text() : pre.text();

    if (/\brust\b|item-decl|code-header/u.test(className)) {
      pre.attr('data-language', 'rust');
    }

    pre.text(text.trim());
    pre.removeAttr('class');
  });
}

/**
 * @description 清理 Rust 书籍、Reference 与 error code 页面。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function cleanRustBookLikeContainer(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  if (getRustPagePath(context.doc, context.url) === 'book/index') {
    container.find('h1').first().text('Rust Documentation');
  }

  container.find('a.header').each((_index, element) => unwrapRustNode(context, context.$(element)));
  container.find('.doc-anchor, .rule-link, .rusttest, .test-arrow, hr').remove();
}

/**
 * @description 清理 rustdoc 标准库页面。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function cleanRustdocContainer(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container
    .find('.toggle-wrapper, .anchor, .doc-anchor, .rule-link, .rusttest, .test-arrow, hr, #copy-path, rustdoc-toolbar, .collapse-toggle')
    .remove();
  container.find('details').each((_index, element) => {
    const details = context.$(element);
    details.children('summary').remove();
    unwrapRustNode(context, details);
  });
  container.find('.main-heading > h1').each((_index, element) => {
    const heading = context.$(element);
    heading.find('button').remove();
    heading.text(sanitizeRustText(heading.text()));
  });
  container.find('.docblock.attributes').each((_index, element) => {
    const node = context.$(element);

    if (node.text().includes('#[must_use]')) {
      node.remove();
    }
  });
}

/**
 * @description 清洗 Rust 页面主体。
 * @param context 规则化页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanRustContainer(context: RuleBasedDocPageContext) {
  const container = context.container;

  if (isRustBookLikePage(context.pagePath)) {
    cleanRustBookLikeContainer(context, container);
  } else {
    cleanRustdocContainer(context, container);
  }

  normalizeRustCodeBlocks(context, container);
  container.find('*').each((_index, element) => {
    context.$(element).removeAttr('style');
  });
  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href], #main-content a[href]', {
    pathResolver: getRustPagePath
  });

  return container;
}

/**
 * @description 提取 Rust 页面主标题。
 * @param context 规则化页面上下文。
 * @returns 标题文本。
 */
function getRustHeadingText(context: RuleBasedDocPageContext): string {
  return sanitizeRustText(
    context.container.find('.main-heading h1, main h1, h1, main h2, h2').first().text()
  );
}

/**
 * @description 归一化 rustdoc item 标题，移除 Struct/Crate 等前缀。
 * @param heading 原始标题。
 * @returns item 名称。
 */
function normalizeRustItemName(heading: string): string {
  return heading.replace(/^(?:Crate|Module|Struct|Enum|Trait|Function|Macro|Type Alias|Union|Constant|Static|Primitive Type|Keyword)\s+/u, '');
}

/**
 * @description 解析 Rust 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveRustTitle(context: RuleBasedDocPageContext): string {
  const { pagePath } = context;
  const heading = getRustHeadingText(context);

  if (pagePath === 'book/index') {
    return 'Rust Documentation';
  }

  if (pagePath.startsWith('book/appendix')) {
    return heading || 'Appendix';
  }

  if (pagePath.startsWith('book/')) {
    const chapter = pagePath.match(/book\/ch(\d+)-(\d+)/u);
    return chapter && heading ? `${chapter[1]}.${chapter[2]}. ${heading}` : heading || 'Introduction';
  }

  if (pagePath.startsWith('reference/')) {
    return heading || context.doc.name;
  }

  if (pagePath === 'error_codes/error-index') {
    return 'Compiler Errors';
  }

  if (pagePath.startsWith('error_codes/')) {
    return pagePath.split('/').pop()?.toUpperCase() ?? 'Compiler Error';
  }

  const itemName = normalizeRustItemName(heading || context.doc.name);
  const pathParts = pagePath.split('/');

  if (pathParts.length === 2) {
    return itemName;
  }

  if (pathParts.at(-1) === 'index') {
    pathParts.pop();
  }

  const moduleName = pathParts.slice(0, -1).join('::');
  return itemName.startsWith(moduleName) ? itemName : `${moduleName}::${itemName}`;
}

/**
 * @description 解析 Rust 搜索条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function getRustEntryType(context: RuleBasedDocEntryContext): string {
  const { pagePath } = context;

  if (pagePath.startsWith('book/')) {
    return 'Guide';
  }

  if (pagePath.startsWith('reference/')) {
    return 'Reference';
  }

  if (pagePath.startsWith('error_codes/')) {
    return 'Compiler Errors';
  }

  return pagePath.split('/').slice(0, -1).slice(0, 2).join('::') || 'std';
}

/**
 * @description 收集 rustdoc 方法索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectRustEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries = new Map<string, SearchEntry>();

  if (isRustBookLikePage(context.pagePath)) {
    return [];
  }

  context.container.find('.method[id]').each((_index, element) => {
    const method = context.$(element);
    const id = method.attr('id');
    const methodName =
      sanitizeRustText(method.find('a.fn').first().text()) ||
      id?.replace(/^method\./u, '').replace(/-\d+$/u, '');

    if (!id || !methodName) {
      return;
    }

    const name = `${context.title}::${methodName}`;
    entries.set(name, { name, path: `${context.pagePath}#${id}`, type: getRustEntryType(context) });
  });

  return [...entries.values()];
}

/**
 * @description 获取 Rust 当前稳定版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveRustVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://www.rust-lang.org/');
  return html.match(/Version\s+([\d.]+)/iu)?.[1];
}

/**
 * @description Rust 官方文档定义，用于压测多入口 mdBook 与 rustdoc API 文档。
 */
export const rustDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'rust',
  name: 'Rust',
  slug: 'rust',
  type: 'rust',
  baseUrl: RUST_BASE_URL,
  startUrls: RUST_START_URLS,
  currentVersion: '1.95.0',
  attribution: RUST_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 300,
    requiredPaths: ['book/index', 'reference/introduction', 'std/index', 'std/vec/struct.Vec', 'error_codes/error-index'],
    requiredTypes: ['Guide', 'Reference', 'std', 'Compiler Errors'],
    requiredAttributionIncludes: ['Rust Project Developers', 'Apache License']
  },
  links: {
    home: 'https://www.rust-lang.org/',
    code: 'https://github.com/rust-lang/rust'
  },
  canonicalizeUrl: canonicalizeRustUrl,
  shouldVisit: shouldVisitRustUrl,
  processResponse: shouldProcessRustResponse,
  preParse: preParseRustHtml,
  discoverLinkSelector: 'main a[href], #main-content a[href], .sidebar a[href]',
  resolveVersion: resolveRustVersion,
  transform: {
    container: resolveRustContainer,
    pathResolver: getRustPagePath,
    cleanHtml: cleanRustContainer,
    titleResolver: resolveRustTitle,
    entryType: getRustEntryType,
    collectEntries: collectRustEntries
  }
});
