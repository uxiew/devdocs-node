import { describe, expect, it } from 'vitest';
import { runDoc } from '../src/runtime/run-doc.js';
import { debugPage } from '../src/runtime/debug-page.js';
import { manDefinition } from '../src/scrapers/man.js';
import { threeJsDefinition } from '../src/scrapers/threejs.js';
import { jqueryDefinition } from '../src/scrapers/jquery.js';
import { fixtureDoc, fixtureFetcher, memoryWriter, quietLogger } from './helpers/crawl-fixture.js';
describe('per-run scraper state', () => {
  it('K05: interleaved man runs keep their category maps independent', async () => {
    const writer = memoryWriter();
    const fetcher = (group: string) => fixtureFetcher({
      [manDefinition.startUrls[0]]: `<h1>Index</h1><h2>${group}</h2><a href="man2/open.html">open</a>`,
      [manDefinition.baseUrl + 'man2/open.html']: '<h1>open</h1><p>Fixture</p>'
    });
    let ranB = false;
    await runDoc({ doc: { ...manDefinition, id: 'a' }, fetcher: fetcher('Group A'), writer, logger: quietLogger,
      async observer(event) {
        if (!ranB && event.type === 'page:written') {
          ranB = true;
          await runDoc({ doc: { ...manDefinition, id: 'b' }, fetcher: fetcher('Group B'), writer, logger: quietLogger });
        }
      }
    });
    expect(writer.indices.get('a')?.find(entry => entry.path === 'man2/open')?.type).toBe('Group A');
  });

});

it('does not leak man categories into a later debug-page invocation', async () => {
  const writer = memoryWriter();
  const root = manDefinition.startUrls[0];
  const leaf = manDefinition.baseUrl + 'man2/open.html';
  await runDoc({ doc: manDefinition, writer, logger: quietLogger, fetcher: fixtureFetcher({
    [root]: '<h1>Index</h1><h2>Old Category</h2><a href="man2/open.html">open</a>', [leaf]: '<h1>open</h1>'
  }) });
  let category: string | undefined;
  await debugPage({ doc: manDefinition, target: leaf, fetcher: fixtureFetcher({ [leaf]: '<h1>open</h1>' }),
    writer: { ...memoryWriter(), async writePage(_id, page) { category = page.entries[0].type; return page.path; } } });
  expect(category).toBe('Linux manual page');
});

it('isolates Three.js discovery metadata between interleaved runs', async () => {
  const root = 'https://threejs.org/docs/index.html';
  const leaf = 'https://threejs.org/docs/pages/Vector3.html';
  const writer = memoryWriter();
  const fetcher = (group: string) => fixtureFetcher({
    [root]: `<div id="content"><h2>${group}</h2><ul><li><a href="Vector3.html">Vector3</a></li></ul></div>`,
    [leaf]: '<h1>Vector3</h1><p>Fixture</p>'
  });
  let ranB = false;
  await runDoc({ doc: { ...threeJsDefinition, id: 'a', startUrls: [root] }, fetcher: fetcher('Group A'), writer, logger: quietLogger,
    async observer(event) {
      if (!ranB && event.type === 'queue:add') {
        ranB = true;
        await runDoc({ doc: { ...threeJsDefinition, id: 'b', startUrls: [root] }, fetcher: fetcher('Group B'), writer, logger: quietLogger });
      }
    }
  });
  expect(writer.indices.get('a')?.find(entry => entry.path === 'api/Vector3')?.type).toBe('Group A');
});

it('isolates jQuery clean/entry state even when two runs use the same doc id and URL', async () => {
  const url = 'https://api.jquery.com/fixture';
  const doc = { ...jqueryDefinition, startUrls: [url] };
  const a = memoryWriter(), b = memoryWriter();
  const fetcher = (category: string) => fixtureFetcher({ [url]: `<main id="content"><article>
    <h1 class="entry-title">Fixture</h1><div class="entry-meta"><span class="category"><a>${category}</a></span></div>
    <p>Body</p></article></main>` });
  const reports = await Promise.all([
    runDoc({ doc, fetcher: fetcher('Ajax'), writer: a, logger: quietLogger }),
    runDoc({ doc, fetcher: fetcher('Events'), writer: b, logger: quietLogger })
  ]);
  expect(reports.every(report => report.failureCount === 0)).toBe(true);
  expect(a.indices.get(doc.id)?.[0]?.type).toBe('Ajax');
  expect(b.indices.get(doc.id)?.[0]?.type).toBe('Events');
});

it('shares one explicit state across all hooks, but not across runs or debug invocations', async () => {
  const states: unknown[] = [];
  const doc = fixtureDoc({
    processResponse: context => { states.push(context.runState); return true; },
    preParse: context => { states.push(context.runState); return context.html; },
    htmlFilters: [context => { states.push(context.runState); }],
    textFilters: [context => { states.push(context.runState); }],
    discoverLinks: context => { states.push(context.runState); return []; }
  });
  const originalTransform = doc.transform;
  doc.transform = context => { states.push(context.runState); return originalTransform(context); };
  const fetcher = fixtureFetcher({ [doc.baseUrl]: '<article><h1>Fixture</h1></article>' });
  await runDoc({ doc, fetcher, writer: memoryWriter(), logger: quietLogger });
  expect(states).toHaveLength(6);
  expect(states.every(state => state === states[0] && state instanceof Map)).toBe(true);
  const first = states[0];
  states.length = 0;
  await debugPage({ doc, fetcher, writer: memoryWriter() });
  expect(states).toHaveLength(6);
  expect(states.every(state => state === states[0] && state instanceof Map && state !== first)).toBe(true);
});
