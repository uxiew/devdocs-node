import x from '../xscraper';
import {
  containerFilter,
  cleanHTMLFilter,
  normalizeFilter,
  internalUrlsFilter,
  innerHTMLFilter,
  cleanTextFilter,
  attributionFilter
} from '../filters';
import _$core from '../filters/_core';
import _$last from '../filters/_last';
import Scissor from './Scissor';
import type { EntryClass, FilterFunc, Options } from '../types';
import type Doc from './Doc';
import Entry from './Entry';

// default filters for all docs scrape，sequence
export default class Filter extends Scissor {
  doc!: Doc;

  name_id = 0;

  htmlFilters: FilterFunc[] = [
    _$core,
    //-----
    containerFilter,
    cleanHTMLFilter,
    normalizeFilter,
    internalUrlsFilter
  ];

  textFilters: FilterFunc[] = [
    // ----images----
    // ----text----
    innerHTMLFilter,
    cleanTextFilter,
    attributionFilter
  ];

  filters: Record<string, FilterFunc> = {};

  constructor(options: Options) {
    super();
    this.options = options;
  }

  private suffixName(func: FilterFunc) {
    return func.name + this.name_id++;
  }

  add(htmlFilters: FilterFunc[], textFilters: FilterFunc[]) {
    if (!this.doc)
      throw new Error('No doc available,Must be initialized fist!');
    htmlFilters.forEach((func) => {
      if (func.prototype instanceof Entry) {
        this.doc.entry =
          new (func as unknown as EntryClass)(this.options) ||
          new Entry(this.options);
      } else {
        // 名字特定化
        this.htmlFilters.push(func);
      }
    });

    textFilters.forEach((func) => this.textFilters.push(func));

    return this;
  }

  init(doc: Doc) {
    this.doc = doc;
    return this;
  }

  // 返回 适用 xray 的 filter 字符串
  apply(selector: string) {
    // title: 'title | trim | reverse | slice:2,3'
    this.htmlFilters.concat(this.textFilters).forEach((func, i) => {
      const name = this.suffixName(func);
      // bind Doc Context for filter function
      this.filters[name] = func.bind(this.doc);
      selector += ' | ' + name;
    });

    selector += ' | _$last';

    this.filters['_$last'] = _$last.bind(this.doc);

    x.setFilters(this.filters);
    return selector;
  }
}
