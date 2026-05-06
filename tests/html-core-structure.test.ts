import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from '../src/html-core/document.js';
import {
  extractHeadingSections,
  getFirstMatchedContainer,
  replaceIframesWithLinks,
  setRootHeadingText
} from '../src/html-core/structure.js';

describe('html-core/structure', () => {
  it('should return first matched container and set root heading text', () => {
    const document = createHtmlDocument(`
      <main><h1>Old Title</h1><p>Hello</p></main>
      <article><h1>Article</h1></article>
    `);
    const container = getFirstMatchedContainer(document.$, ['main', 'article']);

    setRootHeadingText(container, 'New Title');

    expect(container.get(0)).toBeDefined();
    expect(container.prop('tagName')).toBe('MAIN');
    expect(container.find('h1').first().text()).toBe('New Title');
  });

  it('should replace iframes with readable links', () => {
    const document = createHtmlDocument(`
      <main>
        <iframe src="https://example.com/embed"></iframe>
        <iframe></iframe>
      </main>
    `);

    replaceIframesWithLinks(document.$, 'main iframe');

    expect(document.$('iframe').length).toBe(0);
    expect(document.$('a.interactive-examples-link').attr('href')).toBe(
      'https://example.com/embed'
    );
  });

  it('should extract heading sections with custom filter and id resolution', () => {
    const document = createHtmlDocument(`
      <article>
        <h2 id="intro">Intro</h2>
        <h3><code id="api-useState">useState</code></h3>
        <h3>Ignored</h3>
      </article>
    `);

    const entries = extractHeadingSections(
      document.$,
      'article h2, article h3 code',
      'index',
      'Section',
      {
        filter: (node) => node.text().trim() !== 'Ignored'
      }
    );

    expect(entries).toEqual([
      { name: 'Intro', path: 'index#intro', type: 'Section' },
      { name: 'useState', path: 'index#api-useState', type: 'Section' }
    ]);
  });
});
