import path from 'node:path';

const SCHEME_RGX = /^[^:\/?#]+:/;
const DATA_URL = 'data:';

// ss
export function getFixedUrl(url: string, rootPath: string = ''): string {
  return path.join(url, rootPath).replace(':/', '://');
}

/**
 * @description returns the normalized .base_url(url should end with '/')
 */
export function normalizeUrl(url: string) {
  return url.endsWith('/') ? url : url + '/';
}

/** contains hash link */
export function fragment_url_str(str: string) {
  return str[0] === '#';
}

export function data_url_str(str: string) {
  return str.startsWith(DATA_URL);
}

/**
 * @description 是否是相对路径
 */
export function relative_url_str(str: string): boolean {
  return !SCHEME_RGX.test(str) && !fragment_url_str(str) && !data_url_str(str);
}

export function absolute_url_str(str: string): boolean {
  return SCHEME_RGX.test(str);
}
