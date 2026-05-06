import type {
  DocDefinition,
  Fetcher,
  PageTransformContext
} from '../domain/contracts.js';
import {
  getFirstMatchedContainer,
} from '../html-core/structure.js';
import {
  annotateLists,
  annotateTables,
  ensureHeadingIds,
  normalizeAdmonitions,
  normalizeHeadingHierarchy
} from '../html-core/semantics.js';
import { isUrlInsideBaseUrl } from '../pipeline/base-urls.js';
import { toDocPath } from '../pipeline/path.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createRuleBasedDocDefinition } from './rule-based-doc.js';
import {
  createRemoveNodesFilter,
  createReplaceIframesWithLinksFilter
} from '../runtime/html-filters.js';

const GLOBAL_OBJECT_TYPES = [
  'Array',
  'ArrayBuffer',
  'Atomics',
  'Boolean',
  'DataView',
  'Date',
  'Function',
  'Generator',
  'Intl',
  'JSON',
  'Map',
  'Math',
  'Number',
  'Object',
  'PluralRules',
  'Promise',
  'Reflect',
  'RegExp',
  'Set',
  'SharedArrayBuffer',
  'SIMD',
  'String',
  'Symbol',
  'TypedArray',
  'WeakMap',
  'WeakSet'
];

const INTL_OBJECTS = ['Collator', 'DateTimeFormat', 'NumberFormat'];

const SKIP_PATHS = new Set([
  'Methods_Index',
  'Properties_Index',
  'Operators/Legacy_generator_function',
  'Statements/Legacy_generator_function',
  'Global_Objects',
  'Operators',
  'Statements'
]);

const SKIP_PATTERNS = [
  /additional_examples/i,
  /noSuchMethod/i,
  /Deprecated_and_obsolete_features/
];

const LEGACY_PREFIXES = [
  'https://developer.mozilla.org/en-US/docs/JavaScript/Reference',
  'https://developer.mozilla.org/en/JavaScript/Reference',
  'https://developer.mozilla.org/En/Core_JavaScript_1.5_Reference',
  'https://developer.mozilla.org/en/Core_JavaScript_1.5_Reference'
];

const REPLACE_PATHS: Record<string, string> = {
  template_strings: 'Template_literals',
  'Functions_and_function_scope/Strict_mode': 'Strict_mode'
};

/**
 * @description 规范化 MDN JavaScript 参考文档 URL。
 * @param url 原始地址。
 * @returns 规范化后的 URL。
 */
function canonicalizeMdnJavascriptUrl(url: string): string {
  let nextUrl = url;

  for (const prefix of LEGACY_PREFIXES) {
    nextUrl = nextUrl.replace(prefix, mdnJavascriptDefinition.baseUrl);
  }

  nextUrl = nextUrl
    .replace('/Operators/Special/', '/Operators/')
    .replace('Destructing_assignment', 'Destructuring_assignment')
    .replace('/Functions_and_function_scope', '/Functions')
    .replace('Array.prototype.values()', 'values')
    .replace('%2A', '*')
    .replace('%40', '@');

  const parsed = new URL(nextUrl);
  parsed.hash = '';
  parsed.search = '';

  if (!isUrlInsideBaseUrl(mdnJavascriptDefinition.baseUrl, parsed.toString())) {
    return parsed.toString();
  }

  const relativePath = toDocPath(mdnJavascriptDefinition.baseUrl, parsed.toString());

  if (relativePath === 'index') {
    parsed.pathname = new URL(mdnJavascriptDefinition.baseUrl).pathname;
    return parsed.toString();
  }

  const replacedPath = REPLACE_PATHS[relativePath] ?? relativePath;

  parsed.pathname = new URL(replacedPath, mdnJavascriptDefinition.baseUrl).pathname;
  return parsed.toString();
}

/**
 * @description 判断 MDN JavaScript URL 是否允许进入抓取队列。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitMdnJavascriptUrl(url: string): boolean {
  const relativePath = toDocPath(mdnJavascriptDefinition.baseUrl, url);

  if (SKIP_PATHS.has(relativePath) || /\.(?:json|md|txt)$/i.test(relativePath)) {
    return false;
  }

  return !SKIP_PATTERNS.some((pattern) => pattern.test(relativePath));
}

/**
 * @description 根据 slug 推导 MDN JavaScript 条目名称。
 * @param slug 相对路径 slug。
 * @param title 页面标题。
 * @param html 页面 HTML。
 * @returns 条目名称。
 */
function getMdnJavascriptName(slug: string, title: string, html: string): string {
  if (!slug.startsWith('Global_Objects/')) {
    return title
      .replace('Classes.', '')
      .replace('Functions.', '')
      .replace('Functions and function scope.', '')
      .replace('Operators.', '')
      .replace('Statements.', '')
      .replace('Errors.', 'Errors: ')
      .replace('Strict mode.', 'Strict mode: ')
      .trim();
  }

  const [rawName, rawMethod, ...restParts] = slug.replace('Global_Objects/', '').split('/');
  let name = rawName;
  const rest = restParts.join('.');

  if (INTL_OBJECTS.includes(name)) {
    name = `Intl.${name}`;
  }

  if (html.includes(`SIMD.${name}`)) {
    name = `SIMD.${name}`;
  }

  if (!rawMethod) {
    return name;
  }

  const normalizedMethod =
    rawMethod === rawMethod.toUpperCase() || rawMethod === 'NaN'
      ? rawMethod
      : `${rawMethod[0]?.toLowerCase() ?? ''}${rawMethod.slice(1)}`;
  const tail = [normalizedMethod, rest].filter(Boolean).join('.');

  return tail ? `${name}.${tail}` : name;
}

/**
 * @description 根据 slug 推导 MDN JavaScript 条目类型。
 * @param slug 相对路径 slug。
 * @returns 条目类型。
 */
function getMdnJavascriptType(slug: string): string {
  if (slug.startsWith('Statements')) {
    return 'Statements';
  }

  if (slug.startsWith('Operators')) {
    return 'Operators';
  }

  if (slug.startsWith('Classes')) {
    return 'Classes';
  }

  if (slug.startsWith('Errors')) {
    return 'Errors';
  }

  if (
    slug.startsWith('Functions') ||
    slug.startsWith('GeneratorFunction') ||
    slug.startsWith('AsyncFunction')
  ) {
    return 'Functions';
  }

  if (slug.startsWith('Global_Objects')) {
    const [objectName, methodName] = slug.replace('Global_Objects/', '').split('/');

    if (objectName.endsWith('Error')) {
      return 'Error';
    }

    if (INTL_OBJECTS.includes(objectName)) {
      return 'Intl';
    }

    if (objectName.startsWith('SIMD')) {
      return 'SIMD';
    }

    if (methodName || GLOBAL_OBJECT_TYPES.includes(objectName)) {
      return objectName;
    }

    return 'Global Objects';
  }

  return 'Miscellaneous';
}

/**
 * @description 获取 MDN 内容仓库最近一次提交时间作为版本。
 * @param fetcher 远程获取器。
 * @returns ISO 时间字符串。
 */
async function resolveMdnJavascriptVersion(
  fetcher: Fetcher
): Promise<string | undefined> {
  const commits = await fetcher.fetchJson<
    Array<{ commit?: { author?: { date?: string } } }>
  >(
    'https://api.github.com/repos/mdn/content/commits?path=files/en-us/web/javascript/reference&per_page=1'
  );

  return commits[0]?.commit?.author?.date;
}

/**
 * @description 清洗 MDN JavaScript 页面主内容。
 * @param context 页面转换上下文。
 * @returns 命中的主内容容器。
 */
function cleanMdnJavascriptContainer(context: PageTransformContext) {
  const container = getFirstMatchedContainer(context.$, ['main', 'article']);

  ensureHeadingIds(context.$, 'main, article');
  normalizeHeadingHierarchy(context.$, 'main, article');
  normalizeAdmonitions(context.$, 'main .notecard, main .admonition, article .notecard, article .admonition');
  annotateTables(context.$, 'main table, article table');
  annotateLists(context.$, 'main ul, main ol, article ul, article ol');

  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href], article a[href]');
  return container;
}

/**
 * @description MDN JavaScript Reference 文档定义。
 */
export const mdnJavascriptDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'mdn-javascript',
  name: 'MDN JavaScript Reference',
  type: 'mdn',
  baseUrl: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/',
  startUrls: [
    'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/'
  ],
  runExpectations: {
    minPageCount: 800,
    minEntryCount: 800,
    requiredPaths: ['index', 'Global_Objects/Array', 'Global_Objects/Array/of', 'Template_literals'],
    requiredTypes: ['Array', 'Statements', 'Operators']
  },
  links: {
    home: 'https://developer.mozilla.org/',
    code: 'https://github.com/mdn/content'
  },
  canonicalizeUrl: canonicalizeMdnJavascriptUrl,
  shouldVisit: shouldVisitMdnJavascriptUrl,
  discoverLinkSelector: 'main a[href], article a[href]',
  resolveVersion: resolveMdnJavascriptVersion,
  htmlFilters: [
    createRemoveNodesFilter(
      ['main script', 'main style', 'article script', 'article style'],
      'mdnRemoveScriptsAndStyles'
    ),
    createRemoveNodesFilter(
      ['section.Quick_links', '#Quick_Links', '.prevnext'],
      'mdnRemoveQuickLinks'
    ),
    createReplaceIframesWithLinksFilter(
      'main iframe, article iframe',
      'View example',
      'interactive-examples-link',
      'mdnReplaceIframes'
    )
  ],
  transform: {
    container: (context) => getFirstMatchedContainer(context.$, ['main', 'article']),
    cleanHtml: (context) => cleanMdnJavascriptContainer(context),
    titleResolver: (context) =>
      context.container.find('h1').first().text().trim() || context.doc.name,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: (context) => getMdnJavascriptType(context.pagePath),
    rootEntryResolver: (context) => ({
      name: getMdnJavascriptName(context.pagePath, context.title, context.html),
      path: context.pagePath,
      type: getMdnJavascriptType(context.pagePath),
      description: context.description
    })
  }
});
