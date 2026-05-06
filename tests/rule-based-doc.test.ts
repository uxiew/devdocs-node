import { load } from 'cheerio';
import { describe, expect, it } from 'vitest';
import type { PageTransformContext } from '../src/domain/contracts.js';
import { createRuleBasedDocDefinition } from '../src/scrapers/rule-based-doc.js';

describe('createRuleBasedDocDefinition', () => {
  it('should build a rule-driven doc definition with default internal link discovery', async () => {
    const doc = createRuleBasedDocDefinition({
      id: 'fixture-rules',
      name: 'Fixture Rules',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/index.html'],
      canonicalizeUrl: (url) => {
        const nextUrl = new URL(url);
        nextUrl.hash = '';
        nextUrl.search = '';
        return nextUrl.toString();
      },
      shouldVisit: (url) => !url.endsWith('skip.html'),
      discoverLinkSelector: 'article a[href]',
      transform: {
        container: 'article',
        pathResolver: () => 'index',
        cleanHtml: ({ $, container }) => {
          $('aside').remove();
          container.find('*').removeAttr('class');
          return container;
        },
        titleResolver: ({ container }) => container.find('h1').first().text().trim(),
        entryType: 'Guide',
        collectEntries: ({ pagePath }) => [
          {
            name: 'API',
            path: `${pagePath}#api`,
            type: 'Section'
          }
        ]
      }
    });

    const html = [
      '<html>',
      '  <body>',
      '    <article class="page">',
      '      <h1>Fixture Rules</h1>',
      '      <aside>Remove me</aside>',
      '      <p>Hello.</p>',
      '      <a href="guide.html">Guide</a>',
      '      <a href="skip.html">Skip</a>',
      '    </article>',
      '  </body>',
      '</html>'
    ].join('');
    const $ = load(html);
    const context: PageTransformContext = {
      doc,
      url: 'https://example.com/docs/index.html',
      html,
      $
    };

    const result = await doc.transform(context);
    const links = await doc.discoverLinks?.({
      doc,
      url: context.url,
      html,
      $: load(html)
    });

    expect(result?.page.path).toBe('index');
    expect(result?.page.title).toBe('Fixture Rules');
    expect(result?.page.html).not.toContain('Remove me');
    expect(result?.page.entries).toEqual([
      {
        name: 'Fixture Rules',
        path: 'index',
        type: 'Guide',
        description: undefined
      },
      {
        name: 'API',
        path: 'index#api',
        type: 'Section'
      }
    ]);
    expect(links).toEqual(['https://example.com/docs/guide.html']);
  });
});
