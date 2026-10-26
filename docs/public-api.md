# 公开 API 边界

> 最后更新：2026-10-26（Asia/Tokyo）

`src/index.ts` 是包级公开入口，`package.json` 的 `exports` 只开放根入口，只导出稳定契约与高层编排能力。站点专用 scraper、HTML 低层清洗工具、调试实现和 crawl runner 内部步骤不从包入口导出，避免把内部实现误承诺为长期 API。

本文仅描述已经实现的兼容契约。向页面处理传递响应元数据、批量本地来源等未完成工作见[核心功能计划](roadmap.md)，不能据计划要求调用方使用不存在的接口。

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


## 单次运行状态

`RawPageContext`、`PageTransformContext`、`LinkDiscoveryContext` 以及继承的 text filter 上下文新增可选 `runState: Map<symbol, unknown>`。runner 每次运行创建一个 Map，所有页面和处理阶段共享；debug-page 每次另建一个。文档定义对象不被克隆或写回缓存，旧 hook 参数仍兼容。

man、Three.js、jQuery 使用各自符号键保存运行缓存。直接调用旧 hook 且不提供状态时，保留按文档对象隔离的弱引用兼容缓存；需要区分多次手动执行时，应分别传入新的 `runState`。自定义 hook 自己的全局变量/闭包不会被框架自动隔离。

## HTTP 截止时间与取消

- 保持 `new HttpFetcher(userAgent?, timeoutMs?)`、`fetchText(url, init?)`、`fetchJson(url, init?)` 签名。默认 45,000ms；0 关闭内部截止时间，其他有效值为有限的非负毫秒数（不超过 2,147,483,647）。
- 单次 `HttpFetcher` 调用的预算覆盖响应头、正文及备用路径；提供 `init.signal` 不会关闭内部预算。
- 内部截止时间失败为 `TimeoutError`；调用方取消保留 `signal.reason`，普通 `abort()` 为 `AbortError`。结束后清理定时器、监听器与 reader；迟到响应不能继续被消费。
- Python/curl 沿用同一 signal 和剩余预算，另保留进程内看门狗，不自行嵌套重试。Header 走 stdin，不放进子进程参数。
- 备用路径只支持普通 GET；认证、Cookie、连接/编码相关 Header 或不支持的 `RequestInit` 选项仍交给 native fetch，不以丢弃选项的方式兜底。备用路径仍依赖系统 Python/curl，本轮未验证真实站点的 CDN 行为。
- 没有新增 `runDoc` / `runDocs` 的整任务取消参数；调用方可给提供的 Fetcher 绑定统一 signal。请求失败继续进入原有报告和快照回滚流程。

## 缓存与重试

- 缓存只用于无 body 的普通 GET/HEAD，按方法、URL 和规范化 Header 分隔，使用 `v2:` 哈希键。旧 `GET:url` 数据可能混入过其他方法的响应，不迁移、不复用，也不自动删除。
- Authorization、Cookie、Proxy-Authorization 和非普通请求选项绕过缓存；POST/PUT/PATCH/DELETE 等修改型请求不缓存。异步操作前固定方法与 Header 快照，调用方随后修改原参数不会污染键或改变实际请求。
- 默认只自动重试 GET/HEAD。保留 `shouldRetry(error, remainingAttempts)` 的旧参数含义；调用方可显式选择其他方法的重试，但须自行保证 body 可重放和副作用安全。取消/超时始终终止，不能被该回调覆盖。
- 退避等待和缓存查询可取消；`retryCount` 只计实际发起的重试。缓存写入失败不会导致再次发送网络请求，`failureCount` 也记录取消和缓存 I/O 失败。
- 取消后不启动新的缓存写入。原 `CacheStore.set` 接口没有取消参数，已开始的写入可能完成；它只接收已完整抓取的正文，不会写入半页。
- 这是文档抓取缓存，不是完整浏览器 HTTP 缓存：不实现服务器 Cache-Control/Vary 自动过期或修改型请求后的失效通知。复用同一 CacheStore 时应保持底层 Fetcher 配置一致；涉及隐式会话、认证或数据修改时，调用方应关闭缓存或使用独立存储。


## 打包消费边界

- 包继续是 ESM，只开放根入口，既有 40 个运行时导出不变。Node 要求为 22+；TypeScript 消费者自行安装 TypeScript 和 Node 类型定义。
- 本地 `pnpm pack` 先清理重建 `dist`，只收录 `dist/`、供 source map / declaration map 定位的 `src/`，以及包元数据、README、许可证；测试、开发配置和运行产物不收录。
- `devdocs-node --help`、`devdocs-node list` 等通过安装生成的 bin 使用；源码开发命令仍兼容。CLI 增加 Node shebang，不改变参数或退出码约定。
- `domhandler` 由间接依赖提升为显式依赖，`@types/turndown` 从开发依赖移到消费者依赖，以免公开声明只能在源码工作区编译。两者均沿用锁文件原版本，没有升级依赖。
- 包仍保留 `private: true`，消费检查只安装临时 tarball，不连接外部发布服务。


## 结构化分节与分块

- `PageSection`、`PageChunk`、`StructuredContentOptions` 的字段、默认配置和 `structureVersion: "v1"` 保持不变。原页面 HTML/Markdown 文件仍照常输出。
- 分节会展开 `article`、`main`、`section`、`div` 布局容器，按真实标题切分；带 `data-callout` 的容器、列表、表格和 `pre` 保持完整。标题前的内容归入页面根 section；显式 `rootSelector` 仍限制提取范围。
- 页面、section 和 chunk 共用同一个片段转换函数。chunk 的 HTML 只包含当前片段，Markdown 和近似纯文本从该 HTML 派生；不再重复保存整节 HTML。词数和 token 估算也使用该片段。
- `includeHeadingContext` 默认仍为 true。后续 chunk 需要上下文时，先安全转义并补入 HTML 标题，再生成 Markdown/text；关闭时三种表示都不额外补标题。
- `maxChars` 以片段 text 字符数计，`maxTokens` 沿用字符数除以 4 的粗估；二者计入补入的标题。`maxParagraphs` 按源内容块分组，原有标题也计一块，补入的上下文标题不另占块数；代码内部空行不算新块。
- 这些限额是分组目标，不是硬截断承诺。单个内容块（加上所需标题上下文）超限时，整块保留；不会把 `pre`、列表、表格或 callout 切坏来凑限额。代码自身含反引号围栏时，外层围栏会加长，避免提前闭合。没有新增 Markdown 解析器或依赖。
- 修复后 section/chunk 数量及派生路径可能改变，字段格式不变。历史快照不自动改写；要得到修复后的内容请正常重建，不手工修改 `.sections.json` 破坏快照校验。
