import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, PageTransformContext, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const DJANGO_VERSION = '6.0';
const DJANGO_BASE_URL = `https://docs.djangoproject.com/en/${DJANGO_VERSION}/`;
const DJANGO_ATTRIBUTION = [
  '&copy; Django Software Foundation and individual contributors',
  'Licensed under the BSD License.'
].join('<br>');
const DJANGO_SKIPPED_PATHS = new Set([
  'contents',
  'genindex',
  'py-modindex',
  'glossary',
  'search',
  'intro/whatsnext'
]);
const DJANGO_SKIPPED_PREFIXES = ['faq/', 'internals/', 'misc/', 'releases/', '_'];
const DJANGO_SKIPPED_ROOTS = new Set(['faq', 'internals', 'misc', 'releases']);
const DJANGO_SETTING_HEADING_SELECTOR = [
  'span[id^="std:setting-"] + h3',
  'span[id^="std:setting-"] + h4',
  'span[id^="std-setting-"] + h3',
  'span[id^="std-setting-"] + h4'
].join(', ');

/**
 * @description 清理 Django/Sphinx 标题文本。
 * @param text 原始文本。
 * @returns 清理后的文本。
 */
function sanitizeDjangoText(text: string): string {
  return text.replace(/\u00b6/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 基于 Django 文档 base URL 获取页面相对路径。
 * @param url 页面 URL。
 * @returns 相对 pathname。
 */
function getDjangoRelativePath(url: string): string {
  const pathname = new URL(url).pathname;
  const basePath = new URL(DJANGO_BASE_URL).pathname;

  return pathname.startsWith(basePath)
    ? pathname.slice(basePath.length)
    : pathname.replace(/^\/+/, '');
}

/**
 * @description 将 Django 相对路径归一为输出路径。
 * @param relativePath 相对 pathname。
 * @returns 输出路径。
 */
function normalizeDjangoPagePath(relativePath: string): string {
  return (
    relativePath
      .replace(/\/index\.html?$/iu, '')
      .replace(/\.html?$/iu, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 规范化 Django URL，合并 `.html`、`index.html` 和 hash/search。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeDjangoUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname.endsWith('/index.html')) {
    parsed.pathname = parsed.pathname.replace(/index\.html$/iu, '');
  } else if (parsed.pathname.endsWith('.html')) {
    parsed.pathname = parsed.pathname.replace(/\.html$/iu, '/');
  } else if (!/\.[a-z0-9]+$/iu.test(parsed.pathname) && !parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 将 Django URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getDjangoPagePath(_doc: DocDefinition, url: string): string {
  return normalizeDjangoPagePath(getDjangoRelativePath(url));
}

/**
 * @description 判断 Django URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitDjangoUrl(url: string): boolean {
  const relativePath = getDjangoRelativePath(url);
  const pagePath = normalizeDjangoPagePath(relativePath);

  if (
    (relativePath && !relativePath.endsWith('/') && !relativePath.endsWith('.html')) ||
    DJANGO_SKIPPED_PATHS.has(pagePath) ||
    DJANGO_SKIPPED_ROOTS.has(pagePath) ||
    pagePath.includes('flattened-index')
  ) {
    return false;
  }

  return !DJANGO_SKIPPED_PREFIXES.some((prefix) => pagePath.startsWith(prefix));
}

/**
 * @description 用子节点替换包装节点。
 * @param node 需要解包的节点。
 */
function unwrapDjangoNode(node: Cheerio<AnyNode>): void {
  node.replaceWith(node.contents());
}

/**
 * @description 从 Sphinx highlight class 推导代码语言。
 * @param className wrapper class。
 * @returns 语言标识。
 */
function resolveDjangoCodeLanguage(className = ''): string | undefined {
  const language = className.match(/highlight-([\w+]+)/u)?.[1];

  if (!language || language === 'default') {
    return undefined;
  }

  return language === 'html+django' ? 'markup' : language;
}

/**
 * @description 执行 Django 页面需要的 Sphinx 通用清理。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function cleanDjangoSphinxMarkup(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('.headerlink, .contents, .toctree-wrapper, colgroup, hr').remove();
  container.find('em.xref, tt, cite').each((_index, element) => {
    element.tagName = 'code';
  });
  container.find('.toc-backref, span.pre, pre a > code, tbody, code > code, a > em').each((_index, element) => {
    unwrapDjangoNode(context.$(element));
  });
  container.find('div[class*="highlight-"]').each((_index, element) => {
    const wrapper = context.$(element);
    const pre = wrapper.find('pre').first();
    const language = resolveDjangoCodeLanguage(wrapper.attr('class'));

    if (!pre.length) {
      return;
    }

    pre.text(pre.text().trim());

    if (language) {
      pre.attr('data-language', language);
    }

    wrapper.replaceWith(pre);
  });
}

/**
 * @description 清理 Django console-block 包装。
 * @param context 页面上下文。
 */
function cleanDjangoConsoleBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.console-block').each((_index, element) => {
    const block = context.$(element);
    block.find('input, label').remove();
    block.find('section').each((_sectionIndex, section) => {
      unwrapDjangoNode(context.$(section));
    });
    unwrapDjangoNode(block);
  });
}

/**
 * @description 清洗 Django 文档主体。
 * @param context 规则化页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanDjangoContainer(context: RuleBasedDocPageContext) {
  const container = context.container;

  cleanDjangoSphinxMarkup(context, container);
  cleanDjangoConsoleBlocks(context);
  rewriteInternalLinks(context.$, context.doc, context.url, '#bd a[href], main a[href]', {
    pathResolver: getDjangoPagePath
  });

  return container;
}

/**
 * @description 解析 Django 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveDjangoTitle(context: RuleBasedDocPageContext): string {
  return sanitizeDjangoText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 根据 Django 子路径推导条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveDjangoType(context: RuleBasedDocEntryContext): string | undefined {
  if (context.pagePath.startsWith('topics/')) {
    return 'Guides';
  }

  if (context.pagePath.startsWith('intro/')) {
    return 'Guides: Intro';
  }

  if (context.pagePath.startsWith('howto/')) {
    return 'Guides: How-tos';
  }

  if (context.pagePath.startsWith('ref/')) {
    return 'API';
  }

  return undefined;
}

/**
 * @description 基于 Django API dt id 推导额外条目类型。
 * @param id Django API id。
 * @returns 条目类型。
 */
function resolveDjangoApiEntryType(id: string): string {
  const parts = id.replace(/^django\./u, '').split('.');
  let type = `django.${parts[0] ?? ''}`;

  if (['contrib', 'db'].includes(parts[0] ?? '') && parts[1]) {
    type = `${type}.${parts[1]}`;
  }

  return type;
}

/**
 * @description 收集 Django API 与 settings 额外索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectDjangoEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.container.find('dl.function, dl.class, dl.method, dl.attribute, dl.data').each((_index, element) => {
    const node = context.$(element);
    const id = node.find('dt[id]').first().attr('id');

    if (!id?.startsWith('django.')) {
      return;
    }

    const isCallable = node.hasClass('method') || node.hasClass('function');
    const name = id.replace(/^django\./u, '').replace(/^contrib\./u, '') + (isCallable ? '()' : '');

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type: resolveDjangoApiEntryType(id),
      description: context.description
    });
  });
  context.container.find(DJANGO_SETTING_HEADING_SELECTOR).each((_index, element) => {
    const heading = context.$(element);
    const id = heading.prev('span[id]').attr('id');
    const name = sanitizeDjangoText(heading.text());

    if (!id || !name) {
      return;
    }

    entries.push({
      name: `settings.${name}`,
      path: `${context.pagePath}#${id}`,
      type: 'settings',
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 Django 当前文档版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本。
 */
async function resolveDjangoVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://docs.djangoproject.com/');

  return html.match(/id=["']doc-versions["'][\s\S]*?<strong>([^<]+)<\/strong>/iu)?.[1]?.trim();
}

/**
 * @description Django 当前版本文档定义，用于压测 Sphinx + 复杂 API entries。
 */
export const djangoDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'django',
  name: 'Django',
  slug: 'django',
  type: 'sphinx',
  baseUrl: DJANGO_BASE_URL,
  startUrls: [DJANGO_BASE_URL],
  currentVersion: DJANGO_VERSION,
  release: DJANGO_VERSION,
  attribution: DJANGO_ATTRIBUTION,
  runExpectations: {
    minPageCount: 120,
    minEntryCount: 180,
    requiredPaths: ['index', 'intro/tutorial01', 'topics/db/queries', 'ref/settings'],
    requiredTypes: ['Guides: Intro', 'Guides', 'API', 'settings', 'django.db.models'],
    requiredAttributionIncludes: ['Django Software Foundation', 'BSD License']
  },
  links: {
    home: 'https://www.djangoproject.com/',
    code: 'https://github.com/django/django'
  },
  canonicalizeUrl: canonicalizeDjangoUrl,
  shouldVisit: shouldVisitDjangoUrl,
  discoverLinkSelector: '#bd a[href], main a[href]',
  resolveVersion: resolveDjangoVersion,
  transform: {
    container: ({ $ }) => {
      const container = $('#bd').first();
      return container.length ? container : $('main').first();
    },
    pathResolver: getDjangoPagePath,
    cleanHtml: cleanDjangoContainer,
    titleResolver: resolveDjangoTitle,
    entryType: resolveDjangoType,
    collectEntries: collectDjangoEntries
  }
});
