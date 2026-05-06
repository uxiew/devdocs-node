import Scraper from '../../core/Scraper';
import BabelEntry from './entries';
import cleanFilter from './filters';

//
export default class extends Scraper {
  constructor() {
    super();
    this.options.type = 'simple';
    this.options.base_url = 'https://babeljs.io/docs/';
    this.options.links = {
      home: 'https://babeljs.io/',
      code: 'https://github.com/babel/babel'
    };

    this.html_filters.push(cleanFilter, BabelEntry);

    this.options['trailing_slash'] = true;

    this.options.skip_link = ($a) => $a.attr('href')!.includes('/en/');

    this.options['skip_patterns'] = [
      /usage/,
      /configuration/,
      /learn/,
      /v7-migration/,
      /v7-migration-api/,
      /editors/,
      /presets/,
      /caveats/,
      /faq/,
      /roadmap/
    ];

    this.options.attribution = `      &copy; 2014-present Sebastian McKenzie<br>\n      Licensed under the MIT License.\n`;
  }

  version(version: string) {
    if (version === '7') this.options.release = '7.16.4';
    if (version === '6') this.options.release = '6.26.1';
  }

  get_latest_version(opts) {
    return this.get_latest_github_release('babel', 'babel', opts);
  }
}
