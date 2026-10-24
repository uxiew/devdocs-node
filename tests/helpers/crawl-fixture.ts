import type { ArtifactWriter, DocDefinition, Fetcher, Logger, SearchEntry } from '../../src/domain/contracts.js';
import { createGenericHtmlTransform } from '../../src/pipeline/generic-html-transform.js';

export const quietLogger: Logger = { info() {}, warn() {} };

/** 构造离线页面图；没有配置的 URL 必须报错，不能意外访问外网。 */
export function fixtureFetcher(pages: Record<string, string>): Fetcher {
  return {
    async fetchText(url) {
      if (!(url in pages)) throw new Error(`Unexpected fixture URL: ${url}`);
      return pages[url];
    },
    async fetchJson<T>(url: string): Promise<T> {
      return JSON.parse(await this.fetchText(url)) as T;
    }
  };
}

export function fixtureDoc(overrides: Partial<DocDefinition> = {}): DocDefinition {
  return {
    id: 'fixture',
    name: 'Fixture',
    baseUrl: 'https://example.com/docs/',
    startUrls: ['https://example.com/docs/'],
    transform: createGenericHtmlTransform({ containerSelector: 'article' }),
    ...overrides
  };
}

/** 不引入磁盘等待，便于用可控时钟验证调度顺序。 */
export function memoryWriter(): ArtifactWriter & { indices: Map<string, SearchEntry[]> } {
  const indices = new Map<string, SearchEntry[]>();
  return {
    indices,
    async writePage(_id, page) { return `${page.path}.html`; },
    async writeMarkdownPage(_id, pagePath) { return `${pagePath}.md`; },
    async writeStructuredPage(_id, page) { return `${page.pagePath}.sections.json`; },
    async writeIndex(id, entries) { indices.set(id, entries); return 'index.json'; },
    async writeManifest() { return 'manifest.json'; },
    async writeMeta() { return 'meta.json'; }
  };
}
