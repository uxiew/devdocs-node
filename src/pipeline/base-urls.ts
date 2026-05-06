import type { DocDefinition } from '../domain/contracts.js';

/**
 * @description 为路径匹配统一补齐尾部斜杠。
 * @param pathname 原始路径。
 * @returns 规范化后的路径。
 */
function ensureTrailingSlash(pathname: string): string {
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

/**
 * @description 获取文档定义的所有 base URLs。
 * 会自动把 `baseUrl` 放在首位，并对重复项去重。
 * @param doc 文档定义。
 * @returns 规范化后的 base URL 列表。
 */
export function getDocBaseUrls(doc: DocDefinition): string[] {
  return [...new Set([doc.baseUrl, ...(doc.baseUrls ?? [])])];
}

/**
 * @description 判断目标 URL 是否位于某个 base URL 范围内。
 * 这里的“位于内部”遵循原版 DevDocs 的基本语义：
 * - origin 必须一致
 * - 路径必须等于 base path，或以 `base path + /` 开头
 * @param baseUrl 文档根地址。
 * @param targetUrl 待检查地址。
 * @returns 是否属于该 base URL。
 */
export function isUrlInsideBaseUrl(baseUrl: string, targetUrl: string): boolean {
  const base = new URL(baseUrl);
  const target = new URL(targetUrl, base);
  const basePath = ensureTrailingSlash(base.pathname);
  const bareBasePath = basePath.replace(/\/$/, '');

  return (
    base.origin === target.origin &&
    (target.pathname === bareBasePath || target.pathname.startsWith(basePath))
  );
}

/**
 * @description 为指定 URL 选择最合适的匹配 base URL。
 * 当存在多个 base URL 时，优先选择路径最长的那个，避免 `/docs/` 抢走 `/docs/api/` 的匹配。
 * @param doc 文档定义。
 * @param targetUrl 待匹配地址。
 * @returns 命中的 base URL；若不属于当前文档则返回 `undefined`。
 */
export function getMatchingBaseUrl(
  doc: DocDefinition,
  targetUrl: string
): string | undefined {
  const matched = getDocBaseUrls(doc).filter((baseUrl) =>
    isUrlInsideBaseUrl(baseUrl, targetUrl)
  );

  return matched.sort((left, right) => right.length - left.length)[0];
}
