import type { CheerioAPI } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';

const CALLOUT_KINDS = ['note', 'tip', 'warning', 'caution', 'important', 'info'] as const;

/**
 * @description 将文本转为稳定的 slug，可用于 heading id。
 * @param text 原始文本。
 * @returns 规范化 slug。
 */
export function slugifyHeadingText(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * @description 为容器内缺失 id 的 heading 自动补齐稳定 id。
 * @param $ Cheerio 实例。
 * @param rootSelector 根容器选择器。
 */
export function ensureHeadingIds($: CheerioAPI, rootSelector: string): void {
  const usedIds = new Set<string>();
  const idSelector = createScopedSelector(rootSelector, '[id]');
  const headingSelector = createScopedSelector(rootSelector, 'h1, h2, h3, h4, h5, h6');

  $(idSelector).each((_index, element) => {
    const id = $(element).attr('id');

    if (id) {
      usedIds.add(id);
    }
  });

  $(headingSelector).each(
    (_index, element) => {
      const node = $(element);

      if (node.attr('id')) {
        return;
      }

      const baseId = slugifyHeadingText(node.text()) || 'section';
      let nextId = baseId;
      let counter = 2;

      while (usedIds.has(nextId)) {
        nextId = `${baseId}-${counter}`;
        counter += 1;
      }

      node.attr('id', nextId);
      usedIds.add(nextId);
    }
  );
}

/**
 * @description 规范 heading 层级，避免从 h2 直接跳到 h5 等情况。
 * @param $ Cheerio 实例。
 * @param rootSelector 根容器选择器。
 */
export function normalizeHeadingHierarchy($: CheerioAPI, rootSelector: string): void {
  let previousLevel = 1;
  const headingSelector = createScopedSelector(rootSelector, 'h1, h2, h3, h4, h5, h6');

  $(headingSelector).each(
    (_index, element) => {
      if (!isElementNode(element)) {
        return;
      }

      const currentLevel = Number(element.tagName.slice(1));

      if (Number.isNaN(currentLevel)) {
        return;
      }

      const targetLevel =
        currentLevel > previousLevel + 1 ? previousLevel + 1 : currentLevel;

      if (targetLevel !== currentLevel) {
        replaceTag($, element, `h${targetLevel}`);
      }

      previousLevel = targetLevel;
    }
  );
}

/**
 * @description 为 admonition / note / warning 等提示块补齐统一语义属性。
 * @param $ Cheerio 实例。
 * @param selector 需要识别的块选择器。
 */
export function normalizeAdmonitions(
  $: CheerioAPI,
  selector = '.admonition, .notecard, [class*="admonition"], [class*="notecard"], [class*="callout"]'
): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    const className = node.attr('class') ?? '';
    const dataTheme = node.attr('data-theme') ?? '';
    const titleNode = node.find('.admonition-heading, .notecard-title, strong').first();
    const titleText = titleNode.text().trim();
    const detectedKind =
      detectCalloutKind([className, dataTheme, titleText].join(' ')) ?? 'note';

    node.attr('data-callout', detectedKind);

    if (titleText) {
      node.attr('data-callout-title', titleText);
    }
  });
}

/**
 * @description 为表格标注稳定语义属性，方便 Markdown 转换。
 * @param $ Cheerio 实例。
 * @param selector 表格选择器。
 */
export function annotateTables($: CheerioAPI, selector = 'table'): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    const rowCount = node.find('tr').length;
    const columnCount =
      node.find('tr').first().children('th, td').length ||
      node.find('thead tr').first().children('th, td').length;

    node.attr('data-block-type', 'table');
    node.attr('data-row-count', String(rowCount));
    node.attr('data-column-count', String(columnCount));

    if (node.find('thead').length) {
      node.attr('data-has-thead', 'true');
    }
  });
}

/**
 * @description 为列表标注稳定语义属性，方便 Markdown 转换。
 * @param $ Cheerio 实例。
 * @param selector 列表选择器。
 */
export function annotateLists($: CheerioAPI, selector = 'ul, ol'): void {
  $(selector).each((_index, element) => {
    if (!isElementNode(element)) {
      return;
    }

    const node = $(element);
    const tagName = element.tagName.toLowerCase();

    node.attr('data-block-type', 'list');
    node.attr('data-list-kind', tagName === 'ol' ? 'ordered' : 'unordered');
    node.attr('data-item-count', String(node.children('li').length));
  });
}

/**
 * @description 根据文本推导提示块类型。
 * @param text 原始文本。
 * @returns 提示块类型。
 */
function detectCalloutKind(
  text: string
): (typeof CALLOUT_KINDS)[number] | undefined {
  const normalized = text.toLowerCase();
  return CALLOUT_KINDS.find((kind) =>
    new RegExp(`(^|[^a-z])${kind}([^a-z]|$)`, 'i').test(normalized)
  );
}

/**
 * @description 在不丢失属性与子节点的情况下替换标签名。
 * @param $ Cheerio 实例。
 * @param element 原始元素。
 * @param nextTagName 目标标签名。
 */
function replaceTag(
  $: CheerioAPI,
  element: Element,
  nextTagName: string
): void {
  const node = $(element);
  const replacement = $(`<${nextTagName}></${nextTagName}>`);

  for (const [name, value] of Object.entries(element.attribs ?? {})) {
    replacement.attr(name, value);
  }

  replacement.append(node.contents());
  node.replaceWith(replacement);
}

/**
 * @description 组合支持多根选择器的后代选择器。
 * @param rootSelector 根选择器。
 * @param descendantSelector 后代选择器。
 * @returns 组合后的选择器。
 */
function createScopedSelector(
  rootSelector: string,
  descendantSelector: string
): string {
  return rootSelector
    .split(',')
    .map((selector) => selector.trim())
    .filter(Boolean)
    .map((selector) => `${selector} ${descendantSelector}`)
    .join(', ');
}

/**
 * @description 判断节点是否为元素节点。
 * @param node 待判断节点。
 * @returns 是否为元素。
 */
function isElementNode(node: AnyNode): node is Element {
  return 'tagName' in node;
}
