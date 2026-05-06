// 文件页面';
import Entry from './Entry';
import Scraper from './Scraper';
import Filter from './Filter';
import Scissor from './Scissor';
import Store from './Store';

import type { AddLinkItem } from './Store';
import type { Options } from '../types';

interface Info {
  filename: string;
}

interface Links {
  filename: string;
}
type EntryClass = new (args: Options) => Entry;

export default class Doc extends Scissor {
  // 目录结构
  entry!: Entry;
  // 过滤器
  filter!: Filter;

  store!: Store;

  /**
   * {name:'Date.@@toPrimitive', description:'', path:"global_objects/date/@@toprimitive", type:"Date"}
   */

  // 例如 https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/arguments
  // 待处理的函数

  constructor(options: Options) {
    super();
    this.options = options;
    this.url = options.url!;
    this.store = new Store();
    this.filter = new Filter(options);

    this.store.url = this.url;

    if (this.root_page) {
      this.store.internal_urls[this.url] = {
        scraped: true
      };
    }
  }

  /**
   * @description 根据base_url获取所有可爬取链接
   */
  addLink(link: AddLinkItem) {
    // url https or http ,same address
    if (this.store.internal_urls[link.url]) return;
    this.store.internal_urls = link;
  }

  /**
   * @description 根据 links 中的页面去爬取
   */
  followLinkAndUpdate(Scrape: new () => Scraper) {
    const internal_urls = this.store.internal_urls;

    for (const url in internal_urls) {
      // 如果爬取过了，直接跳出
      if (internal_urls[url].scraped) continue;
      // 爬取标识
      internal_urls[url].scraped = true;
      new Scrape().run({ url });
    }
  }

  version() {}
}
