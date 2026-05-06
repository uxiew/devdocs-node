import type { HtmlFilter } from '../domain/contracts.js';
import {
  cleanupClassTokens,
  removeNodes,
  stripAttributes,
  unwrapNodes
} from '../html-core/dom.js';
import { replaceIframesWithLinks } from '../html-core/structure.js';
import { createHtmlFilter } from './filter-definitions.js';

/**
 * @description 创建基于选择器批量删除节点的命名 HTML filter。
 * 这类逻辑在多个文档 scraper 中都很常见，例如移除：
 * - anchor/edit links
 * - 导航尾部
 * - 展示型 wrapper
 * @param selectors 需要移除的选择器列表。
 * @param name filter 名称。
 * @returns 可复用的命名 HTML filter。
 */
export function createRemoveNodesFilter(
  selectors: string[],
  name = 'removeNodes'
): HtmlFilter {
  return createHtmlFilter(name, ({ $ }) => {
    removeNodes($, selectors);
  });
}

/**
 * @description 创建批量移除属性的命名 HTML filter。
 * 常用于去掉 `class/style/target/rel` 等展示或运行时属性。
 * @param rootSelector 根节点选择器。
 * @param attributes 需要移除的属性名列表。
 * @param name filter 名称。
 * @returns 可复用的命名 HTML filter。
 */
export function createStripAttributesFilter(
  rootSelector: string,
  attributes: string[],
  name = 'stripAttributes'
): HtmlFilter {
  return createHtmlFilter(name, ({ $ }) => {
    stripAttributes($, rootSelector, attributes);
  });
}

/**
 * @description 创建仅对匹配节点自身移除属性的命名 HTML filter。
 * 这和 `stripAttributes` 的区别是：
 * - `stripAttributes` 会作用于根节点及其整个子树
 * - 这里仅作用于选择器命中的节点本身
 * 更适合处理 `img` / `a` / `pre` 这类局部节点属性清理。
 * @param selector 目标选择器。
 * @param attributes 需要移除的属性名列表。
 * @param name filter 名称。
 * @returns 可复用的命名 HTML filter。
 */
export function createRemoveAttributesFilter(
  selector: string,
  attributes: string[],
  name = 'removeAttributes'
): HtmlFilter {
  return createHtmlFilter(name, ({ $ }) => {
    if (!attributes.length) {
      return;
    }

    $(selector).each((_index, element) => {
      const node = $(element);

      for (const attribute of attributes) {
        node.removeAttr(attribute);
      }
    });
  });
}

/**
 * @description 创建解包节点的命名 HTML filter。
 * 适合移除展示型 wrapper，但保留其子内容。
 * @param selector 需要解包的选择器。
 * @param name filter 名称。
 * @returns 可复用的命名 HTML filter。
 */
export function createUnwrapNodesFilter(
  selector: string,
  name = 'unwrapNodes'
): HtmlFilter {
  return createHtmlFilter(name, ({ $ }) => {
    unwrapNodes($, selector);
  });
}

/**
 * @description 创建 class token 清理的命名 HTML filter。
 * 适合去掉形如 `css-xxxxx` 的运行时 class token，同时保留其他稳定 class。
 * @param selector 目标选择器。
 * @param pattern 需要删除的 class token 正则。
 * @param name filter 名称。
 * @returns 可复用的命名 HTML filter。
 */
export function createCleanupClassTokensFilter(
  selector: string,
  pattern: RegExp,
  name = 'cleanupClassTokens'
): HtmlFilter {
  return createHtmlFilter(name, ({ $ }) => {
    cleanupClassTokens($, selector, pattern);
  });
}

/**
 * @description 创建将 iframe 替换为可读链接的命名 HTML filter。
 * 适合保留交互示例入口，但避免离线产物中残留无法使用的嵌入内容。
 * @param selector iframe 选择器。
 * @param linkText 替换后的链接文本。
 * @param className 替换后的 class 名。
 * @param name filter 名称。
 * @returns 可复用的命名 HTML filter。
 */
export function createReplaceIframesWithLinksFilter(
  selector = 'iframe',
  linkText = 'View example',
  className = 'interactive-examples-link',
  name = 'replaceIframesWithLinks'
): HtmlFilter {
  return createHtmlFilter(name, ({ $ }) => {
    replaceIframesWithLinks($, selector, linkText, className);
  });
}
