import { defineFilter } from '../utils/helper';

// 页面底部附加许可证信息和原始文档的链接
export default defineFilter(function AttributionFilter() {
  let {
    options: { attribution, url, base_url }
  } = this;
  if (attribution) {
    attribution =
      typeof attribution === 'string'
        ? strip_heredoc(`<div class="_attribution">
        <p class="_attribution-p">
          ${strip_heredoc(attribution)}<br>
          ${decorateLink(url, base_url)}
        </p>
      </div>`)
        : attribution.call(null, this);

    //
    // append attribution; !!! this.$root not right
    this.$.root().append(attribution);
  }
});

function decorateLink(url: string, base_url: string) {
  return (
    base_url !== 'localhost' &&
    `<a href="${url}" class="_attribution-link">${url}</a>`
  );
}

function strip_heredoc(str: string) {
  return str.trim().replace(/[\n|\s]+/g, ' ');
}
