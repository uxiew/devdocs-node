import type { HtmlFilter, PageTransformContext } from '../domain/contracts.js';
import { createHtmlFilter } from '../runtime/filter-definitions.js';

/**
 * @description 创建与原版 `clean_local_urls` 接近的 HTML filter。
 * 当 baseUrl 指向 localhost 时，移除本地图片/iframe，并将本地链接退化为普通文本。
 * @returns 可挂载到 `doc.htmlFilters` 的 filter。
 */
export function createCleanLocalUrlsFilter(): HtmlFilter {
  return createHtmlFilter('cleanLocalUrls', function cleanLocalUrls(
    context: PageTransformContext
  ): void {
    const baseUrl = new URL(context.doc.baseUrl);

    if (baseUrl.hostname !== 'localhost') {
      return;
    }

    const origin = `${baseUrl.protocol}//${baseUrl.host}`;

    context
      .$('img[src], iframe[src]')
      .filter((_index, element) => {
        const source = context.$(element).attr('src');
        return source?.startsWith(origin) ?? false;
      })
      .remove();

    context
      .$('a[href]')
      .filter((_index, element) => {
        const href = context.$(element).attr('href');
        return href?.startsWith(origin) ?? false;
      })
      .each((_index, element) => {
        const node = context.$(element);
        node.replaceWith(`<span>${node.html() ?? node.text()}</span>`);
      });
  });
}
