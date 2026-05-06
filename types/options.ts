import type { Cheerio, Element } from './lib';
import type { FilterContext } from './filter';

type func = (param) => void;

export type Options = {
  // name
  name: string;
  // base url
  base_url: string;
  // 正在爬取的链接  alias current_url
  url: string;
  //  for specific page's style
  type: string;
  /** 基础路径 */
  root_path?: string;
  // 最终 url
  root_url?: string;
  root_title?: string;
  /** 要添加到初始队列的路径列表(来自'base url')。对于抓取孤立的文档非常有用。默认为“[]”。(注意:'root_path'是在运行时添加到数组中的) */
  initial_paths: string[];
  initial_urls: string[]; // 基础 多个 url
  title?: string; // 标题

  container?: string;

  // `fix_urls` 在每个 URL 中调用。如果返回值为 null，则不会修改 URL。否则返回值作为替换。
  fix_urls?: (url: string) => string; //| null
  attribution?: string | ((context: FilterContext) => string); // 一些属性
  release?: string;
  links?: {
    home?: string;
    code?: string;
  };

  server_path?: string;

  clean_text?: boolean;
  download_images?: boolean;
  max_image_size?: boolean | number;
  optimize_images?: boolean;

  /** 返回 false 则不爬取符合条件的URL */
  skip_link?: (link: Cheerio<Element>) => boolean;
  skip_links?: boolean | ((context: FilterContext) => boolean);
  /** 以筛选器实例作为参数为 page 调用。如果返回值为 false，则不将内部url添加到队列中 */
  follow_links?: boolean | func;
  /** 如果为true，为所有内部url添加一个尾随斜杠。如果为false ，则删除它 */
  trailing_slash?: boolean;

  skip?: string[];
  skip_patterns?: RegExp[];
  // 指定链接
  only?: string[];
  // 指定匹配的链接
  only_patterns?: RegExp[];

  replace_urls?: {};
  replace_paths?: Record<string, string>;
  redirections?: {};
  fix_urls_before_parse?: (url?: string) => void;
  decode_and_clean_paths?: boolean;
};

export type PartialOptions = Partial<Options>;
