export function resolve(specifier, context, nextResolve) {
  if (/\/cli\/commands\.[jt]s$/.test(specifier)) {
    throw new Error('Help must not load command runtime or scraper registry');
  }
  return nextResolve(specifier, context);
}
