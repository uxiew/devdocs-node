import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const DOCKER_CURRENT_VERSION = '29.4.3';
const DOCKER_BASE_URL = 'https://docs.docker.com/';
const DOCKER_ATTRIBUTION = [
  '&copy; 2019 Docker, Inc.',
  'Licensed under the Apache License, Version 2.0.',
  'Docker and the Docker logo are trademarks or registered trademarks of Docker, Inc.'
].join('<br>');
const DOCKER_START_PATHS = [
  'get-started/',
  'engine/',
  'compose/',
  'reference/cli/docker/'
];
const DOCKER_ALLOWED_PREFIXES = [
  'get-started/',
  'engine/',
  'compose/',
  'machine/',
  'notary/',
  'reference/cli/docker/'
];
const DOCKER_SKIP_PATHS = new Set(['engine/userguide/networking/get-started-overlay/']);
const DOCKER_SKIP_PATTERNS = [
  /^engine\/api\//u,
  /^engine\/reference\/api\//u,
  /^reference\/api\//u,
  /glossary/u,
  /docker-ee/u
];
const DOCKER_ROOT_NAMES = new Map([
  ['engine', 'Engine'],
  ['compose', 'Compose'],
  ['machine', 'Machine'],
  ['notary', 'Notary']
]);

/**
 * @description 清理 Docker 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeDockerText(text: string): string {
  return text.replace(/#$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 URL 转为 Docker docs 相对路径。
 * @param url 页面 URL。
 * @returns 相对路径，保留尾斜杠。
 */
function getDockerRelativePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(DOCKER_BASE_URL).pathname;
  const rawPath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/, '');
  return rawPath.replace(/^\/+/, '').replace(/\.md\/?$/u, '/').replace(/\/index\//u, '/');
}

/**
 * @description Docker URL 到输出页面路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getDockerPagePath(url: string): string {
  return getDockerRelativePath(url).replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 规范化 Docker URL，迁移原版 trailing slash、.md 和 /index/ 修正规则。
 * @param url 原始 URL。
 * @returns 规范化 URL。
 */
function canonicalizeDockerUrl(url: string): string {
  const parsed = new URL(url);
  const relativePath = getDockerRelativePath(url);

  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = `/${relativePath}`;

  if (!parsed.pathname.endsWith('/') && !/\.[a-z0-9]+$/iu.test(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Docker URL 是否在原版迁移范围内。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitDockerUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(DOCKER_BASE_URL);
  const relativePath = getDockerRelativePath(url);

  return (
    parsed.origin === base.origin &&
    relativePath.length > 0 &&
    DOCKER_ALLOWED_PREFIXES.some((prefix) => relativePath.startsWith(prefix)) &&
    !DOCKER_SKIP_PATHS.has(relativePath) &&
    !DOCKER_SKIP_PATTERNS.some((pattern) => pattern.test(relativePath))
  );
}

/**
 * @description 将 Docker 代码块规整为 pre[data-language]。
 * @param context 页面上下文。
 */
function normalizeDockerCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('button[title="copy"], button:contains("Copy")').remove();
  context.container.find('div.highlight').each((_index, element) => {
    const node = context.$(element);
    const pre = node.find('pre').first();
    const code = node.find('code').first();
    const language =
      code.attr('data-lang') ??
      code.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      pre.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      'text';

    element.tagName = 'pre';
    node.text((code.length ? code.text() : node.text()).trim());
    node.attr('data-language', language);
    node.removeAttr('class');
  });

  context.container.find('pre code').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 清理 Docker 当前文档主体。
 * @param context 页面上下文。
 * @returns 清洗后的 article 容器。
 */
function cleanDockerContainer(context: RuleBasedDocPageContext) {
  context.container.find('#breadcrumbs, .md-dropdown, script, style, svg').remove();
  context.container.find('[data-pagefind-ignore], [x-data], [x-init], [x-show], [x-transition], [x-cloak]').removeAttr('x-data').removeAttr('x-init').removeAttr('x-show').removeAttr('x-transition').removeAttr('x-cloak');
  normalizeDockerCodeBlocks(context);
  context.container.find('.admonition-icon').remove();
  context.container.find('h1 + h1').each((_index, element) => {
    element.tagName = 'h2';
  });
  context.container.find('hr').remove();
  context.container.find('table, tr, td, th, pre, code, h1, h2, h3, h4, blockquote').removeAttr('class').removeAttr('style');
  rewriteInternalLinks(context.$, context.doc, context.url, 'article a[href]', {
    pathResolver: (_doc, url) => getDockerPagePath(url)
  });

  return context.container;
}

/**
 * @description 解析 Docker 页面标题，兼容当前 docs 首页卡片与 CLI 页面。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveDockerTitle(context: RuleBasedDocPageContext): string {
  const rootName = DOCKER_ROOT_NAMES.get(context.pagePath);

  return rootName ?? (sanitizeDockerText(context.container.find('h1').first().text()) || 'Docker Documentation');
}

/**
 * @description 解析 Docker entry 类型，迁移原版 EntriesFilter 并补当前 CLI reference 路径。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolveDockerType(context: RuleBasedDocEntryContext): string {
  const pagePath = context.pagePath;
  const rootName = DOCKER_ROOT_NAMES.get(pagePath);

  if (rootName) {
    return rootName;
  }

  if (pagePath.startsWith('get-started')) {
    return 'Get Started';
  }

  if (pagePath.startsWith('reference/cli/docker/compose')) {
    return 'Compose: CLI';
  }

  if (pagePath.startsWith('reference/cli/docker') || pagePath.startsWith('engine/cli/')) {
    return 'Engine: CLI';
  }

  if (pagePath.startsWith('engine/admin/')) {
    return 'Engine: Admin Guide';
  }

  if (pagePath.startsWith('engine/security/')) {
    return 'Engine: Security';
  }

  if (pagePath.startsWith('engine/extend/')) {
    return 'Engine: Extend';
  }

  if (pagePath.startsWith('engine/tutorials/')) {
    return 'Engine: Tutorials';
  }

  const [product = 'docker'] = pagePath.split('/');
  return `${product.slice(0, 1).toUpperCase()}${product.slice(1)}`;
}

/**
 * @description 解析 Docker 当前 Engine 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本。
 */
async function resolveDockerVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://docs.docker.com/engine/release-notes/');
  const match = html.match(/<h2[^>]*>\s*<a[^>]*>\s*([0-9]+(?:\.[0-9]+)+)/u) ?? html.match(/<h2[^>]*>\s*([0-9]+(?:\.[0-9]+)+)/u);

  return match?.[1];
}

/**
 * @description Docker 文档定义，迁移原版 `docker.rb` 当前线上文档结构。
 */
export const dockerDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'docker',
  name: 'Docker',
  slug: 'docker',
  type: 'simple',
  baseUrl: DOCKER_BASE_URL,
  startUrls: DOCKER_START_PATHS.map((path) => `${DOCKER_BASE_URL}${path}`),
  currentVersion: DOCKER_CURRENT_VERSION,
  release: DOCKER_CURRENT_VERSION,
  attribution: DOCKER_ATTRIBUTION,
  runExpectations: {
    minPageCount: 600,
    minEntryCount: 600,
    requiredPaths: [
      'get-started',
      'engine',
      'compose',
      'engine/swarm/networking',
      'reference/cli/docker',
      'reference/cli/docker/container/run'
    ],
    requiredTypes: ['Get Started', 'Engine', 'Engine: Security', 'Compose', 'Engine: CLI', 'Compose: CLI'],
    requiredAttributionIncludes: ['Apache License']
  },
  links: {
    home: 'https://docker.com/',
    code: 'https://github.com/docker/docker'
  },
  canonicalizeUrl: canonicalizeDockerUrl,
  shouldVisit: shouldVisitDockerUrl,
  discoverLinkSelector: 'aside a[href], nav a[href]',
  resolveVersion: resolveDockerVersion,
  transform: {
    container: 'article',
    pathResolver: (_doc, url) => getDockerPagePath(url),
    cleanHtml: cleanDockerContainer,
    titleResolver: resolveDockerTitle,
    entryType: resolveDockerType
  }
});
