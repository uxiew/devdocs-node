/**
 * @description Markdown 渲染选项。
 */
export interface SimpleMarkdownOptions {
  killLinks?: boolean;
  downgradeH3?: boolean;
}

/**
 * @description HTML 转义，避免把 Markdown 文本误解释为标签。
 * @param value 原始文本。
 * @returns 已转义文本。
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

/**
 * @description 为 Markdown 标题生成稳定锚点。
 * @param value 标题文本。
 * @returns 锚点 ID。
 */
function slugifyHeading(value: string): string {
  return value
    .toLowerCase()
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
}

/**
 * @description 渲染 Markdown 行内语法，只保留当前 scraper 需要的最小集合。
 * @param value Markdown 文本。
 * @param options 渲染选项。
 * @returns HTML 片段。
 */
function renderInlineMarkdown(value: string, options: SimpleMarkdownOptions): string {
  const escaped = escapeHtml(value)
    .replace(/`([^`]+)`/gu, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/gu, '<strong>$1</strong>');

  if (options.killLinks) {
    return escaped.replace(/\[([^\]]+)\]\([^)]+\)/gu, '<span>$1</span>');
  }

  return escaped.replace(/\[([^\]]+)\]\(([^)]+)\)/gu, '<a href="$2">$1</a>');
}

/**
 * @description 关闭当前段落。
 * @param blocks HTML 块。
 * @param paragraph 当前段落行。
 * @param options 渲染选项。
 */
function flushParagraph(
  blocks: string[],
  paragraph: string[],
  options: SimpleMarkdownOptions
): void {
  if (!paragraph.length) {
    return;
  }

  blocks.push(`<p>${renderInlineMarkdown(paragraph.join(' '), options)}</p>`);
  paragraph.length = 0;
}

/**
 * @description 把简单 Markdown 渲染成 HTML。
 * 该函数只覆盖 DevDocs file scraper 迁移所需的标题、段落、列表和 fenced code。
 * @param markdown Markdown 文本。
 * @param options 渲染选项。
 * @returns HTML 文本。
 */
export function renderSimpleMarkdown(
  markdown: string,
  options: SimpleMarkdownOptions = {}
): string {
  const blocks: string[] = [];
  const paragraph: string[] = [];
  const listItems: string[] = [];
  let codeLanguage: string | undefined;
  let codeLines: string[] = [];

  /**
   * @description 关闭当前列表。
   */
  function flushList(): void {
    if (!listItems.length) {
      return;
    }

    blocks.push(`<ul>${listItems.map((item) => `<li>${item}</li>`).join('')}</ul>`);
    listItems.length = 0;
  }

  for (const rawLine of markdown.replace(/\r\n?/gu, '\n').split('\n')) {
    const fence = rawLine.match(/^```([\w-]*)\s*$/u);

    if (fence && codeLanguage === undefined) {
      flushParagraph(blocks, paragraph, options);
      flushList();
      codeLanguage = fence[1] || '';
      codeLines = [];
      continue;
    }

    if (fence && codeLanguage !== undefined) {
      const languageAttr = codeLanguage ? ` data-language="${escapeHtml(codeLanguage)}"` : '';
      const classAttr = codeLanguage ? ` class="${escapeHtml(codeLanguage)}"` : '';
      blocks.push(`<pre${languageAttr}><code${classAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      codeLanguage = undefined;
      codeLines = [];
      continue;
    }

    if (codeLanguage !== undefined) {
      codeLines.push(rawLine);
      continue;
    }

    const line = rawLine.trim();

    if (!line) {
      flushParagraph(blocks, paragraph, options);
      flushList();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/u);
    if (heading) {
      flushParagraph(blocks, paragraph, options);
      flushList();
      const rawLevel = heading[1]!.length;
      const level = options.downgradeH3 && rawLevel === 3 ? 4 : rawLevel;
      const title = heading[2]!.trim();
      blocks.push(`<h${level} id="${slugifyHeading(title)}">${renderInlineMarkdown(title, options)}</h${level}>`);
      continue;
    }

    const listItem = line.match(/^[-*]\s+(.+)$/u);
    if (listItem) {
      flushParagraph(blocks, paragraph, options);
      listItems.push(renderInlineMarkdown(listItem[1]!, options));
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph(blocks, paragraph, options);
  flushList();

  return blocks.join('\n');
}
