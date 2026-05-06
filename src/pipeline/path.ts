import type { DocDefinition } from '../domain/contracts.js';
import { getMatchingBaseUrl } from './base-urls.js';

/**
 * @description 确保路径具备尾部斜杠。
 * @param pathname 需要规范化的路径。
 * @returns 带尾斜杠的路径。
 */
function ensureTrailingSlash(pathname: string): string {
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

/**
 * @description 将页面 URL 转换为文档输出路径。
 * @param baseUrl 文档基准地址。
 * @param pageUrl 页面地址。
 * @returns 用于落盘的相对路径。
 */
export function toDocPath(baseUrl: string, pageUrl: string): string {
  const base = new URL(baseUrl);
  const page = new URL(pageUrl, base);
  const basePath = ensureTrailingSlash(base.pathname);

  let relativePath = page.pathname.startsWith(basePath)
    ? page.pathname.slice(basePath.length)
    : page.pathname.replace(/^\/+/, '');

  relativePath = relativePath
    .replace(/\/index\.html?$/i, '')
    .replace(/\.html?$/i, '')
    .replace(/^\/+|\/+$/g, '');

  return relativePath || 'index';
}

/**
 * @description 基于文档定义的全部 base URLs 推导页面输出路径。
 * 当文档包含多个 base URLs 时，会自动选择与当前页面最匹配的根地址。
 * @param doc 文档定义。
 * @param pageUrl 页面地址。
 * @returns 用于落盘的相对路径。
 */
export function toDocPathForDoc(doc: DocDefinition, pageUrl: string): string {
  return toDocPath(getMatchingBaseUrl(doc, pageUrl) ?? doc.baseUrl, pageUrl);
}
