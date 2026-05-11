import type {
  DocDefinition,
  Fetcher,
  LinkDiscoveryContext,
  PageTransformContext,
  TransformResult
} from '../domain/contracts.js';
import { createDateFnsFunctionPage } from './date-fns/jsdoc.js';
import { renderSimpleMarkdown } from './shared/markdown-renderer.js';

const DATE_FNS_RELEASE = '2.29.2';
const DATE_FNS_DOCS_BASE_URL = `https://date-fns.org/v${DATE_FNS_RELEASE}/docs/`;
const DATE_FNS_RAW_DOCS_BASE_URL = `https://raw.githubusercontent.com/date-fns/date-fns/v${DATE_FNS_RELEASE}/docs/`;
const DATE_FNS_PACKAGE_BASE_URL = `https://unpkg.com/date-fns@${DATE_FNS_RELEASE}/`;
const DATE_FNS_META_URL = `${DATE_FNS_PACKAGE_BASE_URL}?meta`;
const DATE_FNS_GENERAL_DOC_FILES = [
  'esm.md',
  'fp.md',
  'gettingStarted.md',
  'i18n.md',
  'i18nContributionGuide.md',
  'release.md',
  'timeZones.md',
  'unicodeTokens.md',
  'upgradeGuide.md',
  'webpack.md'
];
const DATE_FNS_ATTRIBUTION = [
  '&copy; 2021 Sasha Koss and Lesha Koss',
  'Licensed under the MIT License.'
].join('<br>');

interface UnpkgMetaResponse {
  files?: Array<{
    path?: string;
    type?: string;
  }>;
}

/**
 * @description 安全解析 JSON。
 * @param text JSON 文本。
 * @returns 解析对象或 undefined。
 */
function parseJson<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description 判断 URL 是否为 unpkg meta 入口。
 * @param url 待检查 URL。
 * @returns 是否为 meta 入口。
 */
function isDateFnsMetaUrl(url: string): boolean {
  return new URL(url).toString() === DATE_FNS_META_URL;
}

/**
 * @description 判断 raw Markdown URL 是否为原版 date-fns general docs。
 * @param url 待检查 URL。
 * @returns 是否为 general docs URL。
 */
function isDateFnsGeneralDocUrl(url: string): boolean {
  const parsed = new URL(url);
  const basePath = new URL(DATE_FNS_RAW_DOCS_BASE_URL).pathname;

  if (parsed.origin !== new URL(DATE_FNS_RAW_DOCS_BASE_URL).origin || !parsed.pathname.startsWith(basePath)) {
    return false;
  }

  return DATE_FNS_GENERAL_DOC_FILES.includes(parsed.pathname.slice(basePath.length));
}

/**
 * @description 判断包内路径是否是顶层函数文档源。
 * @param pathname URL pathname。
 * @returns 是否应抓取。
 */
function isDateFnsFunctionPath(pathname: string): boolean {
  const basePath = new URL(DATE_FNS_PACKAGE_BASE_URL).pathname;

  if (!pathname.startsWith(basePath)) {
    return false;
  }

  const relativePath = pathname.slice(basePath.length);

  return /^[^/_][^/]*\/index\.js$/u.test(relativePath);
}

/**
 * @description 将 date-fns URL 规范化。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeDateFnsUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';

  if (!isDateFnsMetaUrl(parsed.toString())) {
    parsed.search = '';
  }

  return parsed.toString();
}

/**
 * @description 判断 date-fns URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitDateFnsUrl(url: string): boolean {
  if (isDateFnsMetaUrl(url) || isDateFnsGeneralDocUrl(url)) {
    return true;
  }

  const parsed = new URL(url);
  return parsed.origin === new URL(DATE_FNS_PACKAGE_BASE_URL).origin && isDateFnsFunctionPath(parsed.pathname);
}

/**
 * @description 从 date-fns unpkg meta 发现顶层函数源码。
 * @param context 链接发现上下文。
 * @returns 函数源码 URL 列表。
 */
function discoverDateFnsLinks(context: LinkDiscoveryContext): string[] {
  if (!isDateFnsMetaUrl(context.url)) {
    return [];
  }

  const meta = parseJson<UnpkgMetaResponse>(context.html);

  return (meta?.files ?? [])
    .map((file) => file.path ?? '')
    .filter((filePath) => /^\/[^/_][^/]*\/index\.js$/u.test(filePath))
    .map((filePath) => `${DATE_FNS_PACKAGE_BASE_URL}${filePath.replace(/^\//u, '')}`);
}

/**
 * @description 将原版 general markdown 文件名映射为输出路径。
 * @param url raw Markdown URL。
 * @returns 输出路径。
 */
function getDateFnsGeneralPath(url: string): string {
  const basePath = new URL(DATE_FNS_RAW_DOCS_BASE_URL).pathname;
  const fileName = new URL(url).pathname.slice(basePath.length);

  if (fileName === 'gettingStarted.md') {
    return 'index';
  }

  return fileName.replace(/\.md$/u, '');
}

/**
 * @description 将函数源码 URL 映射为输出路径。
 * @param url 函数源码 URL。
 * @returns 输出路径。
 */
function getDateFnsFunctionPath(url: string): string {
  const basePath = new URL(DATE_FNS_PACKAGE_BASE_URL).pathname;
  return new URL(url).pathname.slice(basePath.length).replace(/\/index\.js$/u, '');
}

/**
 * @description 从 Markdown 第一层标题中提取页面名。
 * @param markdown Markdown 文本。
 * @param fallback 回退标题。
 * @returns 页面标题。
 */
function getMarkdownTitle(markdown: string, fallback: string): string {
  return markdown.match(/^#\s*([^\n]+)/u)?.[1]?.trim() ?? fallback;
}

/**
 * @description 转换 date-fns general Markdown 页面。
 * @param context 页面转换上下文。
 * @returns 页面产物。
 */
function transformDateFnsGeneralPage(context: PageTransformContext): TransformResult {
  const pagePath = getDateFnsGeneralPath(context.url);
  const title = getMarkdownTitle(context.html, pagePath);
  const html = renderSimpleMarkdown(context.html);

  return {
    page: {
      path: pagePath,
      title,
      url: context.url,
      html,
      entries: [{ name: title, path: pagePath, type: 'General' }]
    }
  };
}

/**
 * @description 转换 date-fns 函数源码页面。
 * @param context 页面转换上下文。
 * @returns 页面产物，缺少 JSDoc 时跳过。
 */
function transformDateFnsFunctionPage(context: PageTransformContext): TransformResult | null {
  const pagePath = getDateFnsFunctionPath(context.url);

  return createDateFnsFunctionPage({
    source: context.html,
    pagePath,
    sourceUrl: context.url,
    docsBaseUrl: DATE_FNS_DOCS_BASE_URL,
    attribution: DATE_FNS_ATTRIBUTION
  });
}

/**
 * @description 转换 date-fns 页面。
 * @param context 页面转换上下文。
 * @returns 页面产物或跳过结果。
 */
function transformDateFnsPage(context: PageTransformContext): TransformResult | null {
  if (isDateFnsMetaUrl(context.url)) {
    return null;
  }

  if (isDateFnsGeneralDocUrl(context.url)) {
    return transformDateFnsGeneralPage(context);
  }

  return transformDateFnsFunctionPage(context);
}

/**
 * @description 读取 date-fns GitHub release 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveDateFnsVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/date-fns/date-fns/releases/latest'
  );
  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description date-fns 文档定义，迁移原版 `date_fns.rb` 的 FileScraper 设计。
 */
export const dateFnsDefinition: DocDefinition = {
  id: 'date-fns',
  name: 'date-fns',
  slug: 'date_fns',
  type: 'simple',
  baseUrl: DATE_FNS_DOCS_BASE_URL,
  baseUrls: [DATE_FNS_RAW_DOCS_BASE_URL, DATE_FNS_PACKAGE_BASE_URL],
  startUrls: [
    ...DATE_FNS_GENERAL_DOC_FILES.map((file) => `${DATE_FNS_RAW_DOCS_BASE_URL}${file}`),
    DATE_FNS_META_URL
  ],
  currentVersion: DATE_FNS_RELEASE,
  release: DATE_FNS_RELEASE,
  attribution: DATE_FNS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 200,
    minEntryCount: 200,
    requiredPaths: ['index', 'addDays', 'format', 'parse'],
    requiredTypes: ['General', 'Day Helpers', 'Common Helpers'],
    requiredAttributionIncludes: ['Sasha Koss', 'MIT License']
  },
  links: {
    home: 'https://date-fns.org/',
    code: 'https://github.com/date-fns/date-fns'
  },
  canonicalizeUrl: canonicalizeDateFnsUrl,
  shouldVisit: shouldVisitDateFnsUrl,
  discoverLinks: discoverDateFnsLinks,
  resolveVersion: resolveDateFnsVersion,
  transform: transformDateFnsPage
};
