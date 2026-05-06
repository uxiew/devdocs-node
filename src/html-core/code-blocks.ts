import type { CheerioAPI } from 'cheerio';

const SHIKI_LANGUAGE_REPLACE: Record<string, string> = {
  cmd: 'shell',
  sh: 'shell',
  tsx: 'typescript+html'
};

/**
 * @description 规范化 TypeScript 官网等 Shiki 输出里的语言标识。
 * 这里直接沿用原版 DevDocs 的语言映射，避免后续 Markdown fenced code block
 * 出现 `cmd` / `sh` / `tsx` 这类不稳定或不便消费的语言名。
 * @param language 原始语言标识。
 * @returns 规整后的语言标识。
 */
function normalizeShikiLanguage(language: string): string {
  return SHIKI_LANGUAGE_REPLACE[language] ?? language;
}

/**
 * @description 从 Shiki 代码块周边节点推导语言。
 * VitePress 等站点常把语言写在 `pre` 的父节点 class 上，例如 `language-ts`。
 * @param $ Cheerio 实例。
 * @param node 当前 `pre` 节点。
 * @param fallbackLanguage 回退语言。
 * @returns 规整后的语言标识。
 */
function resolveShikiLanguage(
  $: CheerioAPI,
  node: ReturnType<CheerioAPI>,
  fallbackLanguage: string
): string {
  const directLanguage = node.find('.language-id').first().text().trim();
  const parentLanguage =
    node.parent().attr('class')?.match(/language-([\w-]+)/)?.[1] ??
    node.attr('class')?.match(/language-([\w-]+)/)?.[1];

  return normalizeShikiLanguage(directLanguage || parentLanguage || fallbackLanguage);
}

/**
 * @description 将 Gatsby 高亮代码块规整为纯文本代码块。
 * @param $ Cheerio 实例。
 */
export function normalizeGatsbyCodeBlocks($: CheerioAPI): void {
  $('.gatsby-highlight > pre').each((_index, element) => {
    const node = $(element);
    const language = node.attr('class')?.match(/gatsby-code-(\w+)/)?.[1];
    let content = '';

    node.find('code')
      .contents()
      .each((_childIndex, child) => {
        const childNode = $(child);
        content += childNode.attr('class')?.includes('highlight-code-line')
          ? `${childNode.text()}\n`
          : childNode.text();
      });

    node.text(content);

    if (language) {
      node.attr('data-language', language);
    }

    node.removeAttr('class');
    node.parent().replaceWith(node);
  });
}

/**
 * @description 将 Docusaurus token-line 风格代码块规整为纯文本代码块。
 * @param $ Cheerio 实例。
 * @param selector 代码块选择器。
 */
export function normalizeTokenLineCodeBlocks(
  $: CheerioAPI,
  selector = 'pre'
): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    const language =
      node.attr('class')?.match(/language-(\w+)/)?.[1] ??
      node.find('code').attr('class')?.match(/language-(\w+)/)?.[1];
    const tokenLines = node.find('.token-line');

    if (tokenLines.length > 0) {
      const content = tokenLines
        .map((_tokenIndex, tokenElement) => $(tokenElement).text())
        .toArray()
        .join('\n');

      node.text(content);
    }

    if (language) {
      node.attr('data-language', language);
    }
  });
}

/**
 * @description 将 Shiki/TypeScript 官网风格代码块规整为纯文本代码块。
 * 这类代码块通常具有：
 * - `.language-id` 标识语言
 * - `.line` 按行包裹代码内容
 * - 大量内联 `style` 与嵌套 span
 * 迁移原版 DevDocs 时，需要先把这些展示型结构还原成稳定的文本内容。
 * @param $ Cheerio 实例。
 * @param selector 代码块选择器。
 * @param defaultLanguage 默认语言。
 */
export function normalizeShikiCodeBlocks(
  $: CheerioAPI,
  selector = 'pre',
  defaultLanguage = 'typescript'
): void {
  $(selector).each((_index, element) => {
    const node = $(element);
    const language = resolveShikiLanguage($, node, defaultLanguage);
    const lines = node.find('.line');

    node.find('.language-id').remove();

    if (lines.length > 0) {
      node.text(
        lines
          .map((_lineIndex, lineElement) => $(lineElement).text())
          .toArray()
          .join('\n')
      );
    } else {
      node.text(node.text());
    }

    node.attr('data-language', language);
    node.removeAttr('class');
    node.removeAttr('style');
  });
}
