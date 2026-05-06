// 文件页面
import type { Options } from '../types';

import D from 'debug';
const debug = D('Store');

// a internal link object type

export type AddLinkItem = {
  name: string;
  url: string;
};

interface Internal_URL {
  [url: string]: Internal_URL_item;
}

interface Internal_URL_item {
  scraped: boolean;
  html?: string;
}

// a link object type
export interface EntryItem {
  name: string;
  type?: string;
  url?: string;
  path?: string;
}

export default class Store {
  private static _internal_urls: Internal_URL = {};
  //   index.json
  private static _index_json: EntryItem[] = [];
  private static _metadata = {
    name: 'React',
    slug: 'react',
    type: 'simple',
    links: {
      home: 'https://reactjs.org/',
      code: 'https://github.com/facebook/react'
    },
    release: '18.2.0',
    mtime: 1677421335,
    db_size: 1343482
  };

  // current url
  url!: string | undefined;

  get internal_urls(): Internal_URL {
    return Store._internal_urls;
  }

  set internal_urls(i_url: any) {
    const { url } = i_url as AddLinkItem;

    Store._internal_urls[url] = {
      // this url has scraped or not
      scraped: false
    };
  }

  set index_json(entry: any) {
    Store._index_json.push(entry as EntryItem);
  }

  get index_json(): EntryItem[] {
    return Store._index_json;
  }

  /**
   * @description Get the index.json data by url
   * @param { String } url
   * @return { EntryItem } entry
   */
  getEntryByUrl(url: string) {
    let entry!: EntryItem;
    for (let i = 0; i < this.index_json.length; i++) {
      if (this.index_json[i].url === url) return (entry = this.index_json[i]);
    }
    return entry;
  }

  to_json() {
    /**
     *  index.json
     * @example [
          {
          name: "@babel/cli",
          description: "",
          path:"Usage/babel-cli",
          type: "Usage",
          url:"",
          }
     * ]
     */
  }
}
