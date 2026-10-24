import expectedExports from '../scripts/package-consumer/public-exports.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import * as publicApi from '../src/index.js';

describe('public API surface', () => {
  it('should expose stable package-level entry points only', () => {
    expect(publicApi).toEqual(
      expect.objectContaining({
        FileArtifactWriter: expect.any(Function),
        HttpFetcher: expect.any(Function),
        LocalFileFetcher: expect.any(Function),
        ResilientFetcher: expect.any(Function),
        createBatchDocRunSummary: expect.any(Function),
        createDocRunSummary: expect.any(Function),
        createRuleBasedDocDefinition: expect.any(Function),
        createVersionedDoc: expect.any(Function),
        generateDocsManifest: expect.any(Function),
        getDocDefinition: expect.any(Function),
        htmlToMarkdown: expect.any(Function),
        listDocs: expect.any(Function),
        runDoc: expect.any(Function),
        runDocs: expect.any(Function)
      })
    );
  });

  it('should not expose internal scraper implementations or low-level pipeline helpers', () => {
    expect(publicApi).not.toHaveProperty('babelDefinition');
    expect(publicApi).not.toHaveProperty('reactDefinition');
    expect(publicApi).not.toHaveProperty('typescriptDefinition');
    expect(publicApi).not.toHaveProperty('debugPage');
    expect(publicApi).not.toHaveProperty('CrawlRunner');
    expect(publicApi).not.toHaveProperty('createGenericHtmlTransform');
    expect(publicApi).not.toHaveProperty('createRemoveNodesFilter');
  });

  it('retains the pre-snapshot runtime export set', () => {
    expect(Object.keys(publicApi).sort()).toEqual(expectedExports);
  });
});
