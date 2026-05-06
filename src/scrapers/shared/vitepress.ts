import type { PageTransformContext } from '../../domain/contracts.js';
import { normalizeShikiCodeBlocks } from '../../html-core/code-blocks.js';

/**
 * @description 清理 VitePress 标题文本中的锚点字符与零宽空白。
 * @param text 原始标题。
 * @returns 清理后的标题。
 */
export function sanitizeVitePressHeading(text: string): string {
  return text.replace(/\s*#\s*|\s*\u200B\s*/g, '').trim();
}

/**
 * @description 清理 VitePress 风格页面内容。
 * - 根页可直接替换为固定内容
 * - 其余页面统一规整 shiki 代码块、details、自定义块标题
 * @param context 页面转换上下文。
 * @param options 清理选项。
 * @returns 命中的内容容器。
 */
export function cleanVitePressContainer(
  context: PageTransformContext,
  options: {
    pagePath: string;
    rootPageHtml?: string;
    rootPagePath?: string;
    defaultLanguage?: string;
  }
) {
  const rootPagePath = options.rootPagePath ?? 'index';

  if (options.pagePath === rootPagePath && options.rootPageHtml) {
    context.$('main').first().html(options.rootPageHtml);
    return context.$('main').first();
  }

  const container = context.$('.VPDoc .content-container').first().length
    ? context.$('.VPDoc .content-container').first()
    : context.$('main').first();

  normalizeShikiCodeBlocks(context.$, '.VPDoc pre, main pre', options.defaultLanguage ?? 'javascript');

  container.find('.custom-block-title').each((_index, element) => {
    context.$(element).prop('tagName', 'strong');
  });

  container.find('details').each((_index, element) => {
    context.$(element).prop('tagName', 'div');
  });

  container.find('pre').each((_index, element) => {
    const node = context.$(element);
    node.text(node.text().trim());
  });

  return container;
}

