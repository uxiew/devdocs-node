import path from 'node:path';
import type { CheerioAPI } from 'cheerio';
import type { DocDefinition } from '../domain/contracts.js';
import { getMatchingBaseUrl } from '../pipeline/base-urls.js';
import { toDocPathForDoc } from '../pipeline/path.js';

/**
 * @description 内部链接重写时使用的输出路径解析函数。
 */
export type InternalLinkPathResolver = (doc: DocDefinition, url: string) => string;

/**
 * @description 内部链接重写选项。
 */
export interface InternalLinkRewriteOptions {
  /**
   * @description 自定义 URL 到输出路径的解析逻辑，用于 API 根页映射等复杂文档。
   */
  pathResolver?: InternalLinkPathResolver;
}

/**
 * @description 判断链接是否需要被忽略。
 * @param href 原始链接。
 * @returns 是否忽略。
 */
function isIgnoredHref(href: string | undefined): boolean {
  return !href || href.startsWith('#') || href.startsWith('mailto:');
}

/**
 * @description 安全解析链接，跳过站点里偶见的占位或残缺 href。
 * @param href 原始链接。
 * @param currentUrl 当前页面 URL。
 * @returns 可解析 URL，解析失败返回 null。
 */
function resolveHrefUrl(href: string, currentUrl: string): URL | null {
  try {
    return new URL(href, currentUrl);
  } catch {
    return null;
  }
}

/**
 * @description 收集当前文档作用域内的内部链接。
 * @param $ Cheerio 实例。
 * @param doc 文档定义。
 * @param currentUrl 当前页面地址。
 * @param selector 链接选择器。
 * @returns 去重后的内部链接列表。
 */
export function collectScopedInternalLinks(
  $: CheerioAPI,
  doc: DocDefinition,
  currentUrl: string,
  selector = 'a[href]'
): string[] {
  const links = new Set<string>();

  $(selector).each((_index, element) => {
    const href = $(element).attr('href');

    if (isIgnoredHref(href)) {
      return;
    }

    const resolvedUrl = resolveHrefUrl(href!, currentUrl);

    if (!resolvedUrl) {
      return;
    }

    let canonicalUrl: string;
    try {
      canonicalUrl = doc.canonicalizeUrl?.(resolvedUrl.toString()) ?? resolvedUrl.toString();
    } catch {
      return;
    }

    if (!getMatchingBaseUrl(doc, canonicalUrl)) {
      return;
    }

    if (doc.shouldVisit && !doc.shouldVisit(canonicalUrl, currentUrl)) {
      return;
    }

    links.add(canonicalUrl);
  });

  return [...links];
}

/**
 * @description 将内部文档链接改写为本地产物相对路径。
 * @param $ Cheerio 实例。
 * @param doc 文档定义。
 * @param currentUrl 当前页面地址。
 * @param selector 链接选择器。
 * @param options 重写选项。
 */
export function rewriteInternalLinks(
  $: CheerioAPI,
  doc: DocDefinition,
  currentUrl: string,
  selector = 'a[href]',
  options: InternalLinkRewriteOptions = {}
): void {
  const resolvePath = options.pathResolver ?? toDocPathForDoc;
  const currentPagePath = resolvePath(doc, currentUrl);

  $(selector).each((_index, element) => {
    const node = $(element);
    const href = node.attr('href');

    if (isIgnoredHref(href)) {
      return;
    }

    const resolvedUrl = resolveHrefUrl(href!, currentUrl);

    if (!resolvedUrl) {
      return;
    }

    const hash = resolvedUrl.hash;
    let canonicalUrl: string;
    try {
      canonicalUrl = doc.canonicalizeUrl?.(resolvedUrl.toString()) ?? resolvedUrl.toString();
    } catch {
      return;
    }

    if (!getMatchingBaseUrl(doc, canonicalUrl)) {
      return;
    }

    const currentPath = `${currentPagePath}.html`;
    const targetPath = `${resolvePath(doc, canonicalUrl)}.html`;

    if (targetPath === currentPath && hash) {
      node.attr('href', hash);
      return;
    }

    const relativePath =
      path.posix.relative(path.posix.dirname(currentPath), targetPath) ||
      path.posix.basename(targetPath);

    node.attr('href', `${relativePath}${hash}`);
  });
}
