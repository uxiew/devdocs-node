import type { LinkDiscoveryContext } from '../../domain/contracts.js';
import { collectScopedInternalLinks } from '../../html-core/links.js';
import {
  POSTGRES_BASE_URL,
  POSTGRES_SKIP_PATHS,
  POSTGRES_SKIP_PREFIXES,
  POSTGRES_START_PATHS,
  POSTGRES_VERSION
} from './constants.js';

/**
 * @description 清理 PostgreSQL 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
export function sanitizePostgresText(text: string): string {
  return text.replace(/#/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description PostgreSQL URL 到相对 HTML 路径。
 * @param url 页面 URL。
 * @returns 相对 HTML 路径。
 */
export function getPostgresRelativePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(POSTGRES_BASE_URL).pathname;

  return parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/docs\/(?:current|\d+)\//u, '').replace(/^\/+/, '');
}

/**
 * @description PostgreSQL URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
export function getPostgresPagePath(url: string): string {
  return getPostgresRelativePath(url).replace(/\.html$/u, '').replace(/^\/+|\/+$/gu, '') || 'reference';
}

/**
 * @description 规范化 PostgreSQL URL，去掉 hash/search 并固定到当前迁移版本。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
export function canonicalizePostgresUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/^\/docs\/current\//u, `/docs/${POSTGRES_VERSION}/`);

  if (parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}index.html`;
  }

  return parsed.toString();
}

/**
 * @description 判断 PostgreSQL URL 是否应该抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
export function shouldVisitPostgresUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(POSTGRES_BASE_URL);
  const relativePath = getPostgresRelativePath(url);

  return (
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(base.pathname) &&
    relativePath.endsWith('.html') &&
    !POSTGRES_SKIP_PATHS.has(relativePath) &&
    !POSTGRES_SKIP_PREFIXES.some((prefix) => relativePath.startsWith(prefix))
  );
}

/**
 * @description 只从原版 root/initial pages 发现 PostgreSQL 链接，避免子页面继续扩散。
 * @param context 链接发现上下文。
 * @returns 待抓取链接。
 */
export function discoverPostgresLinks(context: LinkDiscoveryContext): string[] {
  const relativePath = getPostgresRelativePath(context.url);

  if (!POSTGRES_START_PATHS.includes(relativePath)) {
    return [];
  }

  return collectScopedInternalLinks(context.$, context.doc, context.url, '#docContent a[href]');
}
