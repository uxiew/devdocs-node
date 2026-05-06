import { AnyNode, load } from 'cheerio';
import path from 'node:path';
import { Cheerio, CheerioAPI, Element, Options } from '../types';
import { remove } from '../utils/func';

type TEXT_COMMENT_TYPE = 'text' | 'comment';

/**
 * @description 基础 filter 核心处理，提供初始化、快捷函数等
 */
export default class Scissor {
  // current html root
  $!: CheerioAPI;
  // page html root
  $root!: CheerioAPI;
  // 当前链接
  url!: string;
  options!: Options;

  // constructor(url: string) {}

  get slug() {
    const { url, base_url } = this.options;

    if (url === base_url) return '';
    // 去除头部/和.html
    return (
      remove(url, base_url)
        .replace(/^\//, '')
        .replace(/\.html$/, '')
        // 去除?a=as&dd=1
        .replace(/\?.*/, '')
    );
  }

  //  Example: if `base_url` equals `example.com/docs` and `current_url` equals `example.com/docs/file?raw`, the returned value is `/file`.
  get subpath() {
    const subpath = path.basename(this.slug);
    return subpath === 'index' ? path.dirname(this.slug) : subpath;
  }

  /**
   * @description 重新装填 $;
   * @param {String} content html 片段字符串
   */
  setContent(content: string | null | Cheerio<Element>) {
    if (content === null) throw new Error('doc content cant not be null!');
    this.$ = load(
      typeof content === 'string' ? content : content.html() || '',
      null,
      false
    );
  }

  get html() {
    return this.$.html();
  }

  private get fixed_root_path() {
    const { root_path } = this.options;
    return root_path ? remove(root_path, /\..*$/) : '';
  }

  /**
   * @description 只返回Cheerio类型的 Text 和 Comment 节点
   */
  getTextCommentNodes(type?: TEXT_COMMENT_TYPE) {
    return this.$('*')
      .contents()
      .map((_i, el) => {
        // xpath('./text()', './/text()[not(ancestor::pre) and not(ancestor::code) and not(ancestor::div[contains(concat(" ", normalize-space(@class), " "), " prism ")])]').each do |node|
        if (type !== 'comment' && el.type === 'text') return el;
        if (type !== 'text' && el.type === 'comment') return el;
      })
      .map((_i, el) => this.$(el))
      .toArray();
  }

  /**
   * @description Get this `node`'s all child nodes according to `selector` param
   */
  find(selectors: string): Cheerio<Element>;
  find(
    selectors: string,
    node: Element | Cheerio<Element>
  ): Cheerio<Cheerio<AnyNode>>;
  find(selector: string, node?: Element | Cheerio<Element>) {
    return node
      ? this.$(node)
          .find(selector)
          .contents()
          .map((_i, el) => this.$(el))
      : this.$.root().find(selector);
  }

  private csss(selectors: string[]) {
    return selectors
      .map((selector) => this.find(selector).toArray())
      .flat(2)
      .map((el) => this.$(el));
  }

  css(selectors: string): Cheerio<Element>;
  css(...selectors: string[]): Cheerio<Element>[];
  css(...selectors: any[]) {
    if (selectors.length === 1) return this.find(selectors[0]);
    else return this.csss(selectors);
  }

  at_css(selector: string) {
    return this.css(selector).eq(0);
  }

  remove(nodes: Cheerio<Element>[]) {
    nodes.forEach((ele) => ele.remove());
    return nodes;
  }

  /**
   * @description 是否在根地址
   */
  get root_page() {
    return (
      this.subpath === '' ||
      this.subpath === '/' ||
      this.subpath === this.fixed_root_path
    );
  }

  /**
   * @description 是否在根地址
   */
  isRootPage(url: string) {
    const flag = remove(url, this.options.base_url);
    return flag === '' || flag === '/' || flag === this.fixed_root_path;
  }

  /*xpath(...args) {
    return this.$.x
  }

   at_xpath(...args) {
    return this.doc.at_xpath(...args);
  } */
}
