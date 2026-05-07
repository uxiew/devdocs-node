/**
 * @packageDocumentation
 * devdocs-node 的包级公开 API。
 *
 * 这里只导出稳定契约与高层编排能力；HTML 清洗、站点专用 scraper、
 * crawl runner 内部步骤等实现细节应通过模块内直接引用，不作为包级 API 承诺。
 */

export * from './domain/contracts.js';

export * from './fetcher/cache-store.js';
export * from './fetcher/http-fetcher.js';
export * from './fetcher/local-file-fetcher.js';
export * from './fetcher/resilient-fetcher.js';

export * from './markdown/index.js';

export * from './runtime/batch-report.js';
export * from './runtime/run-doc.js';
export * from './runtime/run-docs.js';
export * from './runtime/run-summary.js';

export * from './scrapers/hydrate-docs.js';
export * from './scrapers/registry.js';
export * from './scrapers/rule-based-doc.js';
export * from './scrapers/versioned-doc.js';

export * from './storage/docs-manifest.js';
export * from './storage/file-artifact-writer.js';
export * from './storage/read-manifest.js';

export * from './updates/check-updates.js';
export * from './updates/format-report.js';
