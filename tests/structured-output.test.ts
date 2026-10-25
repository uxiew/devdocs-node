import { expect, it } from 'vitest';
import type { StructuredPageArtifact } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { koaDefinition } from '../src/scrapers/koa.js';
import { fixtureFetcher, memoryWriter, quietLogger } from './helpers/crawl-fixture.js';

it('keeps structured sections aligned with headings from the real Koa transformer', async () => {
  const url = `${koaDefinition.baseUrl}api/context.md`;
  let output: StructuredPageArtifact | undefined;
  const writer = memoryWriter();
  writer.writeStructuredPage = async (_docId, page) => { output = page; return 'context.sections.json'; };
  const report = await runDoc({
    doc: { ...koaDefinition, startUrls: [url] },
    fetcher: fixtureFetcher({
      [url]: '<article class="markdown-body"><h1>Context</h1>' +
        '<div class="markdown-heading"><h2>ctx.throw(msg)</h2><a class="anchor" href="#ctxthrow" id="user-content-ctxthrow">#</a></div>' +
        '<p>Throws an error.</p><h2 id="ctxassert">ctx.assert(value)</h2><p>Asserts a value.</p></article>'
    }),
    writer, logger: quietLogger
  });
  expect(report.failureCount).toBe(0);
  expect(report.pageCount).toBe(1);
  expect(writer.indices.get('koa')?.map(entry => entry.path)).toEqual(['api/context', 'api/context#ctxassert', 'api/context#ctxthrow']);
  expect(output?.structureVersion).toBe('v1');
  expect(output?.sections.map(section => section.path)).toEqual(['api/context', 'api/context#ctxthrow', 'api/context#ctxassert']);
  expect(output?.sections[1].markdown).toContain('Throws an error.');
  expect(output?.sections[1].markdown).not.toContain('Asserts a value.');
});
