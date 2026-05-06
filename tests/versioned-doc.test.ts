import { describe, expect, it } from 'vitest';
import type { DocDefinition } from '../src/domain/contracts.js';
import { flattenDocDefinitions, getDocDefinition, listDocs } from '../src/scrapers/registry.js';
import { viteVersionedDefinitions } from '../src/scrapers/vite.js';
import { vitestVersionedDefinitions } from '../src/scrapers/vitest.js';
import {
  createVersionedDoc,
  createVersionedDocs,
  toVersionSlug
} from '../src/scrapers/versioned-doc.js';

describe('versioned docs', () => {
  const baseDoc: DocDefinition = {
    id: 'react',
    name: 'React',
    slug: 'react',
    type: 'react',
    baseUrl: 'https://react.dev/',
    startUrls: ['https://react.dev/reference/react'],
    currentVersion: '19.2',
    transform: () => null
  };

  it('should generate version slugs like original DevDocs', () => {
    expect(toVersionSlug('19')).toBe('19');
    expect(toVersionSlug('C++')).toBe('cpp');
    expect(toVersionSlug('C# 9.0')).toBe('cs_9.0');
  });

  it('should create a single versioned doc with derived id and slug', () => {
    const doc = createVersionedDoc(baseDoc, {
      version: '18',
      release: '18.3.1',
      baseUrl: 'https://18.react.dev/',
      startUrls: ['https://18.react.dev/reference/react']
    });

    expect(doc).toMatchObject({
      id: 'react~18',
      baseId: 'react',
      slug: 'react~18',
      version: '18',
      release: '18.3.1',
      baseUrl: 'https://18.react.dev/'
    });
  });


  it('should pin resolveVersion to the variant release when provided', async () => {
    const doc = createVersionedDoc(baseDoc, {
      version: '18',
      release: '18.3.1',
      currentVersion: '18.3.1',
      baseUrl: 'https://18.react.dev/',
      startUrls: ['https://18.react.dev/reference/react']
    });

    await expect(doc.resolveVersion?.({ fetchText: async () => '', fetchJson: async () => ({}) } as never)).resolves.toBe('18.3.1');
  });

  it('should create multiple versioned docs and allow registry flattening', () => {
    const docs = createVersionedDocs(baseDoc, [
      {
        version: '18',
        release: '18.3.1',
        baseUrl: 'https://18.react.dev/',
        startUrls: ['https://18.react.dev/reference/react']
      },
      {
        version: '17',
        release: '17.0.2',
        baseUrl: 'https://17.reactjs.org/docs/',
        startUrls: ['https://17.reactjs.org/docs/hello-world.html']
      }
    ]);

    expect(docs.map((doc) => doc.id)).toEqual(['react~18', 'react~17']);
    expect(flattenDocDefinitions([baseDoc, docs]).map((doc) => doc.id)).toEqual([
      'react',
      'react~18',
      'react~17'
    ]);
  });

  it('should expose registered Vite and Vitest versioned docs', () => {
    expect(viteVersionedDefinitions.map((doc) => doc.id)).toEqual([
      'vite~7',
      'vite~6',
      'vite~5',
      'vite~4',
      'vite~3'
    ]);
    expect(vitestVersionedDefinitions.map((doc) => doc.id)).toEqual([
      'vitest~3',
      'vitest~2'
    ]);
    expect(getDocDefinition('vite~7')).toMatchObject({
      baseId: 'vite',
      version: '7',
      baseUrl: 'https://v7.vite.dev/'
    });
    expect(getDocDefinition('vitest~2')).toMatchObject({
      baseId: 'vitest',
      version: '2',
      baseUrl: 'https://v2.vitest.dev/'
    });
    expect(listDocs().some((doc) => doc.id === 'vite~3')).toBe(true);
    expect(listDocs().some((doc) => doc.id === 'vitest~3')).toBe(true);
  });
});
