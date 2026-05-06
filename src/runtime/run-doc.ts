import type {
  ArtifactWriter,
  CrawlObserver,
  Fetcher,
  Logger,
  RunReport,
  StructuredContentOptions
} from '../domain/contracts.js';
import type { DocDefinition } from '../domain/contracts.js';
import { CrawlRunner } from './crawl-runner.js';

/**
 * @description 单次运行参数。
 */
export interface RunDocOptions {
  doc: DocDefinition;
  fetcher: Fetcher;
  writer: ArtifactWriter;
  logger?: Logger;
  observer?: CrawlObserver;
  maxConcurrency?: number;
  structured?: StructuredContentOptions;
}

/**
 * @description 创建默认控制台日志器。
 * @returns 日志实现。
 */
export function createConsoleLogger(): Logger {
  return {
    /**
     * @description 输出普通日志。
     * @param message 日志文本。
     * @param metadata 附加元数据。
     */
    info(message: string, metadata?: Record<string, unknown>): void {
      console.info(message, metadata ?? {});
    },
    /**
     * @description 输出警告日志。
     * @param message 日志文本。
     * @param metadata 附加元数据。
     */
    warn(message: string, metadata?: Record<string, unknown>): void {
      console.warn(message, metadata ?? {});
    }
  };
}

/**
 * @description 执行单个文档的抓取与产物输出。
 * @param options 运行参数。
 * @returns 运行报告。
 */
export async function runDoc(options: RunDocOptions): Promise<RunReport> {
  const runner = new CrawlRunner({
    doc: options.doc,
    fetcher: options.fetcher,
    writer: options.writer,
    logger: options.logger ?? createConsoleLogger(),
    observer: options.observer,
    maxConcurrency: options.maxConcurrency,
    structured: options.structured
  });

  return runner.run();
}
