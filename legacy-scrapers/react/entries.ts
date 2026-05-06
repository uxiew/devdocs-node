import Entry from '../../core/Entry';

export default class ReactEntry extends Entry {
  get_name() {
    return this.at_css('article h1').text().replace(' (Experimental)', '');
  }
  get_type() {
    if (this.slug === 'legacy-context') return 'API Reference';
    if (this.slug === 'glossary') return 'Glossary';

    //  link = css("nav a[href='#{result[:path].split('/').last}']").last
    let link = this.css(`nav a[href*=${this.slug}]`).eq(-1);
    if (!link.length) return 'Miscellaneous';

    // type = link.ancestors('ul').last.previous_element.content
    let type = link.parents('ul').eq(-1).prev().text();
    type.replace(/\s*\(.*\)/, '');
    return type === 'Concurrent Mode' ? type + ' (Experimental)' : type;
  }

  get additional_entries() {
    let entries: { name: string; id: string; type: string }[] = [];
    let is_glossary = this.slug === 'glossary';

    for (let node of this.css(
      is_glossary
        ? 'article h2, article h3'
        : 'article h3 code, article h4 code'
    )) {
      const $node = this.$(node);

      if (!is_glossary && $node.prev().text()) continue;
      if (this.slug === 'testing-recipes') continue;
      let name = $node.text().trim();
      // name.remove! %r{[#\(\)]}
      // name.remove! %r{\w+\:}
      // name.strip!
      // name = 'createFragmentobject' if name.include?('createFragmentobject')
      let type =
        this.slug === 'react-component'
          ? 'Reference: Component'
          : this.slug === 'react-api'
          ? 'Reference: React'
          : this.slug === 'hooks-reference'
          ? 'Hooks'
          : this.slug === 'test-utils'
          ? 'Reference: Test Utilities'
          : this.slug === 'glossary'
          ? 'Glossary'
          : 'Reference';

      entries.push({
        name,
        id: $node.attr('id') || $node.parent().attr('id') || '',
        type
      });
    }

    return entries;
  }
}
