import D from 'debug';
import { isUrl, load } from './utils/commonHelpers';
import { CheerioAPI } from 'cheerio';
const debug = D('loadedSource');

function getLoadedSource(source: string, request: any): Promise<CheerioAPI> {
  if (isUrl(source)) {
    debug('starting at: %s', source);
    return request(source).then((html) => load(html, source));
  } else if (source) {
    return Promise.resolve(load(source));
  }
  debug('%s is not a url or html. Skipping!', source);
  return Promise.resolve(load(''));
}

export { getLoadedSource };
