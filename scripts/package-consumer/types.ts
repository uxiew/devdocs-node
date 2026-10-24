import {
  createMarkdownConverter, createRuleBasedDocDefinition, FileArtifactWriter,
  LocalFileFetcher, runDoc, HttpFetcher, MemoryCacheStore, ResilientFetcher
} from 'devdocs-node';
import type { DocDefinition, Fetcher, RunReport, RuleBasedDocTransformOptions } from 'devdocs-node';

const transform: RuleBasedDocTransformOptions = {
  container: context => context.$('article'),
  cleanHtml: context => { context.container.find('script').remove(); },
  titleResolver: context => context.container.text()
};
const doc: DocDefinition = createRuleBasedDocDefinition({
  id: 'consumer', name: 'Consumer', baseUrl: 'https://package.invalid/',
  startUrls: ['https://package.invalid/'], transform
});
const fetcher: Fetcher = new LocalFileFetcher({ baseUrl: doc.baseUrl, sourceDir: 'mirror' });
const report: RunReport = await runDoc({ doc, fetcher, writer: new FileArtifactWriter('output') });
const count: number = report.pageCount;
const markdown: string = createMarkdownConverter().turndown('<p>Consumer</p>');
const network: Fetcher = new ResilientFetcher(new HttpFetcher(), { cacheStore: new MemoryCacheStore() });
void network.fetchText(doc.baseUrl, { method: 'HEAD', signal: new AbortController().signal });
// @ts-expect-error 公共参数不能退化成 any。
void network.fetchText(123);
// @ts-expect-error 不允许绕过根入口导入内部实现。
await import('devdocs-node/dist/index.js');
void [count, markdown];
