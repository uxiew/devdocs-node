import { createRequire } from 'node:module';
import TurndownService from 'turndown';
import { applyProjectMarkdownRules } from './rules.js';

const require = createRequire(import.meta.url);
const { gfm } = require('turndown-plugin-gfm') as {
  gfm: (service: TurndownService) => void;
};

/**
 * @description Markdown 转换配置。
 */
export interface HtmlToMarkdownOptions {
  headingStyle?: 'setext' | 'atx';
  bulletListMarker?: '-' | '+' | '*';
  codeBlockStyle?: 'indented' | 'fenced';
}

/**
 * @description 创建项目默认的 HTML -> Markdown 转换器。
 * @param options 转换配置。
 * @returns 可复用转换器。
 */
export function createMarkdownConverter(
  options: HtmlToMarkdownOptions = {}
): TurndownService {
  const service = new TurndownService({
    headingStyle: options.headingStyle ?? 'atx',
    bulletListMarker: options.bulletListMarker ?? '-',
    codeBlockStyle: options.codeBlockStyle ?? 'fenced',
    fence: '```',
    linkStyle: 'inlined',
    emDelimiter: '*',
    strongDelimiter: '**'
  });

  service.use(gfm);
  applyProjectMarkdownRules(service);
  return service;
}

/**
 * @description 将 HTML 转换为 Markdown。
 * @param html HTML 字符串。
 * @param options 转换配置。
 * @returns Markdown 文本。
 */
export function htmlToMarkdown(
  html: string,
  options: HtmlToMarkdownOptions = {}
): string {
  const service = createMarkdownConverter(options);
  return normalizeMarkdownOutput(service.turndown(html));
}

/**
 * @description 对 Turndown 输出做轻量清理，减少多余空行。
 * @param markdown 原始 Markdown。
 * @returns 规整后的 Markdown。
 */
export function normalizeMarkdownOutput(markdown: string): string {
  return markdown
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^- {2,}/gm, '- ')
    .replace(/^(\d+)\. {2,}/gm, '$1. ')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
    .concat('\n');
}
