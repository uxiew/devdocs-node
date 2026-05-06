import { load, type CheerioAPI } from 'cheerio';

/**
 * @description HTML 文档对象，封装原始内容与 Cheerio 实例。
 */
export interface HtmlDocument {
  html: string;
  $: CheerioAPI;
}

/**
 * @description 从 HTML 字符串创建可操作的文档对象。
 * @param html 原始 HTML。
 * @returns 文档对象。
 */
export function createHtmlDocument(html: string): HtmlDocument {
  return {
    html,
    $: load(html)
  };
}
