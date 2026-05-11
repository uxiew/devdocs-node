import type { CrawlObservationEvent, Logger } from '../domain/contracts.js';

/**
 * @description 判断当前命令是否启用详细输出。
 * @param args CLI 参数。
 * @returns 是否启用 verbose。
 */
export function isVerboseEnabled(args: string[]): boolean {
  return args.includes('--verbose');
}

/**
 * @description 判断当前命令是否启用调试输出。
 * @param args CLI 参数。
 * @returns 是否启用 debug。
 */
export function isDebugEnabled(args: string[]): boolean {
  return args.includes('--debug');
}

/**
 * @description 创建 CLI 专用日志器。
 * info 默认静默，避免 JSON 报告 stdout 混入逐页抓取日志；warning 仍输出到 stderr。
 * @returns CLI 日志实现。
 */
export function createCliLogger(): Logger {
  return {
    info(): void {
      // Keep stdout machine-readable for JSON reports.
    },
    warn(message: string, metadata?: Record<string, unknown>): void {
      console.warn(message, metadata ?? {});
    }
  };
}

/**
 * @description 将抓取观测事件渲染为控制台文本。
 * - verbose 只关心写盘与跳过结果
 * - debug 会额外输出请求与队列流转
 * @param event 观测事件。
 * @param debug 是否启用 debug。
 */
export function printObservationEvent(
  event: CrawlObservationEvent,
  debug: boolean
): void {
  if (event.type === 'page:written') {
    console.log(
      `[write] ${event.docId} ${event.pagePath} entries=${event.entryCount} -> ${event.outputPaths.join(', ')}`
    );
    return;
  }

  if (event.type === 'artifact:written') {
    console.log(`[artifact] ${event.docId} ${event.artifact} -> ${event.outputPath}`);
    return;
  }

  if (event.type === 'page:skipped') {
    console.log(`[skip] ${event.docId} ${event.url} (${event.reason})`);
    return;
  }

  if (!debug) {
    return;
  }

  if (event.type === 'fetch:start') {
    console.log(`[fetch] ${event.docId} ${event.url}`);
    return;
  }

  if (event.type === 'fetch:error') {
    console.log(`[error] ${event.docId} ${event.url} ${event.message}`);
    return;
  }

  if (event.type === 'queue:add') {
    console.log(`[queue:add] ${event.docId} ${event.url} <= ${event.referrer}`);
    return;
  }

  if (event.type === 'queue:skip') {
    console.log(
      `[queue:skip] ${event.docId} ${event.url} <= ${event.referrer} (${event.reason})`
    );
  }
}
