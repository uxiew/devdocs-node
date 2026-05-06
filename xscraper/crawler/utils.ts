export function range(from = 0, to = from) {
  from = from || 0;
  to = to || from;

  return function () {
    return Math.floor(Math.random() * (to - from + 1) + from);
  };
}

export function rate_limit(requests = Infinity, rate = 0) {
  requests = requests || Infinity;
  rate = rate || 0;

  rate = Math.round(rate / requests);
  let waiting = 0;
  let called: Date = new Date();
  const tids: any[] = [];

  return function _rate_limit(fn = null) {
    // clear all timeouts if _rate_limit(0)
    if (0 === fn) return tids.forEach(clearTimeout), 0;

    const calling = new Date();
    // @ts-ignore
    const delta = calling - called;
    const free = delta > rate && !waiting;

    if (free) {
      called = calling;
      return 0;
    } else {
      const wait = rate - delta + waiting++ * rate;
      timer(wait);
      return wait;
    }

    function timer(ms) {
      tids[tids.length] = setTimeout(() => {
        called = new Date();
        waiting--;
      }, ms);
    }
  };
}
