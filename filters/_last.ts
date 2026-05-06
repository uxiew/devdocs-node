import path from 'node:path';
import fse from 'fs-extra';
import { defineFilter } from '../utils/helper';
import debug from 'debug';
import { FilterContext } from '../types';
import { INDEX_FILENAME } from '../core/configs';

// 文档采集保存目录
const target_dir = 'website/public/docs';

function getPath(filepath: string) {
  return path.join(path.join(process.cwd(), target_dir), filepath);
}

function buildPage(context: FilterContext) {
  const { store, url, html, root_page } = context;
  const filepath =
    (root_page ? 'index' : store.getEntryByUrl(url).path) + '.html';
  fse.outputFile(getPath(filepath), html || '');
}

// TODO 构建 json 文件
function buildJSON(context: FilterContext) {
  const { store, url } = context;

  fse.outputJson(getPath(INDEX_FILENAME), store.getEntryByUrl(url), {
    flag: 'a'
  });
}

/**
 * @description last for build page or generate some json files
 */
export default defineFilter(function _$last() {
  debug('lastTask')('build', this.url);

  buildPage(this);
  buildJSON(this);
});
