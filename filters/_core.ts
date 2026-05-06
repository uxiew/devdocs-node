import { load } from 'cheerio';
import { defineFilter } from '../utils/helper';

// html_filters.push 'apply_base_url', 'container', 'clean_html', 'normalize_urls', 'internal_urls', 'normalize_paths', 'parse_cf_email'

/**
 * @description 核心启动时，爬取的是页面 html，参见：`../core/scraper.ts`；
 * 该代码会让 entry 和 doc 建立联系，设置运行环境
 */
export default defineFilter(function _$core(html: string, $, url) {
  // const { doc } = doc as Context;
  // filter 访问 $
  // this._init_(html, $);
  // entries 访问 $

  // isDocument => true
  this.$ = load(html, null, true);
  this.$root = $;

  // 修正异步导致的数据不同步问题
  this.url = url;
  this.options.url = url;
  this.store.url = url;

  this.entry.init(this);
  this.store.internal_urls[url].html = html;
  this.store.index_json = this.entry.toJSON();
});
