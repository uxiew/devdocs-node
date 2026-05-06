import { defineFilter } from '../../utils/helper';

// https://github.dev/freeCodeCamp/devdocs/blob/main/lib/docs/filters/react/clean_html.rb
export default defineFilter(function cleanReactHTML() {
  this.setContent(this.at_css('article'));

  //   content => text
  if (this.root_page) this.at_css('h1').text('React Documentation');

  for (const node of this.css(
    'header',
    'div[class^="css-"]',
    '.gatsby-resp-image-link span',
    'div.scary'
  )) {
    node.before(node.children()).remove();
  }

  for (let node of this.css('.gatsby-highlight > pre')) {
    const $node = this.$(node);
    // node.content = node.at_css('code').children.map do |n|

    let content = '';
    for (let childNode of this.find('code', node)) {
      content += childNode.attr('class')?.match(/highlight-code-line/)
        ? childNode.text() + '\n'
        : childNode.text();
    }

    $node.text(content);
    $node.attr(
      'data-language',
      $node.attr('class')?.match(/(?<=gatsby\-code\-)(\w+)/)?.[0]
    );
    $node.removeAttr('class');
    $node.parent().replaceWith($node);
  }

  this.remove(this.css('a.anchor', 'a:contains("Edit this page")', 'hr'));
  this.css('a').removeAttr('rel target class style');
  this.css('img').removeAttr('style srcset sizes class');

  for (const el of this.css('[class*="css-"]')) {
    const $node = this.$(el);
    const classStr = $node.attr('class')?.replace(/css-[^ ]+(\b|$)/, '');
    $node.attr('class', classStr);
    if (classStr === '') $node.removeAttr('class');
  }

  // remove "Is this page useful?"
  this.$.root().children().last().remove();
});
