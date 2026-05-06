import Crawler from './crawler';
import { resolveSelector } from './resolve';
import { getLoadedSource } from './source';
import Request from './request';
import { debug } from 'debug';
import type { FilterFunc } from '../types';

export default function Xray(driver?: any) {
  const crawler = Crawler(driver);
  let filters: {};

  function xray(source: string, selector: string) {
    const request = Request(crawler);

    function crawl(source2: string) {
      const url = source2 || source;

      return getLoadedSource(url, request).then(($) => {
        debug('crawl')('crawl result:', $('head title').text());
        return resolveSelector({ url, $ }, selector, filters);
      });
    }

    crawl.then = function (
      resolve: (value: any) => any,
      reject?: (value: any) => any
    ) {
      return crawl(source).then(resolve).catch(reject);
    };

    return crawl;
  }

  xray.setFilters = function (funcs: Record<string, FilterFunc>) {
    filters = funcs;
  };

  ['concurrency', 'throttle', 'timeout', 'driver', 'delay'].forEach(
    (method) => {
      xray[method] = function () {
        if (!arguments.length) return crawler[method]();
        crawler[method].apply(crawler, arguments);
        return this;
      };
    }
  );
  return xray;
}
