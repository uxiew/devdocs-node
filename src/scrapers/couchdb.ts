import { load } from 'cheerio';
import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const COUCHDB_RELEASE = '3.5.1';
const COUCHDB_BASE_URL = `https://docs.couchdb.org/en/${COUCHDB_RELEASE}/`;
const COUCHDB_HOME_URL = 'https://couchdb.apache.org/';
const COUCHDB_ATTRIBUTION =
  'Copyright &copy; 2025 The Apache Software Foundation &mdash; Licensed under the Apache License 2.0';
const COUCHDB_ALLOWED_PREFIXES = [
  'api/',
  'cluster/',
  'ddocs/',
  'replication/',
  'maintenance/',
  'partitioned-dbs/'
];
const COUCHDB_TYPE_MAP: Record<string, string> = {
  api: 'API',
  cluster: 'Cluster Management',
  json: 'JSON Structures',
  maintenance: 'Maintenance',
  partitioned: 'Partitioned Databases',
  replication: 'Replication'
};
const COUCHDB_BREAKUP_PAGES = new Set([
  'JSON Structure Reference',
  'Design Documents',
  'Partitioned Databases'
]);

/**
 * @description 清理 CouchDB 文档文本，贴近原版去除非 ASCII 与多余空白的行为。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeCouchDbText(text: string): string {
  return [...text].filter((character) => character.charCodeAt(0) <= 0x7f).join('').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 还原原版 CouchDB entry name 的章节编号裁剪规则。
 * @param text 原始标题文本。
 * @returns 搜索条目名。
 */
function cleanCouchDbEntryName(text: string): string {
  const cleanText = sanitizeCouchDbText(text);
  const parts = cleanText.split('.');

  return (parts.at(-1) ?? cleanText).trim();
}

/**
 * @description 判断 CouchDB URL pathname 是否是当前版本根路径。
 * @param pathname URL pathname。
 * @returns 是否是根路径。
 */
function isCouchDbRootPath(pathname: string): boolean {
  const basePath = new URL(COUCHDB_BASE_URL).pathname.replace(/\/$/u, '');
  return pathname === basePath || pathname === `${basePath}/`;
}

/**
 * @description 规范化 CouchDB 文档 URL，合并目录 URL 与稳定版本别名。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeCouchDbUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/^\/en\/stable\//u, `/en/${COUCHDB_RELEASE}/`);

  if (isCouchDbRootPath(parsed.pathname)) {
    parsed.pathname = `${new URL(COUCHDB_BASE_URL).pathname}index.html`;
  } else if (parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}index.html`;
  } else if (!parsed.pathname.split('/').pop()?.includes('.')) {
    parsed.pathname = `${parsed.pathname}/index.html`;
  }

  return parsed.toString();
}

/**
 * @description 将 CouchDB URL 转为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getCouchDbPagePath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(canonicalizeCouchDbUrl(url));
  const basePath = new URL(COUCHDB_BASE_URL).pathname;
  const relativePath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/u, '');

  return relativePath.replace(/\.html$/u, '').replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 判断 CouchDB URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitCouchDbUrl(url: string): boolean {
  const parsed = new URL(canonicalizeCouchDbUrl(url));
  const base = new URL(COUCHDB_BASE_URL);
  const pagePath = getCouchDbPagePath({ baseUrl: COUCHDB_BASE_URL } as DocDefinition, parsed.toString());

  return (
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(base.pathname) &&
    (
      pagePath === 'index' ||
      pagePath === 'json-structure' ||
      COUCHDB_ALLOWED_PREFIXES.some((prefix) => pagePath.startsWith(prefix))
    )
  );
}

/**
 * @description 解析 CouchDB 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveCouchDbTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'index') {
    return 'CouchDB';
  }

  return cleanCouchDbEntryName(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 按输出路径解析 CouchDB 条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveCouchDbType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('ddocs/views')) {
    return 'Views';
  }

  if (context.pagePath.startsWith('ddocs')) {
    return 'Design Documents';
  }

  const typeKey = context.pagePath.match(/^(.+?)[-/]/u)?.[1];

  return typeKey ? COUCHDB_TYPE_MAP[typeKey] ?? context.title : context.title;
}

/**
 * @description 收集原版 CouchDB 需要拆分的二级 section entries。
 * @param context 条目上下文。
 * @returns 额外搜索条目。
 */
function collectCouchDbSectionEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!COUCHDB_BREAKUP_PAGES.has(context.title)) {
    return [];
  }

  const type = resolveCouchDbType(context);
  const entries: SearchEntry[] = [];

  context.container.find('section > section').each((_index, element) => {
    const section = context.$(element);
    const id = section.attr('id');
    const heading = section.children('h2').first();
    const name = cleanCouchDbEntryName(heading.text());

    if (!id || !name) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 归一 CouchDB Sphinx/RST 代码块，保留原版 bash/javascript 二分规则。
 * @param context 页面上下文。
 */
function normalizeCouchDbCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    const wrapper = pre.parents('div[class*="highlight-"]').first();
    const className = wrapper.attr('class') ?? '';

    pre.text(pre.text().trim());
    pre.attr('data-language', className.includes('highlight-bash') ? 'bash' : 'javascript');

    if (wrapper.length) {
      wrapper.replaceWith(pre);
    }
  });
}

/**
 * @description 清理 CouchDB Sphinx 页面主体。
 * @param context 页面上下文。
 */
function cleanCouchDbContainer(context: RuleBasedDocPageContext): void {
  context.container.find('.section-number, .headerlink').remove();
  context.container.find('.sig-name').each((_index, element) => {
    element.tagName = 'code';
  });
  normalizeCouchDbCodeBlocks(context);
  rewriteInternalLinks(context.$, context.doc, context.url, 'div[itemprop="articleBody"] a[href]', {
    pathResolver: getCouchDbPagePath
  });
}

/**
 * @description 获取 CouchDB 官网发布版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveCouchDbVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText(COUCHDB_HOME_URL);
  const $ = load(html);
  const releaseText = $('.download-pane > h2').first().text().trim();

  return releaseText.split(/\s+/u).at(-1);
}

/**
 * @description CouchDB 文档定义，迁移原版 `couchdb.rb`。
 */
export const couchDbDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'couchdb',
  name: 'CouchDB',
  slug: 'couchdb',
  type: 'couchdb',
  baseUrl: COUCHDB_BASE_URL,
  startUrls: [`${COUCHDB_BASE_URL}index.html`],
  currentVersion: '3.5',
  release: COUCHDB_RELEASE,
  attribution: COUCHDB_ATTRIBUTION,
  runExpectations: {
    minPageCount: 40,
    minEntryCount: 80,
    requiredPaths: [
      'index',
      'api/index',
      'api/server/common',
      'ddocs/ddocs',
      'ddocs/views/intro',
      'json-structure',
      'partitioned-dbs/index'
    ],
    requiredTypes: [
      'API',
      'Cluster Management',
      'Design Documents',
      'JSON Structures',
      'Maintenance',
      'Partitioned Databases',
      'Replication',
      'Views'
    ],
    requiredAttributionIncludes: ['Apache Software Foundation', 'Apache License 2.0']
  },
  links: {
    home: COUCHDB_HOME_URL,
    code: 'https://github.com/apache/couchdb'
  },
  canonicalizeUrl: canonicalizeCouchDbUrl,
  shouldVisit: shouldVisitCouchDbUrl,
  discoverLinkSelector: 'nav a[href], div[itemprop="articleBody"] a[href]',
  resolveVersion: resolveCouchDbVersion,
  transform: {
    container: 'div[itemprop="articleBody"]',
    pathResolver: getCouchDbPagePath,
    cleanHtml: cleanCouchDbContainer,
    titleResolver: resolveCouchDbTitle,
    descriptionResolver: (context) => context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: resolveCouchDbType,
    collectEntries: collectCouchDbSectionEntries
  }
});
