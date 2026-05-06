import type { CheerioAPI } from 'cheerio';

/**
 * @description 删除不需要的节点。
 * @param $ Cheerio 实例。
 * @param selectors 需要移除的选择器列表。
 */
export function removeNodes($: CheerioAPI, selectors: string[] | undefined): void {
  if (!selectors?.length) {
    return;
  }

  for (const selector of selectors) {
    $(selector).remove();
  }
}

/**
 * @description 移除指定范围内所有节点上的给定属性。
 * @param $ Cheerio 实例。
 * @param rootSelector 根节点选择器。
 * @param attributes 要移除的属性列表。
 */
export function stripAttributes(
  $: CheerioAPI,
  rootSelector: string,
  attributes: string[] | undefined
): void {
  if (!attributes?.length) {
    return;
  }

  $(rootSelector)
    .find('*')
    .addBack()
    .each((_index, element) => {
      const node = $(element);

      for (const attribute of attributes) {
        node.removeAttr(attribute);
      }
    });
}

/**
 * @description 解包匹配节点，保留其子节点内容。
 * @param $ Cheerio 实例。
 * @param selector 选择器。
 */
export function unwrapNodes($: CheerioAPI, selector: string): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    node.before(node.contents()).remove();
  });
}

/**
 * @description 清理 class 中匹配指定正则的 token，若最终为空则移除 class。
 * @param $ Cheerio 实例。
 * @param selector 选择器。
 * @param pattern 需要移除的 class token 正则。
 */
export function cleanupClassTokens(
  $: CheerioAPI,
  selector: string,
  pattern: RegExp
): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    const className = node.attr('class');

    if (!className) {
      return;
    }

    const nextClassName = className.replace(pattern, '').replace(/\s+/g, ' ').trim();

    if (!nextClassName) {
      node.removeAttr('class');
      return;
    }

    node.attr('class', nextClassName);
  });
}

/**
 * @description 从选择器读取并清理文本内容。
 * @param $ Cheerio 实例。
 * @param selector 文本选择器。
 * @returns 读取到的文本。
 */
export function readText($: CheerioAPI, selector: string | undefined): string | undefined {
  if (!selector) {
    return undefined;
  }

  const text = $(selector).first().text().trim();
  return text || undefined;
}
