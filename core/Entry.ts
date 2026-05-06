import path from 'node:path';
import { Options } from '../types';
import { downcase } from '../utils/func';
import Doc from './Doc';
import Scissor from './Scissor';

export default class Entry extends Scissor {
  private _name!: string;
  private _type!: string | null;
  private _doc!: Doc;

  //  just name for title
  get name() {
    return this._name ?? (this._name = this.get_name());
  }
  //  which type
  get type() {
    return this._type ?? (this._type = this.get_type() || null);
  }

  // path to save
  get path() {
    // const dir = path.join(this.type ?? '', downcase(this.subpath));
    const dir = downcase(this.subpath);
    return this.root_page ? 'index' : dir;
  }

  get doc() {
    return this._doc;
  }

  get store() {
    return this.doc.store;
  }

  constructor(options: Options) {
    super();
    this.options = options;
  }

  /**
   * @description 初始化当前页面的Entry结构
   */
  init(doc: Doc) {
    this._doc = doc;
    this.$ = this.doc.$;
    this.url = this.doc.url;

    if (this.root_page) return;
    this._name = this.get_name();
    this._type = this.get_type() || null;
  }

  /**
   * @description 路径名称
   */
  get_name() {
    return this.store.getEntryByUrl(this.options.url!)?.name ?? '';
  }
  /**
   * @description 属于哪个类型下
   * 允许用户不返回值
   */
  get_type(): string | void {
    return path.dirname(this.doc.slug);
  }

  // no cache
  get additional_entries(): {}[] {
    return [];
  }

  include_default_entry() {
    return this.type;
  }

  toJSON() {
    return {
      name: this.name,
      // 不好获取
      // description: this.$('meta[name="description"]').attr('content')
      path: this.path, // babel-cli/index
      type: this.type,
      url: this.url,
      additional_entries: this.additional_entries
    };
  }
}
