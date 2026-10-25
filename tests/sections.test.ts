import { describe, expect, it } from 'vitest';
import {
  chunkSections,
  extractChunksFromHtml,
  extractSectionsFromHtml
} from '../src/structured/sections.js';

describe('extractSectionsFromHtml', () => {
  it('should split normalized html into heading-based sections with markdown', () => {
    const sections = extractSectionsFromHtml(
      [
        '<h1 id="array-of">Array.of()</h1>',
        '<p>Creates an array.</p>',
        '<h2 id="syntax">Syntax</h2>',
        '<pre data-language="js">Array.of(1, 2, 3)</pre>',
        '<h2 id="examples">Examples</h2>',
        '<div data-callout="warning" data-callout-title="Warning"><p>Experimental.</p></div>',
        '<ul data-block-type="list"><li>First</li><li>Second</li></ul>'
      ].join(''),
      {
        pagePath: 'Global_Objects/Array/of',
        pageTitle: 'Array.of()'
      }
    );

    expect(sections).toHaveLength(3);
    expect(sections[0]).toMatchObject({
      order: 0,
      title: 'Array.of()',
      level: 1,
      path: 'Global_Objects/Array/of#array-of'
    });
    expect(sections[0].estimatedTokens).toBeGreaterThan(0);
    expect(sections[0].wordCount).toBeGreaterThan(0);
    expect(sections[0].markdown).toContain('Creates an array.');
    expect(sections[1].markdown).toContain('```js');
    expect(sections[1].path).toBe('Global_Objects/Array/of#syntax');
    expect(sections[2].markdown).toContain('> [!WARNING]');
    expect(sections[2].markdown).toContain('- First');
    expect(sections[2].text).toContain('Experimental.');
  });

  it('should keep pre-heading intro content as a root section', () => {
    const sections = extractSectionsFromHtml('<p>Intro text.</p><h2 id="api">API</h2><p>Details</p>', {
      pagePath: 'index',
      pageTitle: 'Home'
    });

    expect(sections).toHaveLength(2);
    expect(sections[0].title).toBe('Home');
    expect(sections[0].path).toBe('index');
    expect(sections[0].markdown).toContain('Intro text.');
    expect(sections[1].title).toBe('API');
    expect(sections[1].path).toBe('index#api');
  });

  it('should split long sections into chunks', () => {
    const sections = extractSectionsFromHtml(
      '<h1 id="intro">Intro</h1><p>Alpha beta gamma delta.</p><p>Epsilon zeta eta theta.</p><p>Iota kappa lambda mu.</p>',
      {
        pagePath: 'index',
        pageTitle: 'Home'
      }
    );
    const chunks = chunkSections(sections, { maxChars: 40 });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].path).toBe('index#intro');
    expect(chunks[1].path).toBe('index#intro::chunk-2');
    expect(chunks[0].sectionTitle).toBe('Intro');
    expect(chunks[0].headingPath).toBe('index#intro');
    expect(chunks[0].summary.length).toBeGreaterThan(0);
    expect(chunks[1].hasHeadingContext).toBe(true);
    expect(chunks[1].estimatedTokens).toBeGreaterThan(0);
    expect(chunks[1].markdown).toContain('# Intro');
  });

  it('should extract chunks from html directly', () => {
    const chunks = extractChunksFromHtml(
      '<h2 id="api">API</h2><p>One.</p><p>Two.</p><p>Three.</p>',
      {
        pagePath: 'index',
        pageTitle: 'Home'
      },
      { maxChars: 10 }
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].title).toBe('API');
  });

  it('should also split by paragraph count when configured', () => {
    const sections = extractSectionsFromHtml(
      '<h2 id="api">API</h2><p>One.</p><p>Two.</p><p>Three.</p>',
      {
        pagePath: 'index',
        pageTitle: 'Home'
      }
    );
    const chunks = chunkSections(sections, { maxChars: 500, maxParagraphs: 2 });

    expect(chunks.length).toBe(2);
    expect(chunks[1].path).toBe('index#api::chunk-2');
  });

  it('should also split by estimated token count when configured', () => {
    const sections = extractSectionsFromHtml(
      '<h2 id="api">API</h2><p>Alpha beta gamma delta epsilon zeta eta theta iota kappa.</p>',
      {
        pagePath: 'index',
        pageTitle: 'Home'
      }
    );
    const chunks = chunkSections(sections, { maxChars: 500, maxParagraphs: 5, maxTokens: 3 });

    expect(chunks.length).toBe(2);
    expect(chunks[1].hasHeadingContext).toBe(true);
  });
});

describe('section container boundaries', () => {
  it('finds headings through nested layout containers and preserves intro content', () => {
    const sections = extractSectionsFromHtml(
      '<main><article><p>Intro &lt;tag&gt; &amp; text.</p><section><div><h2 id="api">API</h2></div>' +
      '<p>Details.</p><section><h3 id="usage">Usage</h3><p>Example.</p></section></section></article></main>',
      { pagePath: 'guide', pageTitle: 'Guide' }
    );
    expect(sections.map(section => section.path)).toEqual(['guide', 'guide#api', 'guide#usage']);
    expect(sections.map(section => section.order)).toEqual([0, 1, 2]);
    expect(sections[0].html).toBe('<p>Intro &lt;tag&gt; &amp; text.</p>');
    expect(sections[1].html).toBe('<h2 id="api">API</h2><p>Details.</p>');
    expect(sections[2].html).toBe('<h3 id="usage">Usage</h3><p>Example.</p>');
  });

  it('honors rootSelector and does not unwrap semantic callouts', () => {
    const sections = extractSectionsFromHtml(
      '<aside><h1>Outside</h1></aside><div id="content"><article><h2 id="api">API</h2>' +
      '<section data-callout="warning"><h3>Caution</h3><p>Keep together.</p></section></article></div>',
      { pagePath: 'guide', rootSelector: '#content' }
    );
    expect(sections).toHaveLength(1);
    expect(sections[0].path).toBe('guide#api');
    expect(sections[0].html).toContain('<section data-callout="warning">');
    expect(sections[0].markdown).toContain('> [!WARNING]');
    expect(sections[0].text).not.toContain('Outside');
  });

  it('preserves escaped bare text while ignoring empty containers', () => {
    const sections = extractSectionsFromHtml('<article>Text &lt;literal&gt; <strong>bold</strong></article>', { pagePath: 'index' });
    expect(sections[0].html).toBe('Text &lt;literal&gt; <strong>bold</strong>');
    expect(extractSectionsFromHtml('<article><span>one</span> <span>two</span></article>', { pagePath: 'index' })[0].markdown).toBe('one two\n');
    expect(extractSectionsFromHtml('<article><div> \n </div></article>', { pagePath: 'index' })).toEqual([]);
    expect(extractSectionsFromHtml('', { pagePath: 'index' })).toEqual([]);
  });
});
