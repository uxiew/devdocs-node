import type { SearchEntry, TransformResult } from '../../domain/contracts.js';
import { renderSimpleMarkdown } from '../shared/markdown-renderer.js';

interface ParsedJSDoc {
  name: string;
  category: string;
  summary?: string;
  description?: string;
  params: Array<{ name: string; type: string; description: string }>;
  returns: Array<{ type: string; description: string }>;
  exceptions: Array<{ type: string; description: string }>;
  examples: string[];
}

interface JSDocTag {
  tag: string;
  lines: string[];
}

/**
 * @description date-fns 函数页面创建参数。
 */
export interface DateFnsFunctionPageOptions {
  source: string;
  pagePath: string;
  sourceUrl: string;
  docsBaseUrl: string;
  attribution: string;
}

/**
 * @description HTML 转义，用于 date-fns 表格和示例。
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
 * @description 提取源码中的第一个 JSDoc 注释。
 * @param source JavaScript 源码。
 * @returns JSDoc 注释正文。
 */
function extractJSDoc(source: string): string | undefined {
  return source.match(/\/\*\*[\s\S]*?\*\//u)?.[0];
}

/**
 * @description 将 JSDoc 注释拆分为 tag block。
 * @param comment JSDoc 注释。
 * @returns tag block 列表。
 */
function parseJSDocTags(comment: string): JSDocTag[] {
  const tags: JSDocTag[] = [];
  let current: JSDocTag | undefined;

  for (const rawLine of comment.replace(/^\/\*\*|\*\/$/gu, '').split('\n')) {
    const line = rawLine.replace(/^\s*\*\s?/u, '').replace(/\s+$/u, '');
    const tag = line.match(/^@(\w+)\b\s*(.*)$/u);

    if (tag) {
      current = { tag: tag[1]!, lines: [tag[2] ?? ''] };
      tags.push(current);
      continue;
    }

    current?.lines.push(line);
  }

  return tags;
}

/**
 * @description 合并 tag 内容并去掉首尾空行。
 * @param lines tag 行。
 * @returns 归一化文本。
 */
function joinTagLines(lines: string[]): string {
  return lines.join('\n').replace(/^\n+|\n+$/gu, '');
}

/**
 * @description 解析带类型的 JSDoc tag。
 * @param text tag 文本。
 * @returns 类型、名称与说明。
 */
function parseTypedTag(text: string): { type: string; name?: string; description: string } {
  const typed = text.match(/^\{([^}]+)\}\s*(.*)$/su);

  if (!typed) {
    return { type: '', description: text.trim() };
  }

  const rest = typed[2]!.trim();
  const named = rest.match(/^([^\s-]+)\s*-?\s*([\s\S]*)$/u);

  return {
    type: typed[1]!.trim(),
    name: named?.[1],
    description: (named?.[2] ?? rest.replace(/^-+\s*/u, '')).trim()
  };
}

/**
 * @description 解析 date-fns 函数 JSDoc。
 * @param source JavaScript 源码。
 * @param fallbackName 回退函数名。
 * @returns 解析后的 JSDoc 数据。
 */
function parseDateFnsJSDoc(source: string, fallbackName: string): ParsedJSDoc | undefined {
  const comment = extractJSDoc(source);

  if (!comment) {
    return undefined;
  }

  const tags = parseJSDocTags(comment);
  const getTag = (name: string): string | undefined => {
    const tag = tags.find((item) => item.tag === name);
    return tag ? joinTagLines(tag.lines) : undefined;
  };
  const parsed: ParsedJSDoc = {
    name: getTag('name')?.trim() || fallbackName,
    category: getTag('category')?.trim() || 'Functions',
    summary: getTag('summary')?.trim(),
    description: getTag('description'),
    params: [],
    returns: [],
    exceptions: [],
    examples: tags.filter((tag) => tag.tag === 'example').map((tag) => joinTagLines(tag.lines))
  };

  for (const tag of tags) {
    const text = joinTagLines(tag.lines);

    if (tag.tag === 'param') {
      const param = parseTypedTag(text);
      parsed.params.push({
        name: param.name ?? '',
        type: param.type,
        description: param.description
      });
    }

    if (tag.tag === 'returns') {
      const returns = parseTypedTag(text);
      parsed.returns.push({ type: returns.type, description: returns.description });
    }

    if (tag.tag === 'throws') {
      const exception = parseTypedTag(text);
      parsed.exceptions.push({ type: exception.type, description: exception.description });
    }
  }

  return parsed;
}

/**
 * @description 渲染 Markdown 片段。
 * @param markdown Markdown 文本。
 * @returns HTML 片段。
 */
function renderMarkdownBlock(markdown: string): string {
  return renderSimpleMarkdown(markdown || '');
}

/**
 * @description 渲染参数表。
 * @param params 参数列表。
 * @returns HTML 表格。
 */
function renderParams(params: ParsedJSDoc['params']): string {
  if (!params.length) {
    return '';
  }

  const rows = params
    .map((param) => [
      '<tr>',
      `<td><code>${escapeHtml(param.name)}</code></td>`,
      `<td><code>${escapeHtml(param.type)}</code></td>`,
      `<td>${renderMarkdownBlock(param.description)}</td>`,
      '</tr>'
    ].join(''))
    .join('');

  return `<h2>Arguments</h2><table><tr><th>Name</th><th>Type</th><th>Description</th></tr>${rows}</table>`;
}

/**
 * @description 渲染返回值或异常表。
 * @param title 区块标题。
 * @param rows 行数据。
 * @returns HTML 表格。
 */
function renderTypedRows(title: string, rows: Array<{ type: string; description: string }>): string {
  if (!rows.length) {
    return '';
  }

  const htmlRows = rows
    .map((row) => [
      '<tr>',
      `<td><code>${escapeHtml(row.type)}</code></td>`,
      `<td>${renderMarkdownBlock(row.description)}</td>`,
      '</tr>'
    ].join(''))
    .join('');

  return `<h2>${title}</h2><table><tr><th>Type</th><th>Description</th></tr>${htmlRows}</table>`;
}

/**
 * @description 渲染示例代码块。
 * @param examples JSDoc 示例。
 * @returns HTML 示例区块。
 */
function renderExamples(examples: string[]): string {
  if (!examples.length) {
    return '';
  }

  return [
    '<h2>Examples</h2>',
    ...examples.map((example) => `<pre data-language="javascript">${escapeHtml(example)}</pre>`)
  ].join('');
}

/**
 * @description 渲染 date-fns 函数页面。
 * @param jsdoc 解析后的 JSDoc。
 * @param options 函数页面创建参数。
 * @returns HTML 页面主体。
 */
function renderFunctionHtml(
  jsdoc: ParsedJSDoc,
  options: DateFnsFunctionPageOptions
): string {
  const sourceUrl = `${options.docsBaseUrl}${options.pagePath}`;

  return [
    `<h1>${escapeHtml(jsdoc.name)}</h1>`,
    jsdoc.summary ? `<p>${escapeHtml(jsdoc.summary)}</p>` : '',
    '<h2>Description</h2>',
    renderMarkdownBlock(jsdoc.description ?? jsdoc.summary ?? ''),
    renderParams(jsdoc.params),
    renderTypedRows('Returns', jsdoc.returns),
    renderTypedRows('Exceptions', jsdoc.exceptions),
    renderExamples(jsdoc.examples),
    '<div class="_attribution">',
    '<p class="_attribution-p">',
    options.attribution,
    '<br>',
    `<a href="${sourceUrl}" class="_attribution-link">${sourceUrl}</a>`,
    '</p>',
    '</div>'
  ].filter(Boolean).join('\n');
}

/**
 * @description 从 date-fns 函数源码创建页面产物。
 * @param options 函数页面创建参数。
 * @returns 页面产物，缺少 JSDoc 时跳过。
 */
export function createDateFnsFunctionPage(
  options: DateFnsFunctionPageOptions
): TransformResult | null {
  const jsdoc = parseDateFnsJSDoc(options.source, options.pagePath);

  if (!jsdoc) {
    return null;
  }

  const entry: SearchEntry = {
    name: jsdoc.name,
    path: options.pagePath,
    type: jsdoc.category,
    description: jsdoc.summary
  };

  return {
    page: {
      path: options.pagePath,
      title: jsdoc.name,
      url: `${options.docsBaseUrl}${options.pagePath}`,
      html: renderFunctionHtml(jsdoc, options),
      entries: [entry]
    }
  };
}
