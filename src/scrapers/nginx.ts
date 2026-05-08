import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const NGINX_RELEASE = '1.30.0';
const NGINX_BASE_URL = 'https://nginx.org/en/docs/';
const NGINX_ATTRIBUTION = [
  '&copy; 2002-2021 Igor Sysoev',
  '&copy; 2011-2026 Nginx, Inc.',
  'Licensed under the BSD License.'
].join('<br>');
const NGINX_SKIP_PATHS = new Set(['contributing_changes.html', 'dirindex.html', 'varindex.html']);

/**
 * @description 清理 nginx 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeNginxText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 nginx 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeNginxUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  return parsed.toString();
}

/**
 * @description nginx URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getNginxPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(new URL(NGINX_BASE_URL).pathname, '')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 判断 nginx URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitNginxUrl(url: string): boolean {
  const pathname = new URL(url).pathname;
  const relativePath = pathname.replace(new URL(NGINX_BASE_URL).pathname, '');

  return !NGINX_SKIP_PATHS.has(relativePath) && !pathname.includes('/faq/');
}

/**
 * @description 解除包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapNginxNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 清洗 nginx 文档页面。
 * @param context 页面上下文。
 */
function cleanNginxContainer(context: RuleBasedDocPageContext): void {
  const firstH2 = context.container.find('h2').first();

  if (firstH2.length && !context.container.find('h1').length) {
    firstH2.replaceWith(`<h1>${firstH2.html() ?? firstH2.text()}</h1>`);
  }

  unwrapNginxNodes(context, 'center');
  context.container.find('blockquote > pre, blockquote > table:only-child').each((_index, element) => {
    const node = context.$(element);
    node.parent().before(node).remove();
  });
  context.container.find('a[name]').each((_index, element) => {
    const node = context.$(element);
    const next = node.next();
    const name = node.attr('name');

    if (name && next.length) {
      next.attr('id', name);
    }

    node.remove();
  });

  const directiveLinks = context.container.find('h1 + table > tr:only-child > td:only-child > a, h1 + table a');
  if (directiveLinks.length) {
    const items = directiveLinks.map((_index, element) => `<li>${context.$(element).toString()}</li>`).toArray().join('');
    context.container.find('h1 + table').first().replaceWith(`<ul>${items}</ul>`);
  }

  context.container.find('td > pre').each((_index, element) => {
    element.tagName = 'code';
  });
  context.container.find('pre').attr('data-language', 'nginx');
  context.container.find('code code').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
  rewriteInternalLinks(context.$, context.doc, context.url, '#content a[href]', {
    pathResolver: (_doc, url) => getNginxPagePath(url)
  });
}

/**
 * @description 推导 nginx 页面/entry 名称。
 * @param context 页面上下文。
 * @returns 条目名。
 */
function resolveNginxName(context: RuleBasedDocPageContext): string {
  return sanitizeNginxText(context.container.find('h1').first().text()).replace(/^Module ngx/u, 'ngx') || context.doc.name;
}

/**
 * @description 推导 nginx entry 类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveNginxType(context: RuleBasedDocEntryContext): string {
  const name = resolveNginxName(context);

  if (name.startsWith('ngx_')) {
    return name;
  }

  if (context.pagePath === 'ngx_core_module') {
    return 'Core';
  }

  return 'Guides';
}

/**
 * @description 收集 nginx 指令 entries。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectNginxEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const moduleName = resolveNginxName(context);

  context.container.find('h1 + ul a[href^="#"]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('href')?.replace(/^#/u, '');
    const rawName = sanitizeNginxText(node.text());

    if (!id || !rawName || /^[A-Z]/u.test(rawName) || rawName.startsWith('/')) {
      return;
    }

    const name = moduleName.match(/ngx_http/u) ? rawName : `${rawName} (${moduleName})`;

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type: resolveNginxType(context),
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 nginx 最新版本。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveNginxVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://nginx.org/en/download.html');

  return html.match(/nginx-([0-9.]+)</u)?.[1];
}

/**
 * @description nginx 文档定义，迁移原版 `nginx.rb`。
 */
export const nginxDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'nginx',
  name: 'nginx',
  slug: 'nginx',
  type: 'nginx',
  baseUrl: NGINX_BASE_URL,
  startUrls: [NGINX_BASE_URL],
  currentVersion: NGINX_RELEASE,
  release: NGINX_RELEASE,
  attribution: NGINX_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 200,
    requiredPaths: ['index', 'ngx_core_module', 'http/ngx_http_core_module'],
    requiredTypes: ['Core', 'ngx_http_core_module', 'Guides'],
    requiredAttributionIncludes: ['Igor Sysoev', 'BSD License']
  },
  links: {
    home: 'https://nginx.org/',
    code: 'https://hg.nginx.org/nginx'
  },
  canonicalizeUrl: canonicalizeNginxUrl,
  shouldVisit: shouldVisitNginxUrl,
  discoverLinkSelector: '#content a[href]',
  resolveVersion: resolveNginxVersion,
  transform: {
    container: '#content',
    pathResolver: (_doc, url) => getNginxPagePath(url),
    cleanHtml: cleanNginxContainer,
    titleResolver: resolveNginxName,
    entryType: resolveNginxType,
    collectEntries: collectNginxEntries
  }
});
