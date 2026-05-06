import type {
  HtmlFilter,
  HtmlFilterHandler,
  NamedHtmlFilter,
  NamedTextFilter,
  TextFilter,
  TextFilterHandler
} from '../domain/contracts.js';

/**
 * @description 创建带名称的 HTML filter。
 * 这层包装用于把原版 DevDocs 里的命名 filter stack 语义带到 Node 版，
 * 便于调试、review 和后续复用。
 * @param name filter 名称。
 * @param handler filter 执行函数。
 * @returns 带名称的 HTML filter。
 */
export function createHtmlFilter(
  name: string,
  handler: HtmlFilterHandler
): NamedHtmlFilter {
  return { name, handler };
}

/**
 * @description 创建带名称的 text filter。
 * @param name filter 名称。
 * @param handler filter 执行函数。
 * @returns 带名称的 text filter。
 */
export function createTextFilter(
  name: string,
  handler: TextFilterHandler
): NamedTextFilter {
  return { name, handler };
}

/**
 * @description 判断 HTML filter 是否为显式命名形式。
 * @param filter 待判断 filter。
 * @returns 是否为带名称的 filter。
 */
export function isNamedHtmlFilter(filter: HtmlFilter): filter is NamedHtmlFilter {
  return typeof filter === 'object' && filter !== null && 'handler' in filter;
}

/**
 * @description 判断 text filter 是否为显式命名形式。
 * @param filter 待判断 filter。
 * @returns 是否为带名称的 filter。
 */
export function isNamedTextFilter(filter: TextFilter): filter is NamedTextFilter {
  return typeof filter === 'object' && filter !== null && 'handler' in filter;
}

/**
 * @description 规范化 HTML filter，统一拿到名称与执行函数。
 * 对直接传函数的旧写法仍保持兼容。
 * @param filter 原始 filter 定义。
 * @param fallbackName 缺省名。
 * @param index 当前序号。
 * @returns 规范化后的名称与执行函数。
 */
export function normalizeHtmlFilter(
  filter: HtmlFilter,
  fallbackName = 'htmlFilter',
  index = 0
): NamedHtmlFilter {
  if (isNamedHtmlFilter(filter)) {
    return filter;
  }

  return {
    name: filter.name?.trim() || `${fallbackName}#${index + 1}`,
    handler: filter
  };
}

/**
 * @description 规范化 text filter，统一拿到名称与执行函数。
 * 对直接传函数的旧写法仍保持兼容。
 * @param filter 原始 filter 定义。
 * @param fallbackName 缺省名。
 * @param index 当前序号。
 * @returns 规范化后的名称与执行函数。
 */
export function normalizeTextFilter(
  filter: TextFilter,
  fallbackName = 'textFilter',
  index = 0
): NamedTextFilter {
  if (isNamedTextFilter(filter)) {
    return filter;
  }

  return {
    name: filter.name?.trim() || `${fallbackName}#${index + 1}`,
    handler: filter
  };
}

