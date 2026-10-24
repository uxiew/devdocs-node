import { load } from 'cheerio';
import type {
  ArtifactWriter,
  DebugDiscoveredLink,
  DebugHookExecution,
  DebugPageReport,
  DocDefinition,
  DocRunState,
  Fetcher,
  StructuredContentOptions
} from '../domain/contracts.js';
import { getMatchingBaseUrl, getDocBaseUrls } from '../pipeline/base-urls.js';
import { writePageOutputArtifacts } from './page-output.js';
import {
  normalizeHtmlFilter,
  normalizeTextFilter
} from './filter-definitions.js';
import {
  runPreParseHook,
  shouldProcessPage
} from './filter-stacks.js';
import {
  classifyDefaultDiscoveredLinks,
  canonicalizeDocUrl,
  discoverDocLinks,
  isDocInternalUrl,
  shouldVisitDocUrl
} from './crawl-support.js';

/**
 * @description 单页调试参数。
 */
export interface DebugPageOptions {
  doc: DocDefinition;
  fetcher: Fetcher;
  writer: ArtifactWriter;
  target?: string;
  structured?: StructuredContentOptions;
}

/**
 * @description 将 CLI 传入的单页目标解析为绝对 URL。
 * - 传完整 URL 时直接使用
 * - 传绝对路径时，优先尝试命中任一 baseUrl 所在 origin
 * - 传相对路径时，默认相对 `doc.baseUrl`
 * @param doc 文档定义。
 * @param target CLI 传入的 path / URL。
 * @returns 最终请求地址。
 */
export function resolveDebugPageUrl(doc: DocDefinition, target?: string): string {
  if (!target) {
    return canonicalizeDocUrl(doc, doc.startUrls[0] ?? doc.baseUrl);
  }

  if (/^https?:\/\//i.test(target)) {
    return canonicalizeDocUrl(doc, target);
  }

  if (target.startsWith('/')) {
    for (const baseUrl of getDocBaseUrls(doc)) {
      const candidate = new URL(target, new URL(baseUrl).origin).toString();

      if (getMatchingBaseUrl(doc, candidate)) {
        return canonicalizeDocUrl(doc, candidate);
      }
    }
  }

  return canonicalizeDocUrl(doc, new URL(target, doc.baseUrl).toString());
}

/**
 * @description 以调试模式构建单页，不触发全量索引生成。
 * 这个入口对应原版 `docs:page` 的职责：
 * - 只处理一个页面
 * - 仍然执行响应钩子 / filter stacks / transform
 * - 回传结构化调试信息，便于定位链接发现和过滤链问题
 * @param options 调试参数。
 * @returns 单页调试报告。
 */
export async function debugPage(options: DebugPageOptions): Promise<DebugPageReport> {
  const startedAt = new Date().toISOString();
  const runState: DocRunState = new Map();
  const requestedTarget = options.target ?? '';
  const url = resolveDebugPageUrl(options.doc, options.target);
  const filterExecutions: DebugHookExecution[] = [];
  const outputPaths: string[] = [];

  const fetchedHtml = await options.fetcher.fetchText(url);
  const shouldProcess = await shouldProcessPage({
    doc: options.doc,
    runState,
    url,
    html: fetchedHtml
  });

  filterExecutions.push({
    stage: 'processResponse',
    name: options.doc.processResponse?.name?.trim() || 'processResponse',
    skipped: !shouldProcess,
    detail: shouldProcess ? 'accepted' : 'processResponse returned false'
  });

  if (!shouldProcess) {
    return {
      docId: options.doc.id,
      requestedTarget,
      url,
      matchedBaseUrl: getMatchingBaseUrl(options.doc, url),
      startedAt,
      finishedAt: new Date().toISOString(),
      skipped: true,
      skipReason: 'processResponse returned false',
      filterExecutions,
      discoveredLinks: [],
      outputPaths
    };
  }

  const preParsedHtml = await runPreParseHook({
    doc: options.doc,
    runState,
    url,
    html: fetchedHtml
  });

  filterExecutions.push({
    stage: 'preParse',
    name: options.doc.preParse?.name?.trim() || 'preParse',
    changed: preParsedHtml !== fetchedHtml
  });

  const transform$ = load(preParsedHtml);
  const discovery$ = load(preParsedHtml);

  for (const [index, filter] of (options.doc.htmlFilters ?? []).entries()) {
    const normalizedFilter = normalizeHtmlFilter(filter, 'htmlFilter', index);
    const before = transform$.html();
    await normalizedFilter.handler({
      doc: options.doc,
      runState,
      url,
      html: preParsedHtml,
      $: transform$
    });
    filterExecutions.push({
      stage: 'htmlFilter',
      name: normalizedFilter.name,
      changed: transform$.html() !== before
    });
  }

  let discoveredLinks: DebugDiscoveredLink[];

  if (!options.doc.discoverLinks) {
    discoveredLinks = classifyDefaultDiscoveredLinks({
      doc: options.doc,
      runState,
      url,
      html: preParsedHtml,
      $: discovery$
    });
  } else {
    const rawDiscoveredLinks = new Set<string>();

    discovery$('a[href]').each((_index, element) => {
      const href = discovery$(element).attr('href');

      if (!href || href.startsWith('#') || href.startsWith('mailto:')) {
        return;
      }

      rawDiscoveredLinks.add(href);
    });

    const acceptedLinks = new Set(
      await discoverDocLinks({
        doc: options.doc,
        runState,
        url,
        html: preParsedHtml,
        $: discovery$
      })
    );
    const seenCanonicalUrls = new Set<string>();
    discoveredLinks = [];

    for (const href of rawDiscoveredLinks) {
      let resolvedUrl: string;

      try {
        resolvedUrl = new URL(href, url).toString();
      } catch {
        discoveredLinks.push({
          href,
          resolvedUrl: href,
          accepted: false,
          reason: 'invalid'
        });
        continue;
      }

      const isInternal = isDocInternalUrl(options.doc, resolvedUrl);
      const canonicalUrl = isInternal
        ? canonicalizeDocUrl(options.doc, resolvedUrl)
        : undefined;

      if (!isInternal) {
        discoveredLinks.push({
          href,
          resolvedUrl,
          accepted: false,
          reason: 'external'
        });
        continue;
      }

      if (!acceptedLinks.has(canonicalUrl!)) {
        discoveredLinks.push({
          href,
          resolvedUrl,
          canonicalUrl,
          accepted: false,
          reason: 'filtered'
        });
        continue;
      }

      if (seenCanonicalUrls.has(canonicalUrl!)) {
        discoveredLinks.push({
          href,
          resolvedUrl,
          canonicalUrl,
          accepted: false,
          reason: 'duplicatePage'
        });
        continue;
      }

      const accepted = shouldVisitDocUrl(options.doc, canonicalUrl!, url);

      seenCanonicalUrls.add(canonicalUrl!);
      discoveredLinks.push({
        href,
        resolvedUrl,
        canonicalUrl,
        accepted,
        reason: accepted ? 'accepted' : 'shouldVisit'
      });
    }
  }

  const transformed = await options.doc.transform({
    doc: options.doc,
    runState,
    url,
    html: preParsedHtml,
    $: transform$
  });

  if (!transformed) {
    return {
      docId: options.doc.id,
      requestedTarget,
      url,
      matchedBaseUrl: getMatchingBaseUrl(options.doc, url),
      startedAt,
      finishedAt: new Date().toISOString(),
      skipped: true,
      skipReason: 'transform returned null',
      filterExecutions,
      discoveredLinks,
      outputPaths
    };
  }

  let page = transformed.page;

  for (const [index, filter] of (options.doc.textFilters ?? []).entries()) {
    const normalizedFilter = normalizeTextFilter(filter, 'textFilter', index);
    const nextHtml = await normalizedFilter.handler({
      doc: options.doc,
      runState,
      url,
      html: preParsedHtml,
      page,
      outputHtml: page.html
    });
    const outputHtml = typeof nextHtml === 'string' ? nextHtml : page.html;

    filterExecutions.push({
      stage: 'textFilter',
      name: normalizedFilter.name,
      changed: outputHtml !== page.html
    });
    page = {
      ...page,
      html: outputHtml
    };
  }

  const written = await writePageOutputArtifacts(
    options.writer,
    options.doc.id,
    page,
    options.structured
  );

  outputPaths.push(...written.outputPaths);

  return {
    docId: options.doc.id,
    requestedTarget,
    url,
    matchedBaseUrl: getMatchingBaseUrl(options.doc, url),
    startedAt,
    finishedAt: new Date().toISOString(),
    skipped: false,
    filterExecutions,
    discoveredLinks,
    page: {
      path: page.path,
      title: page.title,
      url: page.url,
      entryCount: page.entries.length
    },
    outputPaths
  };
}
