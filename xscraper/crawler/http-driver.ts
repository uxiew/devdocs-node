import superagentProxyWrapper from 'superagent-proxy';
const superagent = superagentProxyWrapper(require('superagent'));
import { fetch } from 'undici';

//TODO maybe use undici[https://github.com/nodejs/undici"] instead

/**
 * Default HTTP driver
 *
 * @param {Object} opts
 * @return {Function}
 */
export default function driver(opts = {}) {
  const agent = superagent.agent(opts);
  const proxy = process.env.HTTP_PROXY || process.env.http_proxy || null;

  return async function http_driver(ctx, fn) {
    // let get = agent.get(ctx.url);

    // if (proxy) {
    //   get = get.proxy(proxy);
    // }

    try {
      const res = await fetch(ctx.url, {
        headers: ctx.headers
      });

      if (!res.ok) return fn(res.statusText);

      ctx.status = res.status;
      ctx.set(res.headers);

      ctx.body =
        'application/json' == ctx.type ? await res.json() : await res.text();

      // update the URL if there were redirects
      if (res.redirected) ctx.url = res.url;
      return fn(null, ctx);
    } catch (reason) {
      console.log(reason);
      return fn(reason);
    }
  };
}
