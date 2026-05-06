import parse, { ParseResult } from './utils/xray-parse';
import type { Cheerio, CheerioAPI, Element } from 'cheerio';
import debug from 'debug';
import pReduce from './utils/p-reduce';

import type { FilterFunc } from '../types';

type ScrapedInfo = {
  url: string;
  $: CheerioAPI;
};
/**
 * Select the attribute based on `attr`
 *
 * @param {Cheerio} $
 * @param {String} attr
 * @return {String}
 */

function attribute(
  $el: Cheerio<Element>,
  attr: string
): string | null | undefined {
  switch (attr) {
    case 'html':
      return $el.html();
    case 'text':
      return $el.text();
    default:
      return $el.attr(attr);
  }
}

/**
 * Filter the value(s)
 *
 * @param {Object} obj
 * @param {Cheerio} $
 * @param {String} scope
 * @param {String|Array} selector
 * @param {Object} filters
 * @return {Array|String}
 */

function filter(
  obj: ParseResult,
  { url, $ }: ScrapedInfo,
  filters: Record<string, FilterFunc>,
  value
): any {
  const ctx = { $, selector: obj.selector, attribute: obj.attribute };
  return pReduce(
    obj.filters,
    async (out, filter) => {
      const fn = filters[filter.name];
      if (typeof fn === 'function') {
        const args = [out, $, url].concat(filter.args || []);
        // @ts-ignore
        const filtered = await fn.apply(ctx, args);
        debug('filter')('%s executed,and current url', filter.name, url);
        return filtered;
      } else {
        throw new Error('Invalid filter: ' + filter.name);
      }
    },
    value
  );
}

/**
 * Selector abstraction, deals
 * with various instances of $
 *
 * @param {Cheerio} $
 * @param {String} selector
 * @return {Cheerio}
 */
function select($, selector: string) {
  if ($.is && $.is(selector)) return $;
  return $.find ? $.find(selector) : $(selector);
}

/**
 * Find the node(s)
 *
 * @param {Cheerio} $
 * @param {String} scope
 * @param {String|Array} selector
 * @param {String} attr
 * @return {Array|String}
 */

function find($, selector, attr) {
  const $selector = select($, selector);
  return attribute($selector.eq(0), attr);
}

/**
 * Initialize `resolve`
 *
 * @param {$} cheerio object
 * @param {String} scope
 * @param {String|Array} selector
 * @param {Array} filters
 * @return {Array|String}
 */

function resolve(
  data: ScrapedInfo,
  selector,
  filters: Record<string, FilterFunc>
) {
  let obj = parse(selector);
  obj.attribute = obj.attribute || 'text';

  let value = find(data.$, obj.selector, obj.attribute);
  debug('resolve')('resolved($j, %j) => %j', selector);

  return filter(obj, data, filters, value);
}

function resolveStringSelector(data: ScrapedInfo, selector, filters) {
  const value = resolve(data, selector, filters);
  return Promise.resolve(value);
}

function resolveSelector(
  data: ScrapedInfo,
  selector: string,
  filters: Record<string, FilterFunc>
): Promise<any> {
  if (typeof selector === 'string') {
    return resolveStringSelector(data, selector, filters);
  } else throw new Error("can 't resolve selector");
}

export { resolve, resolveSelector };
