import D from 'debug';

const debug = D('Request');

export default function Request(crawler) {
  return function request(url) {
    return new Promise((resolve, reject) => {
      debug('fetching %s', url);
      crawler(url, (err, ctx) => {
        if (err) return reject(err);
        debug('got response for %s with status code: %s', ctx.url, ctx.status);
        resolve(ctx.body);
      });
    });
  };
}
