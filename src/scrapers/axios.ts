import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const AXIOS_RELEASE = '1.15.0';
const AXIOS_BASE_URL = 'https://axios-http.com/docs/';
const AXIOS_ATTRIBUTION = [
  '&copy; 2020-present John Jakob "Jake" Sarjeant',
  'Licensed under the MIT License.'
].join('<br>');
const AXIOS_ROOT_HTML = [
  '<h1>Axios</h1>',
  '<p>Promise based HTTP client for the browser and node.js</p>',
  '<p>Axios is a simple promise based HTTP client for the browser and node.js. Axios provides a simple to use library in a small package with a very extensible interface.</p>'
].join('');

/**
 * @description 清理 Axios 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeAxiosText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description Axios URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getAxiosPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(new URL(AXIOS_BASE_URL).pathname, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 规范化 Axios docs URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeAxiosUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/index';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Axios 页面是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitAxiosUrl(url: string): boolean {
  return getAxiosPagePath(url) !== 'sponsor';
}

/**
 * @description 清洗 Axios 页面 HTML。
 * @param context 页面上下文。
 * @returns 清洗后的容器。
 */
function cleanAxiosContainer(context: RuleBasedDocPageContext) {
  if (context.pagePath === 'index') {
    context.container.html(AXIOS_ROOT_HTML);
    return context.container;
  }

  context.container.find('.links, .sponsors_container').remove();
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const language = node.attr('class')?.match(/lang-(\w+)/u)?.[1];

    node.text(node.text());

    if (language) {
      node.attr('data-language', language);
    }
  });
  rewriteInternalLinks(context.$, context.doc, context.url, 'main > .body a[href]', {
    pathResolver: (_doc, url) => getAxiosPagePath(url)
  });

  return context.container;
}

/**
 * @description 获取 Axios 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveAxiosVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/axios/axios/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description Axios 文档定义，迁移原版 `axios.rb`。
 */
export const axiosDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'axios',
  name: 'Axios',
  slug: 'axios',
  type: 'simple',
  baseUrl: AXIOS_BASE_URL,
  startUrls: [`${AXIOS_BASE_URL}index`, `${AXIOS_BASE_URL}intro`],
  currentVersion: AXIOS_RELEASE,
  release: AXIOS_RELEASE,
  attribution: AXIOS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 20,
    minEntryCount: 20,
    requiredPaths: ['index', 'intro', 'api_intro'],
    requiredTypes: ['axios'],
    requiredAttributionIncludes: ['Jake', 'MIT License']
  },
  links: {
    home: 'https://axios-http.com/',
    code: 'https://github.com/axios/axios'
  },
  canonicalizeUrl: canonicalizeAxiosUrl,
  shouldVisit: shouldVisitAxiosUrl,
  discoverLinkSelector: 'main a[href], nav a[href]',
  resolveVersion: resolveAxiosVersion,
  transform: {
    container: ({ $ }) => {
      const body = $('main > .body').first();
      return body.length ? body : $('body').first();
    },
    pathResolver: (_doc, url) => getAxiosPagePath(url),
    cleanHtml: cleanAxiosContainer,
    titleResolver: (context) =>
      sanitizeAxiosText(context.container.find('h1').first().text()) || context.doc.name,
    entryType: 'axios'
  }
});
