import { describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import { toDocPath, toDocPathForDoc } from '../src/pipeline/path.js';

describe('toDocPath', () => {
  it('should map root page to index', () => {
    expect(toDocPath('https://babeljs.io/docs/', 'https://babeljs.io/docs/')).toBe(
      'index'
    );
  });

  it('should strip html suffix and base path', () => {
    expect(
      toDocPath(
        'https://react.dev/reference/react/',
        'https://react.dev/reference/react/createElement.html'
      )
    ).toBe('createElement');
  });

  it('should collapse index.html to parent directory', () => {
    expect(
      toDocPath(
        'https://example.com/docs/',
        'https://example.com/docs/guides/index.html'
      )
    ).toBe('guides');
  });

  it('should resolve path against the best matching baseUrl when multiple roots exist', () => {
    const doc: DocDefinition = {
      id: 'multi-root',
      name: 'Multi Root',
      baseUrl: 'https://example.com/docs/',
      baseUrls: ['https://example.com/api/'],
      startUrls: ['https://example.com/docs/'],
      transform: () => null
    };

    expect(toDocPathForDoc(doc, 'https://example.com/docs/guide/index.html')).toBe('guide');
    expect(toDocPathForDoc(doc, 'https://example.com/api/reference/create.html')).toBe(
      'reference/create'
    );
  });
});
