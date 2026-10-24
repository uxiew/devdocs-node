import { load } from 'cheerio';
import { summarizeEntryTypes } from './entry-summary.js';
import { resolveSourceVersion } from './source-version.js';
import { validateRelativePath } from '../storage/safe-path.js';
import type {
  ArtifactWriter,
  CrawlObserver,
  DocDefinition,
  DocRunState,
  Fetcher,
  Logger,
  RunReport,
  SearchEntry,
  StructuredContentOptions
} from '../domain/contracts.js';
import {
  runDocHtmlFilters,
  runDocTextFilters,
  runPreParseHook,
  shouldProcessPage
} from './filter-stacks.js';
import {
  classifyDefaultDiscoveredLinks,
  canonicalizeDocUrl,
  discoverDocLinks,
  shouldVisitDocUrl
} from './crawl-support.js';
import { writePageOutputArtifacts } from './page-output.js';

/**
 * @description 抓取执行参数。
 */
export interface CrawlRunnerOptions {
  doc: DocDefinition;
  fetcher: Fetcher;
  writer: ArtifactWriter;
  logger: Logger;
  observer?: CrawlObserver;
  maxConcurrency?: number;
  structured?: StructuredContentOptions;
}

/**
 * @description 去重索引项。
 * @param entries 原始索引。
 * @returns 去重后的结果。
 */
function dedupeEntries(entries: SearchEntry[]): SearchEntry[] {
  const map = new Map<string, SearchEntry>();

  for (const entry of entries) {
    map.set(`${entry.path}:${entry.name}`, entry);
  }

  return [...map.values()].sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name));
}

/**
 * @description 抓取运行器。
 */
export class CrawlRunner {
  private readonly doc: DocDefinition;
  private readonly fetcher: Fetcher;
  private readonly writer: ArtifactWriter;
  private readonly logger: Logger;
  private readonly observer?: CrawlObserver;
  private readonly maxConcurrency: number;
  private readonly structuredOptions: StructuredContentOptions;

  /**
   * @description 创建抓取运行器。
   * @param options 运行参数。
   */
  constructor(options: CrawlRunnerOptions) {
    validateRelativePath(options.doc.id, false);
    this.doc = options.doc;
    this.fetcher = options.fetcher;
    this.writer = options.writer;
    this.logger = options.logger;
    this.observer = options.observer;
    this.maxConcurrency = options.maxConcurrency ?? 4;
    if (!Number.isInteger(this.maxConcurrency) || this.maxConcurrency < 1) {
      throw new Error('maxConcurrency must be a positive integer');
    }
    this.structuredOptions = options.structured ?? {};
  }

  /**
   * @description 把结构化抓取事件发送给外部观测器。
   * observer 是可选的，因此这里统一兜底，避免污染主执行逻辑。
   * @param event 观测事件。
   */
  private async emit(event: Parameters<NonNullable<CrawlObserver>>[0]): Promise<void> {
    await this.observer?.(event);
  }

  /**
   * @description 执行抓取。
   * @returns 运行报告。
   */
  async run(): Promise<RunReport> {
    const startedAt = new Date().toISOString();
    const runState: DocRunState = new Map();
    const outputPaths: string[] = [];
    const entries: SearchEntry[] = [];
    const queue = [...new Set(this.doc.startUrls.map((url) => canonicalizeDocUrl(this.doc, url)))];
    const scheduled = new Set<string>(queue);
    const failures: RunReport['failures'] = [];
    let visitedCount = 0;
    let pageCount = 0;
    let skippedCount = 0;
    let discoveredCount = 0;
    let dbSize = 0;

    const source = await resolveSourceVersion(this.doc, this.fetcher);
    const version = source.version;

    const processPage = async (url: string): Promise<void> => {
      visitedCount += 1;

      try {
        await this.emit({
          type: 'fetch:start',
          docId: this.doc.id,
          url
        });
        this.logger.info('Fetching page', { docId: this.doc.id, url });
        const fetchedHtml = await this.fetcher.fetchText(url);

        if (
          !(await shouldProcessPage({
            doc: this.doc,
            runState,
            url,
            html: fetchedHtml
          }))
        ) {
          skippedCount += 1;
          await this.emit({
            type: 'page:skipped',
            docId: this.doc.id,
            url,
            reason: 'processResponse'
          });
          return;
        }

        const html = await runPreParseHook({
          doc: this.doc,
          runState,
          url,
          html: fetchedHtml
        });
        /**
         * 发现链接和转换页面必须使用两份独立 DOM：
         * - discovery$ 保持接近原始/preParse 后 HTML，避免 htmlFilters 提前删掉待抓取链接
         * - transform$ 专注页面清理与结构提取
         */
        const transform$ = load(html);
        const discovery$ = load(html);

        await runDocHtmlFilters({
          doc: this.doc,
          runState,
          url,
          html,
          $: transform$
        }, this.doc.htmlFilters);

        const result = await this.doc.transform({
          doc: this.doc,
          runState,
          url,
          html,
          $: transform$
        });

        if (!result) {
          skippedCount += 1;
          await this.emit({
            type: 'page:skipped',
            docId: this.doc.id,
            url,
            reason: 'transform'
          });
        } else {
          const page = {
            ...result.page,
            html: await runDocTextFilters(this.doc, url, html, result.page, runState)
          };
          const written = await writePageOutputArtifacts(
            this.writer,
            this.doc.id,
            page,
            this.structuredOptions
          );
          outputPaths.push(...written.outputPaths);
          await this.emit({
            type: 'page:written',
            docId: this.doc.id,
            url,
            pagePath: page.path,
            outputPaths: written.outputPaths,
            entryCount: page.entries.length
          });
          entries.push(...page.entries);
          pageCount += 1;
          dbSize += Buffer.byteLength(page.html, 'utf8');
        }

        if (!this.doc.discoverLinks) {
          for (const link of classifyDefaultDiscoveredLinks({
            doc: this.doc,
            runState,
            url,
            html,
            $: discovery$
          })) {
            if (!link.accepted || !link.canonicalUrl) {
              const skipReason =
                link.reason === 'accepted' ? 'shouldVisit' : link.reason;
              await this.emit({
                type: 'queue:skip',
                docId: this.doc.id,
                url: link.resolvedUrl,
                referrer: url,
                reason: skipReason
              });
              continue;
            }

            if (scheduled.has(link.canonicalUrl)) {
              await this.emit({
                type: 'queue:skip',
                docId: this.doc.id,
                url: link.canonicalUrl,
                referrer: url,
                reason: 'duplicateScheduled'
              });
              continue;
            }

            queue.push(link.canonicalUrl);
            scheduled.add(link.canonicalUrl);
            discoveredCount += 1;
            await this.emit({
              type: 'queue:add',
              docId: this.doc.id,
              url: link.canonicalUrl,
              referrer: url
            });
          }
        } else {
          for (const discoveredUrl of await discoverDocLinks({
            doc: this.doc,
            runState,
            url,
            html,
            $: discovery$
          })) {
            const candidateUrl = canonicalizeDocUrl(this.doc, discoveredUrl);

            if (scheduled.has(candidateUrl)) {
              await this.emit({
                type: 'queue:skip',
                docId: this.doc.id,
                url: candidateUrl,
                referrer: url,
                reason: 'duplicateScheduled'
              });
              continue;
            }

            if (!shouldVisitDocUrl(this.doc, candidateUrl, url)) {
              await this.emit({
                type: 'queue:skip',
                docId: this.doc.id,
                url: candidateUrl,
                referrer: url,
                reason: 'shouldVisit'
              });
              continue;
            }

            queue.push(candidateUrl);
            scheduled.add(candidateUrl);
            discoveredCount += 1;
            await this.emit({
              type: 'queue:add',
              docId: this.doc.id,
              url: candidateUrl,
              referrer: url
            });
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push({ url, message });
        await this.emit({
          type: 'fetch:error',
          docId: this.doc.id,
          url,
          message
        });
        this.logger.warn('Failed to process page', {
          docId: this.doc.id,
          url,
          error: message
        });
      }
    };

    // 队列暂时为空不代表完成；在途页面仍可能发现新链接。
    const active = new Set<Promise<void>>();
    let fatal: { error: unknown } | undefined;
    try {
      while (queue.length > 0 || active.size > 0) {
        while (queue.length > 0 && active.size < this.maxConcurrency) {
          const url = queue.shift()!;
          const task = processPage(url)
            .catch((error: unknown) => { fatal ??= { error }; })
            .finally(() => active.delete(task));
          active.add(task);
        }
        if (active.size > 0) await Promise.race(active);
        // race 只返回首个结果；同一轮完成的其他任务也可能出现致命异常。
        if (fatal) throw fatal.error;
      }
    } finally {
      // hook 等不可恢复异常不能让调用已返回后还有任务继续写文件。
      await Promise.allSettled(active);
    }

    const dedupedEntries = dedupeEntries(entries);
    const indexPath = await this.writer.writeIndex(this.doc.id, dedupedEntries);
    outputPaths.push(indexPath);
    await this.emit({
      type: 'artifact:written',
      docId: this.doc.id,
      artifact: 'index',
      outputPath: indexPath
    });
    const manifestPath = await this.writer.writeManifest(this.doc.id, {
        id: this.doc.id,
        name: this.doc.name,
        baseUrl: this.doc.baseUrl,
        version,
        sourceVersion: version,
        sourceVersionOrigin: source.origin,
        attribution: this.doc.attribution,
        generatedAt: new Date().toISOString(),
        pageCount,
        entryCount: dedupedEntries.length,
        links: this.doc.links
      });
    outputPaths.push(manifestPath);
    await this.emit({
      type: 'artifact:written',
      docId: this.doc.id,
      artifact: 'manifest',
      outputPath: manifestPath
    });
    const metaPath = await this.writer.writeMeta(this.doc.id, {
        name: this.doc.name,
        slug: this.doc.slug ?? this.doc.id,
        type: this.doc.type,
        version: this.doc.version,
        attribution: this.doc.attribution,
        release: version,
        mtime: Math.floor(Date.now() / 1000),
        db_size: dbSize,
        links: this.doc.links,
        alias: this.doc.alias
      });
    outputPaths.push(metaPath);
    await this.emit({
      type: 'artifact:written',
      docId: this.doc.id,
      artifact: 'meta',
      outputPath: metaPath
    });

    const fetchStats = this.fetcher.getStats?.();

    return {
      docId: this.doc.id,
      startedAt,
      finishedAt: new Date().toISOString(),
      visitedCount,
      pageCount,
      successCount: pageCount,
      failureCount: failures.length,
      skippedCount,
      discoveredCount,
      cacheHitCount: fetchStats?.cacheHitCount ?? 0,
      retryCount: fetchStats?.retryCount ?? 0,
      failures,
      outputPaths,
      content: {
        entryCount: dedupedEntries.length,
        version,
        attribution: this.doc.attribution,
        paths: dedupedEntries.map(entry => entry.path).sort((a, b) => a.localeCompare(b)),
        types: summarizeEntryTypes(dedupedEntries)
      }
    };
  }
}
