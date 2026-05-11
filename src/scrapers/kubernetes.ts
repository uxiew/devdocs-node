import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const KUBERNETES_RELEASE = '1.36.0';
const KUBERNETES_API_PATH = '/docs/reference/kubernetes-api/';
const KUBERNETES_BASE_URL = `https://kubernetes.io${KUBERNETES_API_PATH}`;
const KUBERNETES_ATTRIBUTION = [
  '&copy; 2026 The Kubernetes Authors | Documentation Distributed under CC BY 4.0',
  'Copyright &copy; 2026 The Linux Foundation ®. All rights reserved.'
].join('<br>');
const KUBERNETES_ALLOWED_EXTENSIONS = new Set(['', '.html']);

/**
 * @description 清理 Kubernetes 文本，兼容标题锚点和面包屑空白。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeKubernetesText(text: string): string {
  return text.replace(/#$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 获取 Kubernetes API reference 相对路径。
 * @param url 页面 URL。
 * @returns API 根下的相对路径，根页为空字符串。
 */
function getKubernetesRelativePath(url: string): string {
  const parsed = new URL(url);
  const pathname = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;

  if (pathname.startsWith(KUBERNETES_API_PATH)) {
    return pathname.slice(KUBERNETES_API_PATH.length).replace(/^\/+|\/+$/gu, '');
  }

  return parsed.pathname.replace(/^\/+|\/+$/gu, '');
}

/**
 * @description Kubernetes URL 到输出页面路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getKubernetesPagePath(url: string): string {
  return getKubernetesRelativePath(url).replace(/\/index$/u, '') || 'index';
}

/**
 * @description 规范化 Kubernetes API URL，去除 hash/query 并补齐目录尾斜杠。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeKubernetesUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === KUBERNETES_API_PATH.replace(/\/$/u, '')) {
    parsed.pathname = KUBERNETES_API_PATH;
  }

  if (!parsed.pathname.endsWith('/') && !/\.[a-z0-9]+$/iu.test(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Kubernetes URL 是否位于原版 API reference 抓取范围内。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitKubernetesUrl(url: string): boolean {
  const parsed = new URL(url);
  const extension = parsed.pathname.match(/\.[a-z0-9]+$/iu)?.[0]?.toLowerCase() ?? '';

  return (
    parsed.pathname.startsWith(KUBERNETES_API_PATH) &&
    KUBERNETES_ALLOWED_EXTENSIONS.has(extension)
  );
}

/**
 * @description 清理 Kubernetes API 主体，迁移原版 clean_html 过滤器。
 * @param context 页面上下文。
 * @returns 清洗后的 `.td-content` 容器。
 */
function cleanKubernetesContainer(context: RuleBasedDocPageContext) {
  const operations = context.container.find('#Operations').first();

  if (operations.length) {
    operations.nextAll().remove();
    operations.remove();
  }

  context.container.find('hr, .pre-footer').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, '.td-content a[href]', {
    pathResolver: (_doc, url) => getKubernetesPagePath(url)
  });

  return context.container;
}

/**
 * @description 解析 Kubernetes 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveKubernetesTitle(context: RuleBasedDocPageContext): string {
  return sanitizeKubernetesText(context.container.find('h1').first().text()) || 'Kubernetes API';
}

/**
 * @description 解析 Kubernetes entry 类型，对齐原版 breadcrumb 取末级非 active 项。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolveKubernetesType(context: RuleBasedDocEntryContext): string {
  const breadcrumbs = context.$('nav .breadcrumb-item:not(.active)');
  const type = sanitizeKubernetesText(breadcrumbs.last().text());

  return type || 'Kubernetes API';
}

/**
 * @description 获取 Kubernetes API 对象基名，兼容 live 站点 h1 携带 `v1`/`v1beta1` 后缀。
 * @param context 条目上下文。
 * @returns API 对象基名。
 */
function getKubernetesObjectName(context: RuleBasedDocEntryContext): string {
  const firstObjectId = context.container
    .find('h2[id]')
    .filter((_index, element) => {
      const id = context.$(element).attr('id');
      return Boolean(id && id !== 'Operations' && id !== 'Feedback');
    })
    .first()
    .attr('id');

  return firstObjectId ?? context.title.replace(/\s+v\d(?:[a-z0-9]+)?$/iu, '');
}

/**
 * @description 将 Kubernetes 子对象名转成原版 YAML object notation。
 * @param pageName 页面主对象名。
 * @param childName h2 子对象名。
 * @returns 搜索 entry 名称。
 */
function formatKubernetesChildName(pageName: string, childName: string): string {
  if (childName.startsWith(pageName) && childName.length > pageName.length) {
    return `${pageName}.${childName.slice(pageName.length)}`;
  }

  return childName;
}

/**
 * @description 收集 Kubernetes h2 附加索引，迁移原版 entries filter。
 * @param context 条目上下文。
 * @returns 附加搜索索引。
 */
function collectKubernetesEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolveKubernetesType(context);
  const objectName = getKubernetesObjectName(context);
  const entries: SearchEntry[] = [];

  context.container.find('h2[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const rawName = sanitizeKubernetesText(heading.text());

    if (
      !id ||
      !rawName ||
      rawName === 'Feedback' ||
      id === 'Operations' ||
      id === objectName ||
      id === `${objectName}List`
    ) {
      return;
    }

    entries.push({
      name: formatKubernetesChildName(objectName, rawName),
      path: `${context.pagePath}#${id}`,
      type
    });
  });

  return entries;
}

/**
 * @description 解析 Kubernetes 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 最新 release 版本。
 */
async function resolveKubernetesVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/kubernetes/kubernetes/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description Kubernetes 当前 API reference 文档定义，迁移原版 `kubernetes.rb` 最新版本。
 */
export const kubernetesDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'kubernetes',
  name: 'Kubernetes',
  slug: 'kubernetes',
  type: 'kubernetes',
  baseUrl: KUBERNETES_BASE_URL,
  startUrls: [KUBERNETES_BASE_URL],
  currentVersion: KUBERNETES_RELEASE,
  release: KUBERNETES_RELEASE,
  attribution: KUBERNETES_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 200,
    requiredPaths: [
      'index',
      'workload-resources/pod-v1',
      'workload-resources/deployment-v1',
      'service-resources/service-v1'
    ],
    requiredTypes: ['Reference', 'Workload Resources', 'Service Resources'],
    requiredAttributionIncludes: ['Kubernetes Authors', 'CC BY 4.0']
  },
  links: {
    home: 'https://kubernetes.io/',
    code: 'https://github.com/kubernetes/kubernetes'
  },
  canonicalizeUrl: canonicalizeKubernetesUrl,
  shouldVisit: shouldVisitKubernetesUrl,
  discoverLinkSelector: '.td-content a[href], .td-sidebar-nav a[href], nav#td-section-nav a[href]',
  resolveVersion: resolveKubernetesVersion,
  transform: {
    container: '.td-content',
    pathResolver: (_doc, url) => getKubernetesPagePath(url),
    cleanHtml: cleanKubernetesContainer,
    titleResolver: resolveKubernetesTitle,
    entryType: resolveKubernetesType,
    collectEntries: collectKubernetesEntries
  }
});
