import type {
  DebugDiscoveredLink,
  DocDefinition,
  LinkDiscoveryContext
} from '../domain/contracts.js';
import { getMatchingBaseUrl } from '../pipeline/base-urls.js';

/**
 * @description 默认链接发现流程可返回的分类结果。
 * 与 debug page 的扩展类型相比，这里不会出现 `filtered`，
 * 因为默认流程不会执行文档自定义 discoverLinks。
 */
export interface DefaultDiscoveredLink
  extends Omit<DebugDiscoveredLink, 'reason'> {
  reason:
    | 'accepted'
    | 'external'
    | 'invalid'
    | 'shouldVisit'
    | 'duplicatePage';
}

/**
 * @description 对文档内部 URL 执行统一规范化。
 * 优先走文档自定义规则；否则退回到 WHATWG URL 标准化结果。
 * @param doc 文档定义。
 * @param url 原始地址。
 * @returns 规范化后的绝对 URL。
 */
export function canonicalizeDocUrl(doc: DocDefinition, url: string): string {
  return doc.canonicalizeUrl?.(url) ?? new URL(url).toString();
}

/**
 * @description 判断 URL 是否属于当前文档。
 * 对多 base URLs 文档，会自动选择是否命中任一根地址。
 * @param doc 文档定义。
 * @param url 待检查地址。
 * @returns 是否为内部链接。
 */
export function isDocInternalUrl(doc: DocDefinition, url: string): boolean {
  return getMatchingBaseUrl(doc, canonicalizeDocUrl(doc, url)) !== undefined;
}

/**
 * @description 执行默认内部链接发现逻辑。
 * 如果文档定义提供了自定义 `discoverLinks`，则直接委托给它。
 * @param context 链接发现上下文。
 * @returns 去重后的可抓取链接列表。
 */
export async function discoverDocLinks(
  context: LinkDiscoveryContext
): Promise<string[]> {
  if (context.doc.discoverLinks) {
    return context.doc.discoverLinks(context);
  }

  return classifyDefaultDiscoveredLinks(context)
    .filter((link) => link.reason === 'accepted')
    .map((link) => link.canonicalUrl!);
}

/**
 * @description 对默认链接发现流程做逐条判定，生成可观测的分类结果。
 * 这套规则同时供：
 * - full crawl 的 queue skip 观测
 * - debug page 的链接判定输出
 * 共享，避免两套链接分类逻辑后续发生偏差。
 * 这里会尽量保留“为何未入队”的原因，例如：
 * - external：不属于当前文档
 * - invalid：无法解析成合法 URL
 * - shouldVisit：命中文档但被 shouldVisit 拒绝
 * - duplicatePage：同一页面内出现了重复 canonical URL
 * @param context 链接发现上下文。
 * @returns 每个链接的判定结果。
 */
export function classifyDefaultDiscoveredLinks(
  context: LinkDiscoveryContext
): DefaultDiscoveredLink[] {
  const discoveredLinks: DefaultDiscoveredLink[] = [];
  const seenCanonicalUrls = new Set<string>();

  context.$('a[href]').each((_index, element) => {
    const href = context.$(element).attr('href');

    if (!href || href.startsWith('#') || href.startsWith('mailto:')) {
      return;
    }

    let resolvedUrl: string;

    try {
      resolvedUrl = new URL(href, context.url).toString();
    } catch {
      discoveredLinks.push({
        href,
        resolvedUrl: href,
        accepted: false,
        reason: 'invalid'
      });
      return;
    }

    if (!isDocInternalUrl(context.doc, resolvedUrl)) {
      discoveredLinks.push({
        href,
        resolvedUrl,
        accepted: false,
        reason: 'external'
      });
      return;
    }

    const canonicalUrl = canonicalizeDocUrl(context.doc, resolvedUrl);

    if (seenCanonicalUrls.has(canonicalUrl)) {
      discoveredLinks.push({
        href,
        resolvedUrl,
        canonicalUrl,
        accepted: false,
        reason: 'duplicatePage'
      });
      return;
    }

    seenCanonicalUrls.add(canonicalUrl);

    if (!shouldVisitDocUrl(context.doc, canonicalUrl, context.url)) {
      discoveredLinks.push({
        href,
        resolvedUrl,
        canonicalUrl,
        accepted: false,
        reason: 'shouldVisit'
      });
      return;
    }

    discoveredLinks.push({
      href,
      resolvedUrl,
      canonicalUrl,
      accepted: true,
      reason: 'accepted'
    });
  });

  return discoveredLinks;
}

/**
 * @description 判断 URL 是否允许进入抓取队列。
 * @param doc 文档定义。
 * @param url 待检查地址。
 * @param referrer 来源页面地址。
 * @returns 是否允许抓取。
 */
export function shouldVisitDocUrl(
  doc: DocDefinition,
  url: string,
  referrer?: string
): boolean {
  if (!isDocInternalUrl(doc, url)) {
    return false;
  }

  return doc.shouldVisit?.(url, referrer) ?? true;
}
