import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext
} from './rule-based-doc.js';
import { createRemoveNodesFilter } from '../runtime/html-filters.js';
import {
  cleanVitePressContainer,
  sanitizeVitePressHeading
} from './shared/vitepress.js';

const PACKAGE_PATH_PREFIXES = new Set([
  'core',
  'shared',
  'integrations',
  'math',
  'router',
  'rxjs',
  'firebase',
  'electron'
]);

const GUIDE_PATH_PREFIXES = new Set(['guide']);
const STANDALONE_PATHS = new Set(['export-size', 'functions', 'guidelines']);
const SKIP_PATHS = new Set(['add-ons', 'contributing', 'ecosystem']);
const PACKAGE_README_TYPES = new Map([
  ['electron', '@Electron'],
  ['firebase', '@Firebase'],
  ['integrations', '@Integrations'],
  ['math', '@Math'],
  ['router', '@Router'],
  ['rxjs', '@RxJS']
]);
const SKIP_HEADING_ENTRIES = new Set(['Demo', 'Source', 'Contributors', 'Changelog']);

/**
 * @description 判断路径是否指向 VueUse 函数包文档。
 * @param pathname URL pathname。
 * @returns 是否为包文档路径。
 */
function isVueUsePackagePath(pathname: string): boolean {
  const firstSegment = pathname.replace(/^\/+/, '').split('/')[0];
  return PACKAGE_PATH_PREFIXES.has(firstSegment);
}

/**
 * @description 获取 VueUse 页面输出路径。
 * - `/guide/` 作为文档首页输出为 `index`
 * - 函数页路径统一小写，跟随站点当前 canonical URL
 * @param _doc 文档定义。
 * @param url 页面地址。
 * @returns 规范化页面路径。
 */
function getVueUsePath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(url);
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  const packageReadmeMatch = pathname.match(/^\/([^/]+)\/readme$/i);

  if (packageReadmeMatch && PACKAGE_README_TYPES.has(packageReadmeMatch[1].toLowerCase())) {
    return packageReadmeMatch[1].toLowerCase();
  }

  return pathname
    .replace(/^\/+/, '')
    .replace(/\/index\.html?$/i, '')
    .replace(/\.html?$/i, '')
    .replace(/\/+$/, '')
    .toLowerCase() || 'index';
}

/**
 * @description 规范化 VueUse 文档 URL。
 * @param url 原始地址。
 * @returns 规范化地址。
 */
function canonicalizeVueUseUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.toLowerCase().replace(/\/index\.html?$/i, '/');

  if (/^\/(?:on|use)[a-z0-9-]*\/?$/i.test(parsed.pathname)) {
    parsed.pathname = `/core${parsed.pathname.replace(/\/+$/, '')}/`;
    return parsed.toString();
  }

  if (parsed.pathname === '/guide' || parsed.pathname === '/guide/') {
    parsed.pathname = '/guide/';
    return parsed.toString();
  }

  if (parsed.pathname === '/functions.html') {
    parsed.pathname = '/functions';
    return parsed.toString();
  }

  if (isVueUsePackagePath(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    parsed.pathname = `${parsed.pathname}/`;
    return parsed.toString();
  }

  if (parsed.pathname !== '/' && !/\.[a-z0-9]+$/i.test(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 VueUse URL 是否应进入抓取队列。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitVueUseUrl(url: string): boolean {
  const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, '');

  if (!pathname || pathname.endsWith('index') || SKIP_PATHS.has(pathname)) {
    return false;
  }

  const firstSegment = pathname.split('/')[0];

  if (SKIP_PATHS.has(firstSegment)) {
    return false;
  }

  return (
    PACKAGE_PATH_PREFIXES.has(firstSegment) ||
    GUIDE_PATH_PREFIXES.has(firstSegment) ||
    STANDALONE_PATHS.has(pathname)
  );
}

/**
 * @description 清理 VueUse 页面内容。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 命中的主内容容器。
 */
function cleanVueUseContainer(context: PageTransformContext, pagePath: string) {
  const container = cleanVitePressContainer(context, {
    pagePath,
    defaultLanguage: 'typescript'
  });

  context.$('#demo, #contributors ~ div, #contributors, #changelog ~ div, #changelog').remove();
  context.$('span.lang, pre.vp-code-dark').remove();

  container.find('.grid').each((_index, element) => {
    const table = context.$(element);
    let row: Cheerio<AnyNode> | undefined;

    table.prop('tagName', 'table');
    table.children('div').each((_childIndex, child) => {
      const cell = context.$(child);

      if (cell.attr('opacity') !== undefined || !row) {
        row = context.$('<tr></tr>');
        table.append(row);
        cell.prop('tagName', 'th');
        cell.removeAttr('opacity');
      } else {
        cell.prop('tagName', 'td');
      }

      row.append(cell.remove());
    });
  });

  return container;
}

/**
 * @description 推导 VueUse 页面分类。
 * @param context 页面规则上下文。
 * @returns 页面分类。
 */
function getVueUseType(context: RuleBasedDocEntryContext): string {
  if (
    context.pagePath === 'functions' ||
    context.pagePath === 'export-size' ||
    context.pagePath === 'guidelines' ||
    context.pagePath === 'guide' ||
    context.pagePath.startsWith('guide/')
  ) {
    return 'Guide';
  }

  const readmeType = PACKAGE_README_TYPES.get(context.pagePath);

  if (readmeType) {
    return readmeType;
  }

  const categoryHref = context.container
    .find('a[href*="category="]')
    .toArray()
    .map((element) => context.$(element).attr('href'))
    .find((href): href is string => href !== undefined);
  const category = categoryHref?.match(/category=([^&#]+)/)?.[1];

  if (category) {
    return decodeURIComponent(category);
  }

  return context.pagePath.split('/')[0] || 'Guide';
}

/**
 * @description 收集 VueUse 页面附加索引项。
 * @param context 页面规则上下文。
 * @returns 附加索引项。
 */
function collectVueUseEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.container.find('h2[id], h3[id]').each((_index: number, element: AnyNode) => {
    const node = context.$(element);
    const id = node.attr('id');
    const text = sanitizeVitePressHeading(node.text());

    if (!id || !text || SKIP_HEADING_ENTRIES.has(text)) {
      return;
    }

    entries.push({
      name: `${context.title}: ${text}`,
      path: `${context.pagePath}#${id}`,
      type: getVueUseType(context)
    });
  });

  return entries;
}

/**
 * @description 获取 VueUse 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveVueUseVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/@vueuse/core/latest'
  );

  return response.version;
}

/**
 * @description VueUse 文档定义。
 */
export const vueUseDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'vueuse',
  name: 'VueUse',
  slug: 'vueuse',
  type: 'simple',
  baseUrl: 'https://vueuse.org/',
  startUrls: ['https://vueuse.org/functions.html'],
  currentVersion: '14.2.1',
  attribution: '&copy; 2019-present Anthony Fu<br>Licensed under the MIT License.',
  runExpectations: {
    minPageCount: 250,
    minEntryCount: 1000,
    requiredPaths: [
      'functions',
      'guide',
      'core/usemouse',
      'shared/createglobalstate',
      'math',
      'router/useroutehash',
      'rxjs/useobservable'
    ],
    requiredTypes: ['Guide', 'State', 'Sensors', '@Math', '@Router', '@RxJS'],
    requiredAttributionIncludes: ['Anthony Fu', 'MIT License']
  },
  links: {
    home: 'https://vueuse.org/',
    code: 'https://github.com/vueuse/vueuse'
  },
  canonicalizeUrl: canonicalizeVueUseUrl,
  shouldVisit: shouldVisitVueUseUrl,
  discoverLinkSelector: '.VPDoc .content-container a[href]',
  resolveVersion: resolveVueUseVersion,
  htmlFilters: [
    createRemoveNodesFilter(
      [
        '.demo',
        '.footer',
        '.header-anchor',
        '.page-edit',
        '.page-nav',
        '.vp-code-group > .tabs',
        'pre.vp-code-dark',
        '.lang',
        '.line-numbers-wrapper',
        'audio',
        'main [hidden][aria-hidden="true"]'
      ],
      'vueUseRemoveNoise'
    )
  ],
  transform: {
    container: ({ $ }) => {
      const content = $('.VPDoc .content-container').first();
      return content.length ? content : $('main').first();
    },
    pathResolver: getVueUsePath,
    cleanHtml: (context) => {
      const container = cleanVueUseContainer(context, context.pagePath);
      rewriteInternalLinks(context.$, context.doc, context.url, '.VPDoc .content-container a[href], main a[href]');
      return container;
    },
    titleResolver: (context) =>
      sanitizeVitePressHeading(
        context.container.find('h1').first().text().trim() || context.doc.name
      ),
    descriptionResolver: (context) =>
      context.container.find('h1').first().next('p').text().trim() || undefined,
    entryType: (context) => getVueUseType(context),
    collectEntries: (context) => collectVueUseEntries(context)
  }
});
