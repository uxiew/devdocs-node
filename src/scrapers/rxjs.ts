import { load } from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type {
  DocDefinition,
  Fetcher,
  LinkDiscoveryContext,
  PageTransformContext,
  SearchEntry,
  TransformResult
} from '../domain/contracts.js';
import { rewriteInternalLinks } from '../html-core/links.js';

const RXJS_RELEASE = '7.8.1';
const RXJS_BASE_URL = 'https://rxjs.dev/';
const RXJS_NAVIGATION_URL = `${RXJS_BASE_URL}generated/navigation.json`;
const RXJS_API_LIST_URL = `${RXJS_BASE_URL}generated/docs/api/api-list.json`;
const RXJS_ATTRIBUTION = [
  '&copy; 2015&ndash;2022 Google, Inc., Netflix, Inc., Microsoft Corp. and contributors.',
  'Code licensed under an Apache-2.0 License. Documentation licensed under CC BY 4.0.'
].join('<br>');

interface RxjsNavigationEntry {
  url?: string;
  children?: RxjsNavigationEntry[];
}

interface RxjsNavigationData {
  SideNav?: RxjsNavigationEntry[];
  __versionInfo?: {
    raw?: string;
  };
}

interface RxjsApiEntry {
  name?: string;
  path?: string;
  items?: RxjsApiEntry[];
}

/**
 * @description 清理 RxJS 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeRxjsText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 简单 titleize，替代原版 ActiveSupport titleize。
 * @param text 原始 slug。
 * @returns 标题文本。
 */
function titleize(text: string): string {
  return text
    .replace(/[-_]+/gu, ' ')
    .replace(/\b\w/gu, (char) => char.toUpperCase());
}

/**
 * @description 安全解析 JSON。
 * @param text JSON 文本。
 * @returns 解析结果或 undefined。
 */
function parseJson<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description 规范化 RxJS URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeRxjsUrl(url: string): string {
  const parsed = new URL(url, RXJS_BASE_URL);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname.startsWith('/guide/')) {
    parsed.pathname = `/generated/docs${parsed.pathname}.json`;
  } else if (parsed.pathname.startsWith('/api/') && !parsed.pathname.endsWith('.json')) {
    parsed.pathname = `/generated/docs${parsed.pathname}.json`;
  } else if (parsed.pathname.startsWith('/generated/docs/') && !parsed.pathname.endsWith('.json')) {
    parsed.pathname = `${parsed.pathname}.json`;
  }

  return parsed.toString();
}

/**
 * @description 将 RxJS URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getRxjsPagePath(url: string): string {
  const pathname = new URL(url).pathname;

  return (
    pathname
      .replace(/^\/generated\/docs\//u, '/')
      .replace(/\.json$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'guide/overview'
  );
}

/**
 * @description 判断 URL 是否是 RxJS 生成文档 JSON。
 * @param url 待检查 URL。
 * @returns 是否为文档 JSON。
 */
function isRxjsGeneratedDoc(url: string): boolean {
  return (
    url !== RXJS_NAVIGATION_URL &&
    url !== RXJS_API_LIST_URL &&
    new URL(url).pathname.startsWith('/generated/docs/') &&
    url.endsWith('.json')
  );
}

/**
 * @description 判断 RxJS URL 是否应采集。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitRxjsUrl(url: string): boolean {
  const pathname = new URL(url).pathname;

  if (url === RXJS_NAVIGATION_URL || url === RXJS_API_LIST_URL) {
    return true;
  }

  if (!pathname.startsWith('/generated/docs/') || !pathname.endsWith('.json')) {
    return false;
  }

  const pagePath = getRxjsPagePath(url);

  return (
    (pagePath.startsWith('guide/') || pagePath.startsWith('api/')) &&
    pagePath !== 'api/index' &&
    !/^api\/[^/]+$/u.test(pagePath)
  );
}

/**
 * @description 从 RxJS navigation/api-list JSON 发现文档页面。
 * @param context 链接发现上下文。
 * @returns 生成文档 JSON URL。
 */
function discoverRxjsLinks(context: LinkDiscoveryContext): string[] {
  const links = new Set<string>();

  if (context.url === RXJS_NAVIGATION_URL) {
    const data = parseJson<RxjsNavigationData>(context.html);
    const visit = (entry: RxjsNavigationEntry): void => {
      if (entry.url && entry.url !== 'api') {
        links.add(`${RXJS_BASE_URL}generated/docs/${entry.url}.json`);
      }

      entry.children?.forEach(visit);
    };

    data?.SideNav?.forEach(visit);
  }

  if (context.url === RXJS_API_LIST_URL) {
    const data = parseJson<RxjsApiEntry[]>(context.html);
    const visit = (entry: RxjsApiEntry): void => {
      if (entry.path) {
        links.add(`${RXJS_BASE_URL}generated/docs/${entry.path}.json`);
      } else if (entry.name) {
        links.add(`${RXJS_BASE_URL}generated/docs/api/${entry.name}.json`);
      }

      entry.items?.forEach(visit);
    };

    data?.forEach(visit);
  }

  return [...links].map(canonicalizeRxjsUrl).filter(shouldVisitRxjsUrl);
}

/**
 * @description 还原 RxJS generated docs JSON 中的 HTML 内容。
 * @param html 原始 JSON 文本。
 * @returns HTML 内容。
 */
function extractRxjsContents(html: string): string {
  const data = parseJson<{ contents?: string }>(html);

  return (data?.contents ?? '')
    .replace(/<code-example/gu, '<pre')
    .replace(/<\/code-example/gu, '</pre')
    .replace(/<code-pane/gu, '<pre')
    .replace(/<\/code-pane/gu, '</pre')
    .replace(/<live-example><\/live-example>/gu, 'live example')
    .replace(/<live-example/gu, '<span')
    .replace(/<\/live-example/gu, '</span');
}

/**
 * @description 解除包装节点。
 * @param $ Cheerio 实例。
 * @param selector 节点选择器。
 */
function unwrapNodes($: CheerioAPI, selector: string): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 从 pre 属性推导代码语言。
 * @param node pre 节点。
 * @returns 语言标识。
 */
function getRxjsCodeLanguage(node: ReturnType<CheerioAPI>): string | undefined {
  const path = node.attr('path');
  const language = node.attr('language')?.replace(/^ts/u, 'typescript').trim();

  if (path?.endsWith('.ts')) {
    return 'typescript';
  }

  if (path?.endsWith('.html')) {
    return 'html';
  }

  if (path?.endsWith('.css')) {
    return 'css';
  }

  if (path?.endsWith('.js')) {
    return 'js';
  }

  if (path?.endsWith('.json')) {
    return 'json';
  }

  return language;
}

/**
 * @description 清洗 RxJS generated docs HTML。
 * @param $ Cheerio 实例。
 * @param pagePath 输出路径。
 */
function cleanRxjsHtml($: CheerioAPI, pagePath: string): void {
  const body = $('body');

  if (pagePath === 'guide/overview') {
    body.find('.card-container').remove();
    body.find('h1').first().text('RxJS Documentation');
  }

  if (!body.find('h1').length) {
    body.prepend(`<h1>${titleize(pagePath.split('/').pop() ?? 'RxJS')}</h1>`);
  }

  body.find('br, hr, .material-icons, .header-link, .breadcrumb').remove();
  unwrapNodes($, '.content, article, .api-header, section, .instance-member');
  body.find('label, h2 > em, h3 > em').each((_index, element) => {
    element.tagName = 'code';
  });
  body.find('.l-sub-section, .alert, .banner').each((_index, element) => {
    element.tagName = 'blockquote';
  });
  body.find('td h3, .l-sub-section > h3, .alert h3, .row-margin > h3, .api-heading ~ h3, .api-heading + h2, .metadata-member h3')
    .each((_index, element) => {
      element.tagName = 'h4';
    });

  body.find('.filetree').each((_index, element) => {
    const node = $(element);
    node.text(node.find('.file').map((_fileIndex, file) => $(file).text().trim()).toArray().join('\n'));
    element.tagName = 'pre';
    node.removeAttr('class');
  });

  body.find('pre').each((_index, element) => {
    const node = $(element);
    const language = getRxjsCodeLanguage(node);
    const className = node.attr('class') ?? '';

    node.text(node.text().trim());

    if (language) {
      node.attr('data-language', language);
    } else if (node.text().startsWith('@')) {
      node.attr('data-language', 'typescript');
    }

    if (className.includes('api-heading')) {
      element.tagName = 'h3';
      node.html(`<code>${node.text()}</code>`);

      const match = node.text().match(/([^(& ]+)[(&]/u);
      if (match && match[1] !== 'constructor') {
        node.attr('name', match[1]);
        node.attr('id', `${match[1].toLowerCase()}-`);
      }
    }

    node.removeAttr('path').removeAttr('region').removeAttr('linenums');
    node.removeAttr('title').removeAttr('language').removeAttr('hidecopy').removeAttr('class');
  });

  body.find('code code').each((_index, element) => {
    const node = $(element);
    node.replaceWith(node.contents());
  });
  body.find('h1[class], table[class], table[width], tr[style]').removeAttr('class').removeAttr('width').removeAttr('style');
}

/**
 * @description 解析 RxJS 页面标题。
 * @param $ Cheerio 实例。
 * @param pagePath 输出路径。
 * @returns 标题。
 */
function resolveRxjsTitle($: CheerioAPI, pagePath: string): string {
  const title = sanitizeRxjsText($('h1').first().text()) || titleize(pagePath.split('/').pop() ?? 'RxJS');
  const partMatch = pagePath.match(/-pt(\d+)/u);
  const prefix = partMatch ? `${partMatch[1]}. ` : '';
  const suffix = $('.api-type-label.function').length ? '()' : '';

  return `${prefix}${title}${suffix}`;
}

/**
 * @description 解析 RxJS 条目类型。
 * @param pagePath 输出路径。
 * @returns 条目类型。
 */
function resolveRxjsType(pagePath: string): string {
  if (pagePath.startsWith('guide/')) {
    return 'Guide';
  }

  if (pagePath.startsWith('api/')) {
    return pagePath.split('/')[1] ?? 'api';
  }

  return 'Miscellaneous';
}

/**
 * @description 收集 RxJS 方法条目。
 * @param $ Cheerio 实例。
 * @param pagePath 输出路径。
 * @param rootName 根条目名。
 * @returns 补充索引。
 */
function collectRxjsEntries($: CheerioAPI, pagePath: string, rootName: string): SearchEntry[] {
  const entries: SearchEntry[] = [];

  $('h3[id][name]').each((_index, element) => {
    const node = $(element);
    const id = node.attr('id');
    const name = node.attr('name');

    if (!id || !name) {
      return;
    }

    entries.push({
      name: `${rootName}.${name}()`,
      path: `${pagePath}#${id}`,
      type: resolveRxjsType(pagePath)
    });
  });

  return entries;
}

/**
 * @description 转换 RxJS generated docs JSON 页面。
 * @param context 页面转换上下文。
 * @returns 页面产物或 null。
 */
function transformRxjsPage(context: PageTransformContext): TransformResult | null {
  if (!isRxjsGeneratedDoc(context.url)) {
    return null;
  }

  const pagePath = getRxjsPagePath(context.url);
  const contents = extractRxjsContents(context.html);
  const $ = load(`<body>${contents}</body>`);

  cleanRxjsHtml($, pagePath);
  rewriteInternalLinks($, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getRxjsPagePath(url)
  });

  const title = resolveRxjsTitle($, pagePath);
  const type = resolveRxjsType(pagePath);
  const rootEntry = { name: title, path: pagePath, type };

  return {
    page: {
      path: pagePath,
      title,
      url: context.url,
      html: $('body').html() ?? '',
      entries: [rootEntry, ...collectRxjsEntries($, pagePath, title)]
    }
  };
}

/**
 * @description 获取 RxJS 当前文档版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveRxjsVersion(fetcher: Fetcher): Promise<string | undefined> {
  const data = await fetcher.fetchJson<RxjsNavigationData>(RXJS_NAVIGATION_URL);

  return data.__versionInfo?.raw;
}

/**
 * @description RxJS generated docs 定义，迁移原版 `rxjs.rb` 的 JSON 采集链路。
 */
export const rxjsDefinition: DocDefinition = {
  id: 'rxjs',
  name: 'RxJS',
  slug: 'rxjs',
  type: 'rxjs',
  baseUrl: RXJS_BASE_URL,
  startUrls: [RXJS_NAVIGATION_URL, RXJS_API_LIST_URL],
  currentVersion: RXJS_RELEASE,
  release: RXJS_RELEASE,
  attribution: RXJS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 100,
    requiredPaths: ['guide/overview', 'api/index/Observable'],
    requiredTypes: ['Guide', 'index'],
    requiredAttributionIncludes: ['Google', 'Apache-2.0']
  },
  links: {
    home: RXJS_BASE_URL,
    code: 'https://github.com/ReactiveX/rxjs'
  },
  canonicalizeUrl: canonicalizeRxjsUrl,
  shouldVisit: shouldVisitRxjsUrl,
  discoverLinks: discoverRxjsLinks,
  resolveSourceVersion: resolveRxjsVersion,
  resolveVersion: resolveRxjsVersion,
  transform: transformRxjsPage
};
