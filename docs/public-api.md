# 公开 API 边界

> 最后更新：2026-10-24（Asia/Tokyo）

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


## 本地快照的兼容扩展

现有必填字段和调用参数不删除。新增字段均为可选：

- `ArtifactWriter.beginRun(docId)`：可返回 `ArtifactWriteSession`，包括候选 `writer`、`commit`、`rollback`、可选的 `publishedPath`。旧 Writer 不实现它也能使用；没有事务能力就不承诺失败回滚。
- 标准 `FileArtifactWriter` 在 `runDoc` 中自动提供快照。旧子类保留其覆盖的 `write*` 方法，不会被替换成基类候选 Writer；若需要事务，应显式实现 `beginRun` 或组合包装标准会话。
- `RunDocOptions.validateExpectations`：默认保持库的旧调用行为；设为 `true` 时，文件会话在提交前检查 `doc.runExpectations`。CLI 与 `runDocs` 已显式启用。库内小 fixture 可以不启用，但不能将其当作真实站点验收。
- `RunReport.content`：本次尝试的内容统计；`build`：构建 ID 与 `committed` / `discarded` 状态。失败候选的路径不会冒充已发布路径。
- `ManifestArtifact.buildId`、`sourceVersion`、`sourceVersionOrigin`：新快照的身份与来源记录。原 `version` 字段保留为来源版本的兼容别名，`meta.release` 与之保持一致。

源码内部 `snapshots/*` 不从包根导出；完成凭据与恢复边界见 [quality-baseline.md](quality-baseline.md)。

## 来源版本与 latest

构建按以下顺序选择来源版本：

1. 显式 `sourceVersion`。
2. `resolveSourceVersion(fetcher)` 返回的来源观测。
3. 已有 `release`，再退到 `currentVersion` 的配置声明。
4. 仅对没有上述声明、没有新 `resolveLatestVersion` 的旧自定义定义，保留 `resolveVersion(fetcher)` 原构建行为。
5. 其他情况为未知，不拿 latest 补填。

`sourceVersionOrigin` 分别记录 `configured`、`observed`、`legacy-resolver` 或 `unknown`。配置声明和旧回调不等于实时来源观测；浮动站点需要准确版本时应提供 `resolveSourceVersion`。

更新检查独立使用 `resolveLatestVersion ?? resolveVersion`，不会修改来源版本。旧 `resolveVersion` 没有删除；新定义不要再把它同时承担来源与 latest 两种角色。MDN、Python、RxJS、HTTP 的现有来源解析已显式接入来源角色，没有新增抓取范围。

版本变体的来源必须由变体自己的 `sourceVersion`、`release`、`currentVersion` 或来源回调确定；不继承基础文档的来源版本/来源回调。旧 `resolveVersion` 兼容入口保留，独立 latest 回调可以继续查询更新。

`hydrateDocsWithManifest` 只从经过完整性检查、拥有明确来源字段的已提交快照回填 `currentVersion`；旧 manifest 不自动当作来源证据，损坏的新快照仍会报错。
