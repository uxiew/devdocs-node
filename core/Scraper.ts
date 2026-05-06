import debugx from 'debug';
import x from '../xscraper';
import Doc from './Doc';
import Base from './base';
import { SELECTOR } from './configs';
import type { FilterFunc, PartialOptions } from '../types';

const debug = debugx('Scraper');

export default class Scraper extends Base {
  private doc!: Doc;
  private selector = '';
  html_filters: (FilterFunc | unknown)[] = [];
  text_filters: FilterFunc[] = [];

  init(options?: PartialOptions) {
    this.initialize(options);
    this.doc = new Doc(this.options);

    this.selector = this.doc.filter
      .init(this.doc)
      .add(this.html_filters as FilterFunc[], this.text_filters)
      .apply(SELECTOR);
  }

  getCrawlerInstance(url: string, selector: string) {
    this.crawler = this.crawler || x(url, selector);
    return this.crawler;
  }

  run(options?: PartialOptions) {
    this.init(options);

    const { url } = this.options;
    if (!url) throw new Error('need base url to scrape!');

    return this.scrape();
  }

  /**
   * @description 爬取所有链接
   */
  private followAndScrape() {
    // 爬取

    // 爬取其他链接
    // @ts-ignore
    this.doc.followLinkAndUpdate(this.constructor);
  }

  private scrape(): Promise<any> {
    console.log('Scraping:', this.options.url);
    return this.getCrawlerInstance(this.options.url, this.selector).then(
      () => {
        debug('===scrape done!===');
        this.followAndScrape();
      },
      (error) => {
        console.error(`Scrape the ${this.options.url} site Error!`, error);
      }
    );
  }
}
