import { FilterFunc } from '../types';
import { remove } from './func';

export function defineFilter(fn: FilterFunc) {
  return fn;
}

/**
 * @description 判断当前是否在根页面
 */
export function isRootPage(url: string, base_url: string) {
  const flag = remove(url, base_url);
  return url === '' || flag === '' || flag === '/';
}
