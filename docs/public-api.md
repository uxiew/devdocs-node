# 公开 API 边界

> 最后更新：2026-05-09（Asia/Shanghai）

`src/index.ts` 是包级公开入口，`package.json` 的 `exports` 只开放根入口，只导出稳定契约与高层编排能力。站点专用 scraper、HTML 低层清洗工具、调试实现和 crawl runner 内部步骤不从包入口导出，避免把内部实现误承诺为长期 API。

## 导出范围

| 范围 | 代表导出 | 说明 |
| --- | --- | --- |
| 核心契约 | `DocDefinition`、`Fetcher`、`ArtifactWriter`、`RunReport` | 定义文档、抓取、写入、运行报告边界 |
| Fetcher | `HttpFetcher`、`LocalFileFetcher`、`ResilientFetcher`、cache store | 用于真实网络、本地镜像、缓存与重试 |
| 运行编排 | `runDoc`、`runDocs`、`createDocRunSummary`、`createBatchDocRunSummary` | 对外可复用的抓取执行与压测摘要入口 |
| 文档注册 | `listDocs`、`getDocDefinition`、`getDocDefinitions` | 获取当前已迁移文档定义 |
| 扩展辅助 | `createRuleBasedDocDefinition`、`createVersionedDoc(s)` | 新增常见文档或版本化文档时使用 |
| 存储与报告 | `FileArtifactWriter`、`generateDocsManifest`、`checkUpdates`、`formatUpdateReport` | 产物落盘、manifest 聚合与更新报告 |
| Markdown | `htmlToMarkdown`、`createMarkdownConverter` | 将清洗后的 HTML 转成 Markdown |

## 不导出的内容

以下内容仍可在仓库内部按相对路径使用，但不作为包级 API：

- 单个站点定义：如 `babelDefinition`、`reactDefinition`、`typescriptDefinition`。
- 调试与内部执行细节：如 `debugPage`、`CrawlRunner`、`crawl-support`、`page-output`。
- 低层 HTML/pipeline helper：如 `html-core/*`、`pipeline/*`、`runtime/html-filters`。

## 变更规则

- 新增包级 export 前，先确认它不是单个 scraper 的临时需求。
- 若只被一个站点使用，保持在对应 scraper 文件内。
- 若被多个站点稳定复用，优先放到 `src/scrapers/shared/` 或 `src/html-core/`，但不一定从 `src/index.ts` 导出。
- 每次调整 `src/index.ts` 或包级 `exports`，必须同步 `tests/public-api.test.ts`、`tests/package-metadata.test.ts` 与本文档。
