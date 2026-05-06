import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from '../src/html-core/document.js';
import type { PageTransformContext } from '../src/domain/contracts.js';
import {
  createCleanupClassTokensFilter,
  createRemoveAttributesFilter,
  createRemoveNodesFilter,
  createReplaceIframesWithLinksFilter,
  createStripAttributesFilter,
  createUnwrapNodesFilter
} from '../src/runtime/html-filters.js';
import { normalizeHtmlFilter } from '../src/runtime/filter-definitions.js';

/**
 * @description 构造最小页面上下文，便于直接测试 named HTML filters。
 * @param html 原始 HTML。
 * @returns 页面转换上下文。
 */
function createContext(html: string): PageTransformContext {
  const document = createHtmlDocument(html);

  return {
    doc: {
      id: 'fixture-doc',
      name: 'Fixture Doc',
      baseUrl: 'https://example.com/docs/',
      startUrls: ['https://example.com/docs/'],
      transform: () => null
    },
    url: 'https://example.com/docs/',
    html,
    $: document.$
  };
}

describe('runtime/html-filters', () => {
  it('should expose stable names for reusable named filters', () => {
    expect(normalizeHtmlFilter(createRemoveNodesFilter(['.anchor'])).name).toBe('removeNodes');
    expect(
      normalizeHtmlFilter(createStripAttributesFilter('article', ['style'])).name
    ).toBe('stripAttributes');
    expect(normalizeHtmlFilter(createUnwrapNodesFilter('header')).name).toBe('unwrapNodes');
    expect(
      normalizeHtmlFilter(createRemoveAttributesFilter('img', ['style'])).name
    ).toBe('removeAttributes');
    expect(
      normalizeHtmlFilter(
        createCleanupClassTokensFilter('[class]', /css-[^ ]+(\b|$)/g)
      ).name
    ).toBe('cleanupClassTokens');
    expect(normalizeHtmlFilter(createReplaceIframesWithLinksFilter()).name).toBe(
      'replaceIframesWithLinks'
    );
  });

  it('should apply reusable html filters without changing existing DOM helper semantics', async () => {
    const context = createContext(`
      <article style="color:red">
        <header><h1 class="css-abc title">Hello</h1></header>
        <p class="css-def body" style="font-weight:bold" data-x="1">Body</p>
        <a class="anchor" href="#hello">#</a>
      </article>
    `);

    const filters = [
      createRemoveNodesFilter(['a.anchor'], 'removeAnchors'),
      createUnwrapNodesFilter('header', 'unwrapHeader'),
      createStripAttributesFilter('article', ['style'], 'stripInlineStyles'),
      createRemoveAttributesFilter('p', ['data-x'], 'stripParagraphData'),
      createCleanupClassTokensFilter('[class]', /css-[^ ]+(\b|$)/g, 'cleanupRuntimeClasses')
    ];

    for (const [index, filter] of filters.entries()) {
      await normalizeHtmlFilter(filter, 'htmlFilter', index).handler(context);
    }

    expect(context.$('a.anchor').length).toBe(0);
    expect(context.$('article > h1').length).toBe(1);
    expect(context.$('article').attr('style')).toBeUndefined();
    expect(context.$('p').attr('style')).toBeUndefined();
    expect(context.$('p').attr('data-x')).toBeUndefined();
    expect(context.$('h1').attr('class')).toBe('title');
    expect(context.$('p').attr('class')).toBe('body');
  });

  it('should replace iframe nodes with readable links', async () => {
    const context = createContext(`
      <article>
        <iframe src="https://example.com/embed/demo"></iframe>
      </article>
    `);

    await normalizeHtmlFilter(
      createReplaceIframesWithLinksFilter(
        'iframe',
        'Open demo',
        'example-link',
        'replaceExampleIframes'
      )
    ).handler(context);

    expect(context.$('iframe').length).toBe(0);
    expect(context.$('a.example-link').attr('href')).toBe('https://example.com/embed/demo');
    expect(context.$('a.example-link').text()).toBe('Open demo');
  });
});
