import { load } from 'cheerio';
import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from '../src/markdown/html-to-markdown.js';
import { chunkSections, extractChunksFromHtml, extractSectionsFromHtml } from '../src/structured/sections.js';

const page = { pagePath: 'guide', pageTitle: 'Guide' };

describe('chunks are fragments, not repeated sections', () => {
  it('partitions HTML paragraphs once and derives matching Markdown and text', () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) => `Paragraph${i} has distinct content.`);
    const html = '<h2 id="api">API</h2>' + paragraphs.map(text => `<p>${text}</p>`).join('');
    const chunks = extractChunksFromHtml(html, page, { maxChars: 65, maxParagraphs: 2, includeHeadingContext: false });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flatMap(chunk => {
      const $ = load(chunk.html);
      return $('p').map((_i, node) => $(node).text()).get();
    })).toEqual(paragraphs);
    expect(chunks.reduce((total, chunk) => total + chunk.html.length, 0)).toBe(html.length);
    for (const chunk of chunks) {
      expect(chunk.markdown).toBe(htmlToMarkdown(chunk.html));
      const $ = load(chunk.html, null, false);
      expect(chunk.text).toBe($.root().children().map((_i, node) => $(node).text()).get().join(' '));
      expect(chunk.hasHeadingContext).toBe(false);
    }
  });

  it('injects heading context into HTML as well, escaping the title', () => {
    const chunks = extractChunksFromHtml('<h2 id="api">A &lt;B&gt; &amp; C</h2><p>First.</p><p>Second.</p>', page, { maxParagraphs: 1 });
    expect(chunks).toHaveLength(3);
    for (const [index, chunk] of chunks.entries()) {
      const $ = load(chunk.html);
      expect($('h2').text()).toBe('A <B> & C');
      expect($('b')).toHaveLength(0);
      expect(chunk.markdown).toBe(htmlToMarkdown(chunk.html));
      expect(chunk.hasHeadingContext).toBe(index > 0);
      expect(chunk.headingPath).toBe('guide#api');
      expect(chunk.chunkIndex).toBe(index);
      expect(chunk.sourceSectionOrder).toBe(0);
    }
  });

  it('includes heading context in character and token budgets when blocks can fit', () => {
    const chunks = extractChunksFromHtml('<h2 id="api">Context</h2><p>First paragraph.</p><p>Second paragraph.</p><p>Third paragraph.</p>', page,
      { maxChars: 30, maxTokens: 8, maxParagraphs: 4 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(30);
      expect(chunk.estimatedTokens).toBeLessThanOrEqual(8);
      expect(chunk.markdown).toBe(htmlToMarkdown(chunk.html));
    }
  });

  it('preserves semantic blocks instead of splitting their Markdown paragraphs', () => {
    const html = '<h2 id="api">API</h2>' +
      '<div><p>Before.</p><div data-callout="note"><p>Note one.</p><p>Note two.</p></div></div>' +
      '<ul><li>First item.</li><li>Second item.</li></ul>' +
      '<table><tbody><tr><td>Cell one.</td><td>Cell two.</td></tr></tbody></table><p>After.</p>';
    const chunks = extractChunksFromHtml(html, page, { maxParagraphs: 1, includeHeadingContext: false });
    for (const selector of ['[data-callout]', 'ul', 'table']) {
      const containing = chunks.filter(chunk => load(chunk.html)(selector).length > 0);
      expect(containing).toHaveLength(1);
      expect(containing[0].markdown).toBe(htmlToMarkdown(containing[0].html));
    }
    expect(chunks.map(chunk => chunk.text).join(' ')).toContain('Before.');
    expect(chunks.map(chunk => chunk.text).join(' ')).toContain('After.');
  });

  it('preserves inline spacing and emits no chunks for empty input', () => {
    const chunks = extractChunksFromHtml('<div><span>one</span> <span>two</span></div>', page);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe('one two');
    expect(chunks[0].markdown).toBe('one two\n');
    expect(chunkSections([])).toEqual([]);
  });
});

describe('code blocks are indivisible chunk content', () => {
  const code = ['first()', 'second()', 'third()', 'fourth()', 'fifth()'].join('\n\n');

  it('keeps code containing five paragraphs whole with default options', () => {
    const chunks = extractChunksFromHtml(`<article><h2 id="code">Code</h2><pre data-language="python">${code}</pre></article>`, page);
    expect(chunks).toHaveLength(1);
    expect(load(chunks[0].html)('pre').text()).toBe(code);
    expect(chunks[0].markdown).toContain(`\`\`\`python\n${code}\n\`\`\``);
    expect(chunks[0].markdown.match(/^```/gm)).toHaveLength(2);
  });

  it('keeps an oversized pre whole rather than cutting it to satisfy a soft limit', () => {
    const chunks = extractChunksFromHtml(`<h2 id="code">Code</h2><pre><code class="language-python">${code}</code></pre><p>After.</p>`, page,
      { maxChars: 10, maxTokens: 2, maxParagraphs: 1, includeHeadingContext: false });
    const codeChunks = chunks.filter(chunk => load(chunk.html)('pre').length > 0);
    expect(codeChunks).toHaveLength(1);
    expect(load(codeChunks[0].html)('code').text()).toBe(code);
    expect(codeChunks[0].estimatedTokens).toBeGreaterThan(2);
    expect(codeChunks[0].markdown).toBe(`\`\`\`python\n${code}\n\`\`\`\n`);
    expect(chunks.at(-1)?.text).toBe('After.');
  });

  it('does not mutate supplied sections on repeated calls', () => {
    const sections = extractSectionsFromHtml(`<h2 id="code">Code</h2><pre data-language="python">${code}</pre>`, page);
    const original = structuredClone(sections);
    const options = { maxParagraphs: 1 };
    expect(chunkSections(sections, options)).toEqual(chunkSections(sections, options));
    expect(sections).toEqual(original);
  });

  it('keeps literal Markdown fences inside a code chunk', () => {
    const code = 'before()\n```\nafter()';
    const chunks = extractChunksFromHtml(`<pre data-language="md">${code}</pre>`, page, { maxChars: 1 });
    expect(chunks).toHaveLength(1);
    expect(load(chunks[0].html)('pre').text()).toBe(code);
    expect(chunks[0].markdown).toBe(`\`\`\`\`md\n${code}\n\`\`\`\`\n`);
  });
});
