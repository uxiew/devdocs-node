import type {
  DocDefinition,
  LinkDiscoveryContext,
  PageTransformContext,
  TransformResult
} from '../domain/contracts.js';
import { renderSimpleMarkdown } from './shared/markdown-renderer.js';

const ES_TOOLKIT_RELEASE = '1.45.1';
const ES_TOOLKIT_DOCS_BASE_URL = `https://raw.githubusercontent.com/toss/es-toolkit/v${ES_TOOLKIT_RELEASE}/docs/`;
const ES_TOOLKIT_TREE_URL = `https://api.github.com/repos/toss/es-toolkit/git/trees/v${ES_TOOLKIT_RELEASE}?recursive=1`;
const ES_TOOLKIT_ATTRIBUTION = [
  '&copy; 2024-2026, Viva Republica',
  'Licensed under the MIT License.'
].join('<br>');

interface GitTreeResponse {
  tree?: Array<{
    path?: string;
    type?: string;
  }>;
}

/**
 * @description 判断 URL 是否为 GitHub tree API 入口。
 * @param url 待检查 URL。
 * @returns 是否为 tree 入口。
 */
function isEsToolkitTreeUrl(url: string): boolean {
  const parsed = new URL(url);
  return parsed.origin === 'https://api.github.com' && parsed.pathname.includes('/toss/es-toolkit/git/trees/');
}

/**
 * @description 从 raw docs URL 推导输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getEsToolkitPagePath(url: string): string {
  const relativePath = new URL(url).pathname
    .replace(new URL(ES_TOOLKIT_DOCS_BASE_URL).pathname, '')
    .replace(/\.md$/iu, '');

  if (relativePath === 'intro') {
    return 'index';
  }

  return relativePath.replace(/^reference\//u, '').replace(/^\/+|\/+$/gu, '');
}

/**
 * @description 规范化 es-toolkit 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeEsToolkitUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';

  if (!isEsToolkitTreeUrl(parsed.toString())) {
    parsed.search = '';
  }

  return parsed.toString();
}

/**
 * @description 判断 raw docs 路径是否属于英文文档范围。
 * @param path Git tree 文件路径。
 * @returns 是否应抓取。
 */
function isEsToolkitDocsPath(path: string): boolean {
  return path === 'docs/intro.md' || /^docs\/reference\/.+\/.+\.md$/u.test(path);
}

/**
 * @description 判断 es-toolkit URL 是否进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitEsToolkitUrl(url: string): boolean {
  if (isEsToolkitTreeUrl(url)) {
    return true;
  }

  const parsed = new URL(url);
  const rawBasePath = new URL(ES_TOOLKIT_DOCS_BASE_URL).pathname;

  if (parsed.origin !== new URL(ES_TOOLKIT_DOCS_BASE_URL).origin || !parsed.pathname.startsWith(rawBasePath)) {
    return false;
  }

  return isEsToolkitDocsPath(`docs/${parsed.pathname.slice(rawBasePath.length)}`);
}

/**
 * @description 从 tree API 响应发现英文 Markdown 文档。
 * @param context 链接发现上下文。
 * @returns raw Markdown URL 列表。
 */
function discoverEsToolkitLinks(context: LinkDiscoveryContext): string[] {
  if (!isEsToolkitTreeUrl(context.url)) {
    return [];
  }

  const tree = JSON.parse(context.html) as GitTreeResponse;

  return (tree.tree ?? [])
    .filter((entry) => entry.type === 'blob' && entry.path && isEsToolkitDocsPath(entry.path))
    .map((entry) => `${ES_TOOLKIT_DOCS_BASE_URL}${entry.path!.replace(/^docs\//u, '')}`);
}

/**
 * @description 从文档路径推导 es-toolkit entry 类型。
 * @param pagePath 输出路径。
 * @returns entry 类型。
 */
function resolveEsToolkitType(pagePath: string): string {
  if (pagePath === 'index') {
    return 'General';
  }

  const parts = pagePath.split('/').slice(0, -1);
  const type = parts
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');

  return type.replace(/^(Compat|Error)\b/u, '\u2063$1');
}

/**
 * @description 从页面路径推导 es-toolkit entry 名称。
 * @param pagePath 输出路径。
 * @returns entry 名称。
 */
function resolveEsToolkitName(pagePath: string): string {
  if (pagePath === 'index') {
    return 'es-toolkit';
  }

  return pagePath.split('/').pop() ?? pagePath;
}

/**
 * @description 转换 es-toolkit Markdown 页面。
 * @param context 页面转换上下文。
 * @returns 页面产物。
 */
function transformEsToolkitPage(context: PageTransformContext): TransformResult | null {
  if (isEsToolkitTreeUrl(context.url)) {
    return null;
  }

  const pagePath = getEsToolkitPagePath(context.url);
  const title = resolveEsToolkitName(pagePath);
  const type = resolveEsToolkitType(pagePath);
  const html = renderSimpleMarkdown(context.html, {
    downgradeH3: true,
    killLinks: true
  });

  return {
    page: {
      path: pagePath,
      title,
      url: context.url,
      html,
      entries: [
        {
          name: title,
          path: pagePath,
          type
        }
      ]
    }
  };
}

/**
 * @description es-toolkit 文档定义，迁移原版 `es_toolkit.rb` 的 FileScraper 设计。
 */
export const esToolkitDefinition: DocDefinition = {
  id: 'es-toolkit',
  name: 'es-toolkit',
  slug: 'es_toolkit',
  type: 'simple',
  baseUrl: ES_TOOLKIT_DOCS_BASE_URL,
  baseUrls: ['https://api.github.com/repos/toss/es-toolkit/git/trees/'],
  startUrls: [ES_TOOLKIT_TREE_URL],
  currentVersion: ES_TOOLKIT_RELEASE,
  release: ES_TOOLKIT_RELEASE,
  attribution: ES_TOOLKIT_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 100,
    requiredPaths: ['index', 'array/chunk'],
    requiredTypes: ['Array'],
    requiredAttributionIncludes: ['Viva Republica', 'MIT License']
  },
  links: {
    home: 'https://es-toolkit.dev/',
    code: 'https://github.com/toss/es-toolkit'
  },
  canonicalizeUrl: canonicalizeEsToolkitUrl,
  shouldVisit: shouldVisitEsToolkitUrl,
  discoverLinks: discoverEsToolkitLinks,
  transform: transformEsToolkitPage
};
