import process from 'node:process';

// Only child-process tests load this fixture. Unknown URLs fail without network access.
const mode = process.env.DEVDOCS_TEST_MODE ?? 'success';
if (process.execArgv.includes('--import') || process.argv[1]?.endsWith('.ts')) {
  throw new Error('Compiled smoke must not start a TypeScript loader or source entry');
}
if (process.argv[1]?.endsWith('/cli.js') && mode.startsWith('summary:')) {
  const output = {
    missing: '',
    malformed: 'not json',
    incomplete: JSON.stringify({ ok: true, validation: { ok: true } })
  }[mode.slice('summary:'.length)];
  process.stdout.write(output ?? '');
  process.exit(0);
}

globalThis.fetch = async (input) => {
  const url = String(input);
  if (url === 'https://registry.npmjs.org/koa/latest') {
    if (mode === 'version-error') throw new Error('synthetic version failure');
    return new globalThis.Response(JSON.stringify({ version: '3.0.0' }));
  }
  if (!url.startsWith('https://github.com/koajs/koa/blob/v3.0.0/docs/')) {
    throw new Error(`Unexpected fixture URL: ${url}`);
  }
  if (mode === 'partial' && url.endsWith('/faq.md')) throw new Error('synthetic page failure');
  if (mode === 'empty') return new globalThis.Response('<p>Missing container</p>');
  const title = url.endsWith('/context.md') ? 'Context'
    : url.endsWith('/request.md') ? 'Request'
      : url.endsWith('/response.md') ? 'Response' : 'Guide';
  const headings = mode === 'insufficient' ? ''
    : [1, 2, 3, 4].map(i => `<h2 id="part${i}">Part ${i}</h2>`).join('');
  return new globalThis.Response(`<article class="markdown-body"><h1>${title}</h1>${headings}</article>`);
};
