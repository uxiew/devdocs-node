import { describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import { createHtmlDocument } from '../src/html-core/document.js';
import {
  collectScopedInternalLinks,
  rewriteInternalLinks
} from '../src/html-core/links.js';

const doc: DocDefinition = {
  id: 'fixture',
  name: 'Fixture',
  baseUrl: 'https://example.com/docs/',
  baseUrls: ['https://example.com/api/'],
  startUrls: ['https://example.com/docs/index.html'],
  canonicalizeUrl(url: string): string {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.search = '';
    return parsed.toString();
  },
  shouldVisit(url: string): boolean {
    return !url.endsWith('skip.html');
  },
  transform: () => null
};

describe('html-core/links', () => {
  it('should collect internal links within current doc scope', () => {
    const document = createHtmlDocument(`
      <article>
        <a href="./guide.html#intro">Guide</a>
        <a href="./skip.html">Skip</a>
        <a href="https://other.example.com/">External</a>
      </article>
    `);

    expect(
      collectScopedInternalLinks(
        document.$,
        doc,
        'https://example.com/docs/index.html',
        'a[href]'
      )
    ).toEqual([
      'https://example.com/docs/guide.html'
    ]);
  });

  it('should also collect links from secondary baseUrls', () => {
    const document = createHtmlDocument(`
      <article>
        <a href="https://example.com/api/reference.html">API</a>
      </article>
    `);

    expect(
      collectScopedInternalLinks(
        document.$,
        doc,
        'https://example.com/docs/index.html',
        'a[href]'
      )
    ).toEqual(['https://example.com/api/reference.html']);
  });

  it('should rewrite internal links into local relative paths', () => {
    const document = createHtmlDocument(`
      <article>
        <a href="./guide/setup.html#install">Guide</a>
        <a href="mailto:test@example.com">Mail</a>
      </article>
    `);

    rewriteInternalLinks(document.$, doc, 'https://example.com/docs/api/index.html');

    expect(document.$('a').first().attr('href')).toBe('api/guide/setup.html#install');
    expect(document.$('a').last().attr('href')).toBe('mailto:test@example.com');
  });

  it('should rewrite links with a custom output path resolver', () => {
    const document = createHtmlDocument(`
      <article>
        <a href="/docs/api.html#app">API</a>
        <a href="/docs/guide/setup.html#install">Guide</a>
      </article>
    `);

    rewriteInternalLinks(
      document.$,
      doc,
      'https://example.com/docs/api.html',
      'a[href]',
      {
        pathResolver(_doc, url): string {
          const pathname = new URL(url).pathname;
          return pathname.endsWith('/api.html')
            ? 'index'
            : pathname.replace(/^\/docs\//u, '').replace(/\.html$/u, '');
        }
      }
    );

    expect(document.$('a').first().attr('href')).toBe('#app');
    expect(document.$('a').last().attr('href')).toBe('guide/setup.html#install');
  });

  it('should rewrite links that cross different baseUrls into local relative paths', () => {
    const document = createHtmlDocument(`
      <article>
        <a href="https://example.com/api/reference/create.html#usage">Create</a>
      </article>
    `);

    rewriteInternalLinks(document.$, doc, 'https://example.com/docs/guide/index.html');

    expect(document.$('a').first().attr('href')).toBe('reference/create.html#usage');
  });
});
