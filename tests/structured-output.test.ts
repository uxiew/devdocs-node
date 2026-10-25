import { load } from 'cheerio';
import { expect, it } from 'vitest';
import type { StructuredPageArtifact } from '../src/domain/contracts.js';
import { htmlToMarkdown } from '../src/markdown/html-to-markdown.js';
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

it('writes matching chunk representations and complete code through the crawl pipeline', async () => {
  const url = `${koaDefinition.baseUrl}api/context.md`;
  const code = ['first()', 'second()', 'third()', 'fourth()', 'fifth()'].join('\n\n');
  const outputs: StructuredPageArtifact[] = [];
  let html = '';
  let markdown = '';
  const writer = memoryWriter();
  writer.writePage = async (_docId, page) => { html = page.html; return 'context.html'; };
  writer.writeMarkdownPage = async (_docId, _path, body) => { markdown = body; return 'context.md'; };
  writer.writeStructuredPage = async (_docId, page) => { outputs.push(page); return 'context.sections.json'; };
  const report = await runDoc({
    doc: { ...koaDefinition, startUrls: [url] },
    fetcher: fixtureFetcher({ [url]: `<article class="markdown-body"><h1>Context</h1><h2 id="example">Example</h2><p>Before.</p><pre data-language="python">${code}</pre><p>After.</p></article>` }),
    writer, logger: quietLogger, structured: { maxParagraphs: 1 }
  });
  expect(report.failureCount).toBe(0);
  expect(outputs).toHaveLength(1);
  const [output] = outputs;
  expect(markdown).toBe(htmlToMarkdown(html));
  expect(output.markdown).toBe(markdown);
  expect(output.sectionCount).toBe(output.sections.length);
  expect(output.chunkCount).toBe(output.chunks.length);
  expect(output.chunks.map(chunk => chunk.order)).toEqual(output.chunks.map((_chunk, index) => index));
  for (const fragment of [...output.sections, ...output.chunks]) {
    expect(fragment.markdown).toBe(htmlToMarkdown(fragment.html));
  }
  const codeChunks = output.chunks.filter(chunk => load(chunk.html)('pre').length > 0);
  expect(codeChunks).toHaveLength(1);
  expect(load(codeChunks[0].html)('pre').text()).toBe(code);
  expect(codeChunks[0].markdown).toContain(`\`\`\`python\n${code}\n\`\`\``);
  expect(codeChunks[0].hasHeadingContext).toBe(true);
  expect(codeChunks[0].headingPath).toBe('api/context#example');
  expect(codeChunks[0].sourceSectionOrder).toBe(1);
});
