// 选择指定页面区域

import { defineFilter } from '../utils/helper';

export default defineFilter(function container(htmlContent: string) {
  const {
    options: { container }
  } = this;

  if (container) {
    const $el = this.at_css(container);
    if ($el?.length === 0) {
      throw new Error(
        `element '${container}' could not be found in the document, url='${this.url}'`
      );
    }
    this.setContent($el);
  } else {
    // 否则爬取 body 内容体
    this.setContent(this.at_css('body'));
  }
});
