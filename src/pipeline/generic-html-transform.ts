import type {
  DocDefinition,
  PageTransformContext,
  TransformResult
} from '../domain/contracts.js';
import { createHtmlPipeline } from '../html-core/pipeline.js';
import { readText, removeNodes, stripAttributes } from '../html-core/dom.js';
import { toDocPathForDoc } from './path.js';

/**
 * @description 通用 HTML 转换器配置。
 */
export interface GenericHtmlTransformOptions {
  containerSelector: string;
  titleSelector?: string;
  removeSelectors?: string[];
  stripAttributes?: string[];
  defaultType?: string;
  descriptionSelector?: string;
  pathResolver?: (doc: DocDefinition, url: string) => string;
}

/**
 * @description 构建一个通用 HTML 页面转换器。
 * @param options 通用转换配置。
 * @returns 可直接挂到文档定义上的 transform 方法。
 */
export function createGenericHtmlTransform(options: GenericHtmlTransformOptions) {
  const pipeline = createHtmlPipeline([
    ({ $ }) => removeNodes($, options.removeSelectors),
    ({ $ }) => stripAttributes($, options.containerSelector, options.stripAttributes)
  ]);

  /**
   * @description 执行页面 HTML 到产物的转换。
   * @param context 页面转换上下文。
   * @returns 转换结果；若未找到容器则返回 null。
   */
  return async function transform(
    context: PageTransformContext
  ): Promise<TransformResult | null> {
    if (!context.$(options.containerSelector).length) {
      return null;
    }

    await pipeline({ $: context.$ });

    const container = context.$(options.containerSelector).first();
    const title =
      readText(context.$, options.titleSelector) ??
      container.find('h1').first().text().trim() ??
      context.doc.name;
    const description = readText(context.$, options.descriptionSelector);
    const path =
      options.pathResolver?.(context.doc, context.url) ??
      toDocPathForDoc(context.doc, context.url);

    return {
      page: {
        path,
        title,
        url: context.url,
        html: context.$.html(container) ?? '',
        entries: [
          {
            name: title,
            path,
            type: options.defaultType,
            description
          }
        ]
      }
    };
  };
}
