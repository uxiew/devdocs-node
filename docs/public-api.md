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

## 错误与兼容性

- 保持现有调用签名与产物字段；`runDoc` 仍返回处理报告，初始化/顶层写入异常仍可抛出。
- 整体成功请读取 `createDocRunSummary().ok`：它合并处理结果与质量基线；缺失或损坏产物返回失败摘要，不再让调用方自行拼接判断。
- `readManifest` / `readDocMeta` 只有文件不存在时返回 `null`；非法路径、链接、权限、JSON 或结构错误会抛出，不应静默回退。
- 非法并发值、越界路径和子目录符号链接不在兼容承诺内。具体边界和仍未修复的问题见 `quality-baseline.md`。
