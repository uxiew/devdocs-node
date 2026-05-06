import { remove } from '../utils/func';
import { data_url_str, fragment_url_str, getFixedUrl } from '../utils/link';
import { defineFilter } from '../utils/helper';
import type { Cheerio, Element, FilterContext, Options } from '../types';

/**
 * @description 处理内部链接操作
 */
export default defineFilter(function internalUrlsFilter() {
  const { options, $ } = this;
  // const links: Link[] = [];
  const allUrls = $('a');

  allUrls.each((_i, a) => {
    const alink = this.$(a);
    const url = alink.attr('href')!;
    if (!url) return;

    if (this.isRootPage(url)) return;
    if (invalidLink.call(this, url) || skip(options, url)) return;
    if (options['skip_link']?.call(null, alink)) return;

    this.addLink({
      name: $(a).text(),
      url: normalize.call(this, alink)
    });

    //  FIXME 转化链接为下载后的相对地址
    if (url.startsWith(options.base_url))
      alink.attr('href', remove(url, options.base_url));
  });
});

/* function normalizea(options: Options) {
  try {
    str = strip(str);
    str.replace(/ /gm, '%20');
    // TEST fix_urls_before_parse
    if (options['fix_urls_before_parse']) {
      str = options['fix_urls_before_parse'].call(this, str);
    }
    let url = this.to_absolute_url(str);
    let new_url;
    while ((new_url = this.fix_urls(url))) {
      url = new_url;
    }
    // DEBUG
    console.log('---normalize_url---', url);
    return url;
  } catch (error) {
    throw error;
  }
} */

/**
 * @description 检测是否为 空、href="#" 等无效链接
 * @param { String } url 当前链接
 * @returns { Boolean } 是否跳过该链接
 */
function invalidLink(url: string) {
  const {
    options: { base_url, root_path = '' }
  } = this as FilterContext;

  // 去除 root_path 时，含有锚点的url
  if (remove(url, base_url).startsWith(root_path + '#')) return true;
  // 不是合理的路径
  if (fragment_url_str(remove(url, base_url)) || data_url_str(url)) return true;
  // 不在同一个路径下
  if (!url.includes(base_url)) return true;
  // 如果遇到类似 'https://ba.com/dm/contributors.txt' 不适合爬取的；
  // 但需要排出类似：https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/do...while
  // if (/\.{1}/.test(path.basename(url))) return true;
  return false;
}

function skip(options: Options, url: string): boolean {
  const only = options['only'];
  const only_patterns = options['only_patterns'];
  const skip = options['skip'];
  const skip_patterns = options['skip_patterns'];

  if (only || only_patterns) {
    if (
      !only?.some((p) => url.endsWith(p)) &&
      !only_patterns?.some((p) => p.test(url))
    )
      return true;
  }

  if (skip || skip_patterns) {
    if (
      skip?.some((p) => url.endsWith(p)) ||
      skip_patterns?.some((p) => p.test(url))
    )
      return true;
  }

  return false;
}

/**
 * @description 修复一些锚点链接、一些失效的链接、错误的链接等等
 * @param { Cheerio<Element> } $url Cheerio 链接
 */
function normalize($url: Cheerio<Element>) {
  // console.log(path.basename(aurl));
  const { options } = this as FilterContext;
  let url = $url.attr('href')!;
  options['fix_urls']?.call(null, url);

  // 处理锚点
  if (url.includes('#')) url = remove(url, /#.*$/);
  // replace_paths 处理失效的，但还是会自动跳转的url
  if (options['replace_paths']) {
    for (const k in options['replace_paths']) {
      url = url.replace(k, options['replace_paths'][k]);
      // fix url's path in this page
      $url.attr('href', url);
    }
  }
  // trailing_slash
  url = options['trailing_slash']
    ? getFixedUrl(url + '/')
    : remove(getFixedUrl(url), /\/$/);

  return url;
}
