import path from 'node:path';
import { request } from 'undici';
import D from 'debug';
import { load } from 'cheerio';
import { isRootPage } from '../utils/helper';
import { getFixedUrl, normalizeUrl } from '../utils/link';

import type { Options, PartialOptions } from '../types';

const debug = D('version');

// scraper base class
export default class Base {
  crawler;
  //@ts-ignore
  options!: Options = {
    url: '',
    type: 'simple',
    initial_paths: []
  };

  private _url!: string;

  // get url() {
  //   let { root_path, base_url, url } = this.options;

  //   if (isRootPage(url, base_url)) {
  //     if (root_path) url = path.join(base_url, root_path).replace(':/', '://');
  //   }
  //   return url;
  // }

  // options() {
  //   return (this._options ||= ((options) => {
  //     Object.assign(options, {
  //       base_url,
  //       root_url,
  //       root_path,
  //       initial_paths,
  //       version: this.class.version,
  //       release: this.class.release
  //     });

  //     if (root_path) (options.skip ||= []).concat(['', '/']);

  //     if (options.only || options.only_patterns) {
  //       (options.only ||= []).concat(
  //         initial_paths + (root_path ? [root_path] : ['', '/'])
  //       );
  //     }

  //     Object.assign(options, additional_options);
  //     options.freeze;
  //     return options;
  //   })(this.options));
  // }

  /**
   * update options
   */
  updateOption(options: PartialOptions) {
    Object.assign(this.options, options);

    return this;
  }

  initialize(options?: PartialOptions) {
    let { root_path, base_url, url } = { ...this.options, ...options };
    base_url = normalizeUrl(base_url);
    const isRoot = isRootPage(url, base_url);
    // root_url =
    url = isRoot ? base_url : url;

    if (root_path && isRoot) {
      this.options.initial_paths.push(root_path);
      url = getFixedUrl(base_url, root_path);
    }

    this.updateOption({
      base_url,
      url
    });
  }

  /**
   * @description: Should return the latest version of this documentation, if Not Implemented throw Error!
   * If options[:release] is defined, 它应该是相同的格式
   * If options[:release] is not defined, 它应该返回文档上次更新时的 Epoch 时间戳
   * 如果文档永远不会改变，只需返回'1.0.0'
   */
  get_latest_version(opts: any): Promise<string> {
    return Promise.resolve('1.0.0');
  }

  // ====== Utility methods for get_latest_version =======
  private fetch(url: string, opts: any = {}): Promise<any> {
    const headers: any = {};
    const { github_token } = opts;

    if (github_token && url.startsWith('https://api.github.com/')) {
      headers['Authorization'] = `token ${github_token}`;
    } else if (
      process.env.GITHUB_TOKEN &&
      url.startsWith('https://api.github.com/')
    ) {
      headers.Authorization = `token ${process.env.GITHUB_TOKEN}`;
    }

    debug(`Fetching ${url}`);

    return request(url, { method: 'GET', headers }).then(
      ({ body, statusCode }) => {
        if (statusCode === 200) {
          debug('----response---', url, statusCode);
          return body.json();
        } else {
          return `Couldn't fetch ${url} (response code ${statusCode})`;
        }
      }
    );
  }

  async fetch_doc(url: string, opts: any) {
    let body = await this.fetch(url, opts);
    // return Nokogiri.HTML.parse(body, null, 'UTF-8');
    console.log(body);
    return load(body);
  }

  private async fetch_json(url: string, opts?: any) {
    return JSON.parse(await this.fetch(url, opts)) as object;
  }

  async get_npm_version(
    packageName: string,
    opts: any,
    tag = 'latest'
  ): Promise<string> {
    const json = await this.fetch_json(
      `https://registry.npmjs.com/${packageName}`,
      opts
    );
    opts &&
      opts['logger']?.log(
        this.options['name'] + ' Scraper call get_npm_version:',
        json['dist-tags']
      );
    return json['dist-tags'][tag];
  }

  async get_latest_github_release(owner: string, repo: string, opts: any) {
    let tag_name = (
      await this.fetch_json(
        `https://api.github.com/repos/${owner}/${repo}/releases/latest`,
        opts
      )
    )['tag_name'] as string;

    return tag_name.startsWith('v') ? tag_name.slice(1) : tag_name;
  }

  get_github_tags(owner: string, repo: string, opts: any) {
    return this.fetch_json(
      `https://api.github.com/repos/${owner}/${repo}/tags`,
      opts
    );
  }

  get_github_file_contents(owner: string, repo: string, path: string, opts) {
    let json = this.fetch_json(
      `https://api.github.com/repos/${owner}/${repo}/contents/${path}`,
      opts
    );

    // return Base64.decode64(json.content);
  }

  get_latest_github_commit_date(owner: string, repo: string, opts) {
    let commits = this.fetch_json(
      `https://api.github.com/repos/${owner}/${repo}/commits`,
      opts
    );

    let timestamp = commits[0].commit.author.date;
    return new Date(timestamp).getTime();
  }

  get_gitlab_tags(hostname: string, group: string, project: string, opts: any) {
    return this.fetch_json(
      `https://${hostname}/api/v4/projects/${group}%2F${project}/repository/tags`,
      opts
    );
  }
}
