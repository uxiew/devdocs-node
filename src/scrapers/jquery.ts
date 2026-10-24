import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import { getRunMap } from '../runtime/run-state.js';
import { rewriteInternalLinks } from '../html-core/links.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

type JQueryDocKind = 'core' | 'ui' | 'mobile';

interface JQueryDocConfig {
  id: string;
  name: string;
  slug?: string;
  baseUrl: string;
  startPaths: string[];
  rootPath: string;
  rootTitle: string;
  currentVersion: string;
  typeOrder: string[];
  kind: JQueryDocKind;
  skipPaths?: string[];
  skipPatterns?: RegExp[];
  replacePaths?: Record<string, string>;
  minPageCount?: number;
  requiredPaths?: string[];
  requiredTypes?: string[];
  links?: DocDefinition['links'];
  resolveVersion?: (fetcher: Fetcher) => Promise<string | undefined>;
}

const JQUERY_ATTRIBUTION = [
  '&copy; The jQuery Foundation and other contributors',
  'Licensed under the MIT License.'
].join('<br>');
const JQUERY_SKIP_PATTERNS = [/deprecated/iu, /category\/version/iu];
const JQUERY_PAGE_TYPES = Symbol('jqueryPageTypes');

/**
 * @description 清理 jQuery 系列文档标题与分类文本。
 * @param text 原始文本。
 * @returns 压缩空白后的文本。
 */
function sanitizeJQueryText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 对齐原版 jQuery entries 对标题中空格后的大写字母降级规则。
 * @param name 原始条目名称。
 * @returns 归一化名称。
 */
function lowercaseSpacedCapitals(name: string): string {
  return name.replace(/ [A-Z]/gu, (value) => value.toLowerCase());
}

/**
 * @description 生成按文档和 URL 缓存页面类型的键。
 * @param docId 文档 ID。
 * @param url 页面 URL。
 * @returns 缓存键。
 */
function getTypeCacheKey(docId: string, url: string): string {
  return `${docId}:${url}`;
}

/**
 * @description 解析 jQuery URL 相对于文档根的路径。
 * @param config 文档配置。
 * @param url 页面 URL。
 * @returns 去除首尾斜杠后的相对路径。
 */
function getJQueryRelativePath(config: JQueryDocConfig, url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(config.baseUrl).pathname;
  const rawPath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/, '');

  return rawPath.replace(/^\/+|\/+$/gu, '');
}

/**
 * @description 将页面 URL 映射为产物路径。
 * @param config 文档配置。
 * @param url 页面 URL。
 * @returns 产物路径。
 */
function getJQueryPagePath(config: JQueryDocConfig, url: string): string {
  return getJQueryRelativePath(config, url) || 'index';
}

/**
 * @description 规范化 jQuery 系列 URL，迁移原版 http→https、replace_paths 和 trailing_slash=false 行为。
 * @param config 文档配置。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeJQueryUrl(config: JQueryDocConfig, url: string): string {
  const parsed = new URL(url);
  const base = new URL(config.baseUrl);

  if (parsed.hostname === base.hostname) {
    parsed.protocol = 'https:';
  }

  parsed.hash = '';
  parsed.search = '';

  let relativePath = getJQueryRelativePath(config, parsed.toString());

  for (const [from, to] of Object.entries(config.replacePaths ?? {})) {
    const normalizedFrom = from.replace(/^\/+|\/+$/gu, '');
    const normalizedTo = to.replace(/^\/+|\/+$/gu, '');

    if (relativePath === normalizedFrom) {
      relativePath = normalizedTo;
      break;
    }
  }

  parsed.pathname = relativePath ? `/${relativePath}` : '/';
  return parsed.toString();
}

/**
 * @description 判断 jQuery 系列 URL 是否在迁移范围内。
 * @param config 文档配置。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitJQueryUrl(config: JQueryDocConfig, url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(config.baseUrl);
  const relativePath = getJQueryRelativePath(config, url);
  const skipPatterns = [...JQUERY_SKIP_PATTERNS, ...(config.skipPatterns ?? [])];

  return (
    parsed.origin === base.origin &&
    !config.skipPaths?.includes(relativePath) &&
    !skipPatterns.some((pattern) => pattern.test(relativePath))
  );
}

/**
 * @description 从页面分类中推导 DevDocs entry type。
 * @param context 页面上下文。
 * @param config 文档配置。
 * @returns entry type。
 */
function inferJQueryType(context: RuleBasedDocPageContext, config: JQueryDocConfig): string {
  if (config.kind === 'core' && context.pagePath.startsWith('category')) {
    return 'Categories';
  }

  const order = config.typeOrder;
  const matchedIndexes = context.container
    .find('span.category')
    .map((_index, element) => order.indexOf(sanitizeJQueryText(context.$(element).find('a').first().text())))
    .get()
    .filter((index) => index >= 0)
    .sort((left, right) => left - right);

  return matchedIndexes.length > 0 ? order[matchedIndexes[0]!]! : 'Miscellaneous';
}

/**
 * @description 读取 clean 阶段缓存的 jQuery 页面类型。
 * @param context 条目上下文。
 * @returns entry type。
 */
function readCachedJQueryType(context: RuleBasedDocEntryContext): string {
  return getRunMap<string, string>(context, JQUERY_PAGE_TYPES).get(getTypeCacheKey(context.doc.id, context.url)) ?? 'Miscellaneous';
}

/**
 * @description 规整 jQuery SyntaxHighlighter 代码块。
 * @param context 页面上下文。
 */
function normalizeJQueryCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('div.syntaxhighlighter').each((_index, element) => {
    const node = context.$(element);
    const lines = node.find('td.code div.line').map((_lineIndex, line) => context.$(line).text()).get();

    element.tagName = 'pre';
    node.text(lines.join('\n').trim());
    node.attr('data-language', (node.attr('class') ?? '').includes('javascript') ? 'javascript' : 'markup');
    node.removeAttr('class');
  });
}

/**
 * @description 清洗 jQuery 系列页面主体。
 * @param context 页面上下文。
 * @param config 文档配置。
 * @returns 清洗后的主体。
 */
function cleanJQueryContainer(context: RuleBasedDocPageContext, config: JQueryDocConfig) {
  getRunMap<string, string>(context, JQUERY_PAGE_TYPES).set(getTypeCacheKey(context.doc.id, context.url), inferJQueryType(context, config));

  const article = context.container.find('> article').first();

  if (article.length && context.container.find('> article').length === 1) {
    context.container.empty().append(article.contents());
  }

  if (context.pagePath === config.rootPath) {
    context.container.find('.page-title').remove();
    context.container.find('h1.entry-title').each((_index, element) => {
      element.tagName = 'h2';
    });
  }

  context.container.find('hr, .icon-link, .entry-meta').remove();
  context.container.find('.page-header, h1 span').each((_index, element) => {
    const node = context.$(element);
    node.before(node.contents()).remove();
  });
  context.container
    .find('.entry-header > .entry-title, header > .underline, header > h2:only-child')
    .each((_index, element) => {
      const node = context.$(element);
      node.parent().replaceWith(node);
    });
  normalizeJQueryCodeBlocks(context);
  context.container.find('dd > dl').each((_index, element) => {
    const node = context.$(element);
    node.parent().replaceWith(node);
  });
  context.container.find('[class], [style]').removeAttr('class').removeAttr('style');
  rewriteInternalLinks(context.$, context.doc, context.url, '#content a[href]', {
    pathResolver: (_doc, url) => getJQueryPagePath(config, url)
  });

  return context.container;
}

/**
 * @description 解析 jQuery 系列页面标题与索引名称。
 * @param context 页面上下文。
 * @param config 文档配置。
 * @returns 页面标题。
 */
function resolveJQueryTitle(context: RuleBasedDocPageContext, config: JQueryDocConfig): string {
  if (context.pagePath === config.rootPath) {
    return config.rootTitle;
  }

  let name = sanitizeJQueryText(context.container.find('h1').first().text()).replace(/[“”]/gu, '"');

  if (config.kind === 'ui') {
    if (!name.startsWith('Category')) {
      name = name.replace(/ Widget$/u, '');
    }
    return lowercaseSpacedCapitals(name);
  }

  if (config.kind === 'mobile') {
    if (!name.startsWith('Category')) {
      name = name.replace(/ Widget$/u, '');
    }
    if (name.startsWith('jqm')) {
      name = `.${name}`;
    }
    if (
      getRunMap<string, string>(context, JQUERY_PAGE_TYPES).get(getTypeCacheKey(context.doc.id, context.url)) === 'Events' &&
      !name.endsWith(' event')
    ) {
      name = `${name} event`;
    }
    return name;
  }

  return name.startsWith('Category') ? name : lowercaseSpacedCapitals(name);
}

/**
 * @description 从 npm latest 解析 jQuery 系列版本。
 * @param fetcher 远程获取器。
 * @param packageName npm 包名。
 * @returns 最新版本号。
 */
async function resolveNpmPackageVersion(fetcher: Fetcher, packageName: string): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(`https://registry.npmjs.org/${packageName}/latest`);
  return response.version;
}

/**
 * @description 从 jQuery Mobile 官网解析最新文档版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveJQueryMobileVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://jquerymobile.com/');
  return html.match(/Version\s*([0-9]+(?:\.[0-9]+)+)/u)?.[1];
}

/**
 * @description 创建 jQuery family 文档定义。
 * @param config 文档配置。
 * @returns 文档定义。
 */
function createJQueryDefinition(config: JQueryDocConfig): DocDefinition {
  return createRuleBasedDocDefinition({
    id: config.id,
    name: config.name,
    slug: config.slug,
    type: 'jquery',
    baseUrl: config.baseUrl,
    startUrls: config.startPaths.map((path) => new URL(path, config.baseUrl).toString()),
    currentVersion: config.currentVersion,
    release: config.currentVersion,
    attribution: JQUERY_ATTRIBUTION,
    links: config.links,
    runExpectations: {
      minPageCount: config.minPageCount ?? 20,
      minEntryCount: config.minPageCount ?? 20,
      requiredPaths: config.requiredPaths ?? [config.rootPath],
      requiredTypes:
        config.requiredTypes ??
        (config.kind === 'core' ? ['Categories'] : [config.typeOrder[0] ?? 'Miscellaneous']),
      requiredAttributionIncludes: ['MIT License']
    },
    canonicalizeUrl: (url) => canonicalizeJQueryUrl(config, url),
    shouldVisit: (url) => shouldVisitJQueryUrl(config, url),
    discoverLinkSelector: '#sidebar a[href], #content a[href]',
    resolveVersion: config.resolveVersion,
    transform: {
      container: '#content',
      pathResolver: (_doc, url) => getJQueryPagePath(config, url),
      cleanHtml: (context) => cleanJQueryContainer(context, config),
      titleResolver: (context) => resolveJQueryTitle(context, config),
      entryType: readCachedJQueryType
    }
  });
}

export const jqueryDefinition: DocDefinition = createJQueryDefinition({
  id: 'jquery',
  name: 'jQuery',
  baseUrl: 'https://api.jquery.com/',
  startPaths: ['/', '/index/index'],
  rootPath: 'index',
  rootTitle: 'jQuery',
  currentVersion: '4.0.0',
  kind: 'core',
  typeOrder: [
    'Ajax',
    'Selectors',
    'Callbacks Object',
    'Deferred Object',
    'Data',
    'Utilities',
    'Events',
    'Effects',
    'Offset',
    'Dimensions',
    'Traversing',
    'Manipulation'
  ],
  skipPatterns: [/h\/deferred\.reject/iu, /Selectors\/odd/u, /index/iu],
  minPageCount: 380,
  requiredPaths: ['index', 'index/index', 'addClass', 'jQuery.ajax', 'category/ajax'],
  requiredTypes: ['Categories', 'Ajax', 'Selectors', 'Events', 'Manipulation'],
  links: {
    home: 'https://jquery.com/',
    code: 'https://github.com/jquery/jquery'
  },
  resolveVersion: (fetcher) => resolveNpmPackageVersion(fetcher, 'jquery')
});

export const jqueryUiDefinition: DocDefinition = createJQueryDefinition({
  id: 'jqueryui',
  name: 'jQuery UI',
  slug: 'jqueryui',
  baseUrl: 'https://api.jqueryui.com/',
  startPaths: ['/category/all'],
  rootPath: 'category/all',
  rootTitle: 'jQuery UI',
  currentVersion: '1.14.1',
  kind: 'ui',
  typeOrder: ['Widgets', 'Selectors', 'Effects', 'Interactions', 'Methods'],
  skipPaths: ['theming'],
  skipPatterns: [/^1\./u],
  minPageCount: 75,
  requiredPaths: ['category/all', 'accordion', 'datepicker'],
  requiredTypes: ['Widgets', 'Effects', 'Interactions', 'Methods'],
  resolveVersion: (fetcher) => resolveNpmPackageVersion(fetcher, 'jquery-ui')
});

export const jqueryMobileDefinition: DocDefinition = createJQueryDefinition({
  id: 'jquerymobile',
  name: 'jQuery Mobile',
  slug: 'jquerymobile',
  baseUrl: 'https://api.jquerymobile.com/',
  startPaths: ['/category/all'],
  rootPath: 'category/all',
  rootTitle: 'jQuery Mobile',
  currentVersion: '1.4.5',
  kind: 'mobile',
  typeOrder: ['Widgets', 'Events', 'Properties', 'Methods'],
  skipPaths: ['tabs', 'theme', 'buttonMarkup', 'accordion', 'jQuery.mobile.changePage', 'content-grids.html'],
  skipPatterns: [/^icons/u, /cdn-cgi/iu],
  replacePaths: {
    select: 'selectmenu',
    'theming/css-framework': 'classes'
  },
  minPageCount: 80,
  requiredPaths: ['category/all', 'button', 'pagecontainer', 'classes'],
  requiredTypes: ['Widgets', 'Events', 'Methods'],
  resolveVersion: resolveJQueryMobileVersion
});
