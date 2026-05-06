import { defineFilter } from '../../utils/helper';

export default defineFilter(function cleanHTML() {
  this.setContent(this.at_css('.theme-doc-markdown'));

  this.css('.fixedHeaderContainer').remove();

  this.css('.toc').remove();

  this.css('.toc-headings').remove();

  this.css('.postHeader > a').remove();

  this.css('.nav-footer').remove();

  this.css('.docs-prevnext').remove();

  for (const el of this.css('pre')) {
    const node = this.$(el);

    node.text(
      node
        .find('.token-line')
        .map((_i, e) => this.$(e).text())
        .toArray()
        .join('\n')
    );

    node.attr(
      'data-language',
      node.attr('class')?.match(/language-(\w+)/)?.[1]
    );
  }

  this.css('.codeBlockTitle_x_ju').remove();

  this.css('*').removeAttr('class');
  this.css('*').removeAttr('style');
});
