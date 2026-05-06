import type { Cheerio, CheerioAPI } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { SearchEntry } from '../domain/contracts.js';

/**
 * @description 在多个选择器中返回第一个命中的内容容器。
 * @param $ Cheerio 实例。
 * @param selectors 选择器列表。
 * @returns 命中的第一个节点；若未命中则返回空选择结果。
 */
export function getFirstMatchedContainer(
  $: CheerioAPI,
  selectors: string[]
): Cheerio<AnyNode> {
  for (const selector of selectors) {
    const node = $(selector).first();

    if (node.length) {
      return node;
    }
  }

  return $.root().find('__missing__').first();
}

/**
 * @description 设置容器内首个 H1 文本，常用于根页标题统一。
 * @param container 内容容器。
 * @param text 标题文本。
 */
export function setRootHeadingText(container: Cheerio<AnyNode>, text: string): void {
  container.find('h1').first().text(text);
}

/**
 * @description 将 iframe 替换为可阅读的链接占位节点。
 * @param $ Cheerio 实例。
 * @param selector iframe 选择器。
 * @param linkText 替换后的链接文本。
 * @param className 替换后的 class。
 */
export function replaceIframesWithLinks(
  $: CheerioAPI,
  selector = 'iframe',
  linkText = 'View example',
  className = 'interactive-examples-link'
): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    const src = node.attr('src');

    if (!src) {
      node.remove();
      return;
    }

    node.replaceWith(`<a class="${className}" href="${src}">${linkText}</a>`);
  });
}

/**
 * @description 提取标题节点为附加索引项。
 * @param $ Cheerio 实例。
 * @param selector 标题选择器。
 * @param pagePath 页面路径。
 * @param type 索引类型。
 * @param options 提取选项。
 * @returns 附加索引项。
 */
export function extractHeadingSections(
  $: CheerioAPI,
  selector: string,
    pagePath: string,
    type: string,
  options?: {
    filter?: (node: Cheerio<AnyNode>, index: number) => boolean;
    idResolver?: (node: Cheerio<AnyNode>) => string | undefined;
    nameResolver?: (node: Cheerio<AnyNode>) => string;
  }
): SearchEntry[] {
  const entries: SearchEntry[] = [];

  $(selector).each((index, element) => {
    const node = $(element);

    if (options?.filter && !options.filter(node, index)) {
      return;
    }

    const name = options?.nameResolver?.(node) ?? node.text().trim();
    const id =
      options?.idResolver?.(node) ??
      node.attr('id') ??
      node.parent().attr('id') ??
      node.parents('[id]').first().attr('id');

    if (!name || !id) {
      return;
    }

    entries.push({
      name,
      path: `${pagePath}#${id}`,
      type
    });
  });

  return entries;
}
