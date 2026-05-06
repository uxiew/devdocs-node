import Scraper from '../../core/Scraper';
import cleanHTMLFilter from './filters';
import ReactEntry from './entries';

export default class React extends Scraper {
  constructor() {
    super();

    this.options.name = 'React';
    this.options.type = 'simple';
    this.options.release = '18.2.0';
    this.options.base_url = 'https://reactjs.org/docs/';
    this.options.root_path = 'hello-world.html';
    this.options.links = {
      home: 'https://reactjs.org/',
      code: 'https://github.com/facebook/react'
    };

    this.html_filters.push(cleanHTMLFilter, ReactEntry);

    this.options.skip = [
      'codebase-overview.html',
      'design-principles.html',
      'how-to-contribute.html',
      'implementation-notes.html'
    ];

    this.options.replace_paths = {
      'more-about-refs.html': 'refs-and-the-dom.html',
      'interactivity-and-dynamic-uis.html': 'state-and-lifecycle.html',
      'working-with-the-browser.html': 'refs-and-the-dom.html',
      'top-level-api.html': 'react-api.html'
    };

    this.options.attribution = `      &copy; 2013&ndash;present Facebook Inc.<br>\n      Licensed under the Creative Commons Attribution 4.0 International Public License.\n`;
  }

  async get_latest_version(opts) {
    let doc = await this.fetch_doc(
      'https://reactjs.org/docs/getting-started.html',
      opts
    );
    return 'doc';
    // return doc.at_css('a[href="/versions"]').content.trim().slice(1);
  }
}
