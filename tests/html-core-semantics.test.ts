import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from '../src/html-core/document.js';
import {
  annotateLists,
  annotateTables,
  ensureHeadingIds,
  normalizeAdmonitions,
  normalizeHeadingHierarchy,
  slugifyHeadingText
} from '../src/html-core/semantics.js';

describe('html-core/semantics', () => {
  it('should slugify heading text for stable ids', () => {
    expect(slugifyHeadingText('createElement API')).toBe('create-element-api');
    expect(slugifyHeadingText('  useState()  ')).toBe('use-state');
  });

  it('should ensure heading ids and normalize heading hierarchy', () => {
    const document = createHtmlDocument(`
      <article>
        <h1>Root Title</h1>
        <h4>Deep Section</h4>
        <h6>Too Deep</h6>
      </article>
    `);

    ensureHeadingIds(document.$, 'article');
    normalizeHeadingHierarchy(document.$, 'article');

    expect(document.$('h1').attr('id')).toBe('root-title');
    expect(document.$('h2').length).toBe(1);
    expect(document.$('h3').length).toBe(1);
    expect(document.$('article h2').text()).toBe('Deep Section');
    expect(document.$('article h3').text()).toBe('Too Deep');
  });

  it('should annotate admonitions, tables and lists', () => {
    const document = createHtmlDocument(`
      <main>
        <div class="notecard warning">
          <strong>Warning</strong>
          <p>Be careful.</p>
        </div>
        <table>
          <tr><th>Name</th><th>Type</th></tr>
          <tr><td>foo</td><td>bar</td></tr>
        </table>
        <ul><li>One</li><li>Two</li></ul>
      </main>
    `);

    normalizeAdmonitions(document.$, 'main .notecard');
    annotateTables(document.$, 'main table');
    annotateLists(document.$, 'main ul');

    expect(document.$('.notecard').attr('data-callout')).toBe('warning');
    expect(document.$('.notecard').attr('data-callout-title')).toBe('Warning');
    expect(document.$('table').attr('data-block-type')).toBe('table');
    expect(document.$('table').attr('data-column-count')).toBe('2');
    expect(document.$('ul').attr('data-list-kind')).toBe('unordered');
    expect(document.$('ul').attr('data-item-count')).toBe('2');
  });
});
