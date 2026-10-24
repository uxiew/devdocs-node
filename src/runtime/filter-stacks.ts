import type {
  HtmlFilter,
  DocRunState,
  PageArtifact,
  PageTransformContext,
  RawPageContext,
  TextFilterContext
} from '../domain/contracts.js';
import {
  normalizeHtmlFilter,
  normalizeTextFilter
} from './filter-definitions.js';

/**
 * @description 顺序执行原始响应过滤。
 * @param context 原始页面上下文。
 * @returns 是否继续处理。
 */
export async function shouldProcessPage(
  context: RawPageContext
): Promise<boolean> {
  return context.doc.processResponse?.(context) ?? true;
}

/**
 * @description 执行预解析钩子，在 HTML 进入 DOM 解析前修改源码。
 * @param context 原始页面上下文。
 * @returns 预处理后的 HTML。
 */
export async function runPreParseHook(
  context: RawPageContext
): Promise<string> {
  return context.doc.preParse?.(context) ?? context.html;
}

/**
 * @description 顺序执行文档级 HTML filters。
 * @param context 页面转换上下文。
 * @param filters HTML filter 列表。
 */
export async function runDocHtmlFilters(
  context: PageTransformContext,
  filters: HtmlFilter[] = []
): Promise<void> {
  for (const [index, filter] of filters.entries()) {
    await normalizeHtmlFilter(filter, 'htmlFilter', index).handler(context);
  }
}

/**
 * @description 顺序执行文档级 text filters。
 * @param doc 文档定义。
 * @param url 当前页面地址。
 * @param html 原始页面 HTML。
 * @param page 已转换页面。
 * @returns 过滤后的输出 HTML。
 */
export async function runDocTextFilters(
  doc: RawPageContext['doc'],
  url: string,
  html: string,
  page: PageArtifact,
  runState?: DocRunState
): Promise<string> {
  let outputHtml = page.html;

  for (const [index, filter] of (doc.textFilters ?? []).entries()) {
    const result = await normalizeTextFilter(filter, 'textFilter', index).handler({
      doc,
      runState,
      url,
      html,
      page,
      outputHtml
    } satisfies TextFilterContext);

    if (typeof result === 'string') {
      outputHtml = result;
    }
  }

  return outputHtml;
}
