import Scraper from '../../core/Scraper';

export default class MDN extends Scraper {
  static abstract = true;
  static type = 'mdn';

  constructor() {
    super();

    // this.filters.push(clean_html, compat_tables);
    this.options.container = '#content > .main-page-content';
    this.options.trailing_slash = false;

    this.options.attribution = `      &copy; 2005&ndash;2023 MDN contributors.<br>\n      Licensed under the Creative Commons Attribution-ShareAlike License v2.5 or later.\n`;

    // this.options.skip_link = (link) => {
    //   return (
    //     link.title.try('include?', 'not yet been written'.freeze) &&
    //     !link.href.try('include?', 'transform-function'.freeze)
    //   );
    // };
  }

  get_latest_version(opts) {
    // return this.get_latest_github_commit_date('mdn', 'content', opts);
  }
}
