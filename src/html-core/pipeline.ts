import type { CheerioAPI } from 'cheerio';

/**
 * @description HTML 处理上下文。
 */
export interface HtmlProcessorContext {
  $: CheerioAPI;
}

/**
 * @description 单个 HTML 处理步骤。
 */
export type HtmlProcessor =
  | ((context: HtmlProcessorContext) => void)
  | ((context: HtmlProcessorContext) => Promise<void>);

/**
 * @description 顺序执行 HTML 处理步骤。
 * @param context HTML 处理上下文。
 * @param processors 处理步骤列表。
 */
export async function runHtmlProcessors(
  context: HtmlProcessorContext,
  processors: HtmlProcessor[]
): Promise<void> {
  for (const processor of processors) {
    await processor(context);
  }
}

/**
 * @description 创建可复用的 HTML 处理 pipeline。
 * @param processors 处理步骤列表。
 * @returns 可复用处理函数。
 */
export function createHtmlPipeline(processors: HtmlProcessor[]) {
  /**
   * @description 执行 HTML pipeline。
   * @param context HTML 处理上下文。
   */
  return async function run(context: HtmlProcessorContext): Promise<void> {
    await runHtmlProcessors(context, processors);
  };
}
