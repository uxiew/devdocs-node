import path from 'node:path';
import type { CheerioAPI } from 'cheerio';
import type { DocDefinition } from '../domain/contracts.js';
import { getMatchingBaseUrl } from '../pipeline/base-urls.js';
import { toDocPathForDoc } from '../pipeline/path.js';

/**
 * @description 判断链接是否需要被忽略。
 * @param href 原始链接。
 * @returns 是否忽略。
 */
function isIgnoredHref(href: string | undefined): boolean {
  return !href || href.startsWith('#') || href.startsWith('mailto:');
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

    const resolvedUrl = new URL(href!, currentUrl).toString();
    const canonicalUrl = doc.canonicalizeUrl?.(resolvedUrl) ?? resolvedUrl;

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
 */
export function rewriteInternalLinks(
  $: CheerioAPI,
  doc: DocDefinition,
  currentUrl: string,
  selector = 'a[href]'
): void {
  const currentPagePath = toDocPathForDoc(doc, currentUrl);

  $(selector).each((_index, element) => {
    const node = $(element);
    const href = node.attr('href');

    if (isIgnoredHref(href)) {
      return;
    }

    const resolvedUrl = new URL(href!, currentUrl);
    const hash = resolvedUrl.hash;
    const canonicalUrl = doc.canonicalizeUrl?.(resolvedUrl.toString()) ?? resolvedUrl.toString();

    if (!getMatchingBaseUrl(doc, canonicalUrl)) {
      return;
    }

    const targetPath = `${toDocPathForDoc(doc, canonicalUrl)}.html`;
    const relativePath =
      path.posix.relative(path.posix.dirname(`${currentPagePath}.html`), targetPath) ||
      path.posix.basename(targetPath);

    node.attr('href', `${relativePath}${hash}`);
  });
}
