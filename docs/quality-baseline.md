# 质量基线、当前缺口与验收记录

> 状态核对：2026-10-26（Asia/Tokyo）；Node `bc7abfc`，原版 `cf84cd89`。

本页保存验收事实与复现证据；实现顺序和验收目标以 [roadmap.md](roadmap.md) 为准。工程门禁通过不代表核心能力已全面对齐原版。此次文档梳理只核对源码并执行下述 Node 内存/回环探针，没有重跑全量工程测试、Ruby 差分或外网站点。

## 当前状态怎么读

| 状态 | 结论与证据位置 |
| --- | --- |
| 已有工程保障 | 动态并发、K01–K07、结构化输出、默认并发与打包消费已有验收记录，见后续分阶段记录；最新完整工程运行记录位于文末时序修复一节 |
| 当前核心缺口 | C1、C2 已复现但尚未修复，见下节；不能用已有测试通过替代这些缺口的回归 |
| 仍待补证 | 代表性同输入原版对照、当前真实来源、最新代码的 Node 22 / 远端 CI / 其他平台验收；历史通过不自动延续到现在 |

## 当前核心缺口：只记录证据，不重复排期

### C1：单页与全量的处理语义不一致

- **状态：已复现，未修复；尚未提交对应回归。** 使用相同页面、固定 Fetcher、内存 Writer，分别调用 `runDoc` 和 `debugPage`，没有磁盘或外网输入。
- 输入页面为 `<p>base</p>`。第一个 text filter 返回 `outputHtml + '<p>first</p>'`，第二个返回 `page.html + '<p>second</p>'`。
- 实际全量输出为 `<p>base</p><p>second</p>`；调试输出为 `<p>base</p><p>first</p><p>second</p>`。两条路径对 `page` 是否随 filter 更新的约定不同。
- 同一探针记录到全量顺序为 `transform → discoverLinks`，调试顺序为 `discoverLinks → transform`。依赖 `runState` 的自定义逻辑因此也可能出现不同结果；没有将该可能性当作另一条已复现站点故障。
- 证据位置：`src/runtime/debug-page.ts`、`src/runtime/filter-stacks.ts`、`src/runtime/crawl-runner.ts`。修复目标和兼容基准见路线图 C1。

### C2：重定向后使用旧 URL 解析相对链接

- **状态：已通过真实回环 HTTP 复现，未修复；尚未提交对应回归。** 使用实际 `HttpFetcher`、规则化文档定义、内存 Writer，文档作用域为 `/docs/`。
- `/docs/start` 返回 302，目标为 `/docs/v2/index.html`；目标正文包含 `<a href="next.html">Next</a>`，且 `/docs/v2/next.html` 是有效页面。
- 实际请求顺序为 `/docs/start` → `/docs/v2/index.html` → `/docs/next.html`，最后一条返回 404；报告为 1 页、1 次失败。正确链接目标应是 `/docs/v2/next.html`。
- `HttpFetcher` 返回正文后没有把最终响应 URL 传给页面处理上下文，发现逻辑仍使用原请求 URL。证据位置：`src/fetcher/http-fetcher.ts`、`src/domain/contracts.ts` 的 Fetcher 契约、`src/html-core/links.ts`。
- 该探针只证明重定向链接基准错误；MIME、其他状态处理和跨来源策略仍待按 C2 核验。本轮未运行原版 Ruby 对照，不能据此声称 Ruby 已通过同一探针。

## 先运行什么

```bash
pnpm exec vitest run tests/crawl-concurrency.test.ts tests/artifact-contract.test.ts
pnpm exec vitest run tests/vite.test.ts tests/prettier.test.ts tests/python.test.ts tests/koa.test.ts tests/rxjs.test.ts tests/local-file-run-doc.test.ts
pnpm exec vitest run tests/snapshot-lifecycle.test.ts tests/snapshot-failures.test.ts tests/source-version.test.ts
pnpm exec vitest run tests/run-state.test.ts tests/http-deadline.test.ts tests/request-cache.test.ts tests/request-cancellation.test.ts
pnpm run check
pnpm run build
pnpm run verify:package
# Node 22 下执行完整干净安装门禁
pnpm run verify:clean
```

抓取测试输入均为仓库内手写 synthetic fixture，不请求外网站点；阶段 4 的依赖安装会访问包注册表。它们不是历史站点完整快照，也不代表当前真实站点可用。原版仅作源码行为参照，本轮没有运行 Ruby 双实现差分。

| 代表类别 | 基线入口 | 重点断言 |
| --- | --- | --- |
| VitePress | `tests/vite.test.ts` | 入口归一、页面清洗、内部链接与索引 |
| Docusaurus | `tests/prettier.test.ts` | 导航发现、heading entries、代码块 |
| Sphinx | `tests/python.test.ts` | API entries、清洗、跳过规则 |
| GitHub Markdown | `tests/koa.test.ts` | 固定来源、标题锚点、相对链接 |
| JSON 文档 | `tests/rxjs.test.ts` | 导航/文档 JSON、内容还原 |
| 本地镜像 | `tests/local-file-run-doc.test.ts` | 本地读取、URL 发现与本地资源清理 |

## 产物兼容范围

兼容契约统一见 [public-api.md](public-api.md)，与原版刻意不同的布局/字段语义见 [original-devdocs-differences.md](original-devdocs-differences.md)。`tests/artifact-contract.test.ts` 固定 Node 当前布局；内容对齐不要求两种实现的产物字节相同。拒绝非法输入和失败返回非零是已有修正，不回退到旧的错误行为。

## 历史工程基线：动态并发

以下保留阶段 0–4 及后续修复的验收、恢复说明。初始审查基准为 Node `c3d7075`、原版 `cf84cd89`；各段中的“本轮”指对应记录当时的工作，不等于此页面最新核对日期。

- 动态队列不以入口数量限制 worker；单入口展开 8 页时，配置 1/2/4 的实际请求峰值分别为 1/2/4。
- 暂时空队列等待在途发现；失败后补位；初始/发现 URL 去重；致命 hook 异常等待在途工作结束。同一轮完成的成功任务不能掩盖另一个任务的致命异常。
- `tests/crawl-http-concurrency.test.ts` 使用回环 HTTP 服务，从服务端确认单入口展开后真实请求峰值为 4；不访问外网站点。
- `tests/artifact-contract.test.ts` 固定当前 Node 输出布局。

## 阶段 1：成功判定

- `runDoc` 保持返回 `RunReport`；单页处理失败记录在 `failures`，调用方式不变。
- `createDocRunSummary().ok` 同时要求有页面、无处理失败且配置的质量基线通过；读取产物失败返回带诊断的失败摘要。
- `runDocs` 的失败文档列表包括质量校验失败，因此 `--resume-failed` 不再漏掉只有数量/路径基线失败的文档。`failureCount` 仍是处理失败计数，不含质量检查条数。
- CLI `run` / `run-many` 无论是否使用 `--summary` 都校验；失败退出 1，不刷新中央 `docs.json`。成功退出 0。
- 单文档 CLI 在文档目录保存 `run-report.json` 和 `run-summary.json`；批处理报告仍在输出根目录，另存 `run-summary.json`。报告写入本身失败时 stderr 报错并退出非零。
- `check-updates` 遇到 `Error` 退出 1；发现新版本不是执行错误。
- smoke 必须收到对应文档的完整、成功、通过基线的摘要；缺失/损坏摘要或子进程异常退出均失败。请求级取消仍使用 `RequestInit.signal`；未新增整个抓取任务的取消入口，已有 smoke 子进程被信号终止按失败处理。
- CLI/批处理的质量检查在本地快照提交前执行；调用库函数或使用自定义 Writer 时的兼容规则见 `public-api.md`。

回归入口：`tests/cli-outcomes.test.ts`（真实子进程、离线 fetch）、`tests/smoke-result.test.ts`、`tests/run-summary.test.ts`、`tests/run-docs.test.ts`。

## 阶段 1：文件边界

- 文档 ID 是单目录名；页面路径可嵌套，但拒绝空路径、`.` / `..`、绝对路径、Windows 驱动器/反斜杠及 NUL。保留版本化 ID 和合法嵌套页面。
- 本地镜像 URL 按 origin 与目录边界匹配；解码后再检查路径，编码的分隔符不能用于越界。保留编码空格与目录 `index.html` 回退。
- 调用方明确选择的根目录可以是符号链接（也兼容系统临时目录别名）；根目录以下拒绝目录/文件符号链接，包括内部链接和悬空链接。现有镜像依赖子目录链接时需先改用真实文件。
- 页面、元信息、中央目录、缓存和诊断报告使用同一文件边界。CLI 派生的缓存/任务目录不得成为绕过原始输出根目录的入口。
- 单文件写入采用同目录临时文件再替换，避免跟随最终硬链接并减少截断；整份文档的快照和崩溃边界见下一节。
- 只在 `ENOENT` 时把元信息判为缺失；JSON 损坏、结构错误、权限错误必须上报。summary 还检查 manifest 的文档 ID 与页数/索引数是否匹配本次报告。
- 用户显式指定的 `--report-file` 仍可位于输出目录之外，保持原接口；它不是网页输入。输出根目录应由可信执行者独占管理，这套检查不是抵御其他进程恶意并发替换父目录的操作系统沙箱。

回归入口：`tests/file-boundaries.test.ts`、`tests/summary-artifact-integrity.test.ts`、`tests/artifact-read-errors.test.ts`。权限错误使用注入的 EACCES/EPERM/EIO，路径和链接测试使用真实临时文件系统。

## 阶段 2：K01–K04 已转成普通回归

| 编号 | 已验证行为 | 测试 |
| --- | --- | --- |
| K01 | 成功替换后的活动目录没有旧页面，HTML/Markdown/sections 成套更新 | `snapshot-lifecycle.test.ts` |
| K02 | 处理失败、质量不足、索引/元信息写入失败或提升失败，保留上一版；恢复异常不删除备份 | `snapshot-lifecycle.test.ts`、`snapshot-failures.test.ts` |
| K03 | 失败的新构建无完成凭据，不进入目录；损坏/不完整的快照不能覆盖原目录清单 | 同上 |
| K04 | Koa 固定 `3.0.0` 不被假 latest `99.0.0` 覆盖；latest 不可用不阻断固定来源构建 | `source-version.test.ts`、`cli-outcomes.test.ts` |

额外覆盖：同文档并发拒绝、不同文档并发、输出路径冲突、文件篡改、旧报告误读新快照、来源版本回填、未固定版本的变体不能继承基础文档的版本证据。

### 快照如何生效

1. 文档锁防止同一输出根中的同一文档混写；只向独立 candidate 写文件。
2. 处理成功且有页面后，校验页数、页面三种格式、索引/元信息及来源版本一致性，生成 `.snapshot.json`。CLI/批量运行还先检查 `runExpectations`。
3. 在短期目录锁下，把旧目录移到 `previous`，再把 candidate 提升到原文档路径。发生异常时恢复旧目录。
4. `docs.json` 聚合和摘要读取使用同一目录锁，并核对 `buildId` 与文件 SHA-256，不读取“半次切换”的结果。

失败报告保留本次尝试的 `content`，不能拿上一版文件来充当失败尝试的内容。被放弃的候选返回 `build.status: "discarded"`、空 `outputPaths`；致命错误仍按原接口抛出。

观察事件中的写入路径是当时实际存在的暂存路径；成功报告中的 `outputPaths` 是稳定的发布后路径。`run-report.json` / `run-summary.json` 是诊断，更新它们不会使内容校验失效。

完成凭据证明文件集合一致，不是来源可信性的数字签名。直接修改已提交目录会使校验失败，单页调试请用独立输出目录。

### 历史数据和恢复

- 旧目录可以用原读取 API 查看，但只有完成凭据验证成功的快照才算已安装。`generateDocsManifest` 遇到有 meta、无凭据的旧目录会报 `Unverified legacy documentation`，保留旧 `docs.json`，不会静默删掉旧清单中的文档。需要正常重建，不手工伪造凭据。
- 旧 manifest 的 `version` 可能曾被 latest 污染，因此不直接用于来源版本回填。版本角色、优先级与兼容分支只维护在 [public-api.md](public-api.md)。
- 遇到 `Snapshot lock busy`，先检查锁的 `owner.json` 并确认相关任务是否仍在运行。不能只因等待超时就删除锁。
- 遇到 `Snapshot recovery required`，保留该 attempt 的 `journal.json`、`candidate`、`previous` 和锁。先确认相关任务已停止、备份当前目录，再按 journal 检查并恢复 `previous/<doc-id>`；确认目录完整后才能移除这次失效任务的锁并重建目录清单。没有自动抢锁/恢复命令。
- 已成功替换的历史 `previous` 仍保留，没有自动历史备份回收。本轮未删除现有 `.artifacts*` 或缓存；不能把 `.builds` 整体当作无用缓存删除。

**实现边界：** 提升采用两个 rename，不是操作系统级的目录交换。使用目录锁的摘要/目录 API 不会发布中间状态，但绕过 API 直接读原路径的进程可能看到短暂缺失。异常回滚已故障注入验证；进程被强杀、断电、磁盘损坏和其他操作系统未做真实验收。恢复失败时程序保留数据与锁并停止，不承诺在文件系统持续失效时自动恢复服务。

## 阶段 3：K05–K07 已转成普通回归

| 编号 | 已验证行为 | 测试 |
| --- | --- | --- |
| K05 | man、Three.js、jQuery 的可变分类缓存按单次运行隔离；全量抓取、交错运行与单页调试不串扰 | `run-state.test.ts` |
| K06 | 截止时间覆盖响应头、正文和备用传输；保留调用方取消原因并停止读取、关闭备用进程 | `http-deadline.test.ts`、`http-fetcher.test.ts` |
| K07 | GET/HEAD 分开缓存；修改型请求不命中 GET 缓存；取消不触发下一次重试 | `request-cache.test.ts`、`resilient-fetcher.test.ts` |

`tests/known-defects.test.ts` 已清空并删除，原 K05–K07 用例分别迁入上述普通测试，没有 `it.fails` 豁免。

额外覆盖：同 ID/URL 的交错 jQuery 运行、调试不复用上次分类、调用方在异步缓存查询期间修改参数、Header 变体、旧缓存隔离、缓存故障不重复发送请求、取消退避/缓存查询、迟到响应清理、备用请求保留普通 Header、认证/连接相关请求禁止备用传输。

`request-cancellation.test.ts` 使用真实回环 HTTP 验证两条完整链路：

- 正文超时只发起一次请求，不被重试配置放大。
- 正文中途取消时不缓存半页、不发布候选快照，原 `.snapshot.json` 保持不变。

### 阶段 3 验证边界

- 使用本机 Node、离线 fixture、回环 HTTP、真实 Python/curl 子进程、CLI 子进程和临时文件系统。
- 验证了 Python/curl 在没有父级 abort 定时器的测试中仍受独立看门狗约束；这不等于完成整任务强杀/断电恢复验收。
- 保持原 40 个运行时公开导出，新增上下文类型字段为可选；请求和缓存语义只维护在 [public-api.md](public-api.md)。
- 阶段 3 交付时没有重新执行外网站点 smoke、Ruby 差分或 CI Node 22，不能据此宣布已具备自动外部发布条件。阶段 4 的新验证结果见下文。

## 阶段 4：干净安装与打包消费门禁

先在 Node 22、`pnpm@10.26.0` 下运行：

```bash
pnpm run verify:clean
```

新文件先加入 Git 索引；脚本复制已跟踪文件的**当前内容**，不是只验上次提交。它不修改全局 Node、不复制原项目 `node_modules`、缓存、Git 历史或个人配置。临时目录在成功和失败后都会清理。

门禁依次执行：

1. 在仓库之外创建临时 checkout 和空 store，故意制造 manifest/lock 不一致，确认冻结安装返回 `ERR_PNPM_OUTDATED_LOCKFILE`，然后恢复 manifest。
2. 从空依赖目录执行 `pnpm install --frozen-lockfile`，安装后及全部验证结束后均比较锁文件原文；不一致立即失败。
3. 执行 lint、源码/测试类型检查、全部普通回归。
4. 执行 `verify:package`：`prepack` 清理重建 `dist`，检查 tarball 文件范围，再安装到另一个仓库外消费者。消费者禁用依赖提升（hoisting，防止未声明的依赖恰好可见），只有被测包、固定到当前安装版本的 TypeScript 和 Node 类型定义，不装源码项目其他开发依赖。
5. 按包名导入 API，核对 40 个导出及内部路径拒绝访问；用本地两页镜像完成抓取和快照读取；以 `strict: true`、`skipLibCheck: false` 编译消费者；执行安装生成的 CLI bin，校验帮助、列表、目录生成和非法命令退出码。

消费安装使用临时 manifest/lock，允许解析包声明的依赖范围；源码冻结锁文件始终不变。消费者可复用本轮下载到的 store 文件，但不能复用源码的依赖目录或链接。需要快速复查包时，运行 `pnpm run verify:package`，它同样先重新构建，不拿旧 `dist` 充数。

### 本轮发现与修复

- 原包缺少文件白名单，收录了测试、开发配置和验证脚本。现有分发范围与 source map 约定只维护在 [public-api.md](public-api.md)。
- CLI 缺少 Node shebang；包门禁现在同时检查该首行和真实安装后的命令执行。
- 原 tarball 的严格类型消费实测报 `TS7016`（Turndown 声明缺失）和 `TS2307`（domhandler 未声明）；修复依赖归属，没有升级任何已锁版本或修改包完整性值。
- 三个工作流不再允许 `--frozen-lockfile=false`。主 CI 的 `quality` job 继续使用 Node 22，调用同一个干净安装门禁，最后检查 manifest/lock 无改动。更新检查和真实网络 smoke 保留原触发方式，本轮没有手动触发它们。

### 出错时怎么处理

- `ERR_PNPM_OUTDATED_LOCKFILE`：包声明与锁文件不一致。检查具体 diff，不用 `--no-frozen-lockfile` 让 CI 忽略；门禁中的故意错配探针属于预期失败，不代表实际安装失败。
- `TS7016` / `TS2307`：检查包是否声明了公开类型引用的依赖；不能靠消费者补装开发依赖或打开 `skipLibCheck` 掩盖。
- 注册表超时：安装会失败，不绕过完整性和冻结校验。网络恢复后重跑；无需删除或替换活动文档快照。
- 非 Node 22 执行 `verify:clean`：立即报错，不偷偷切换或安装全局运行时。普通 `check` / `verify:package` 仍可在支持的其他 Node 版本运行。

### 实际验证结果（2026-10-24）

| 环境与检查 | 结果 |
| --- | --- |
| macOS arm64，Node 22.15.0，pnpm 10.26.0 | 空依赖目录、独立空 store，185 个依赖全部下载、0 个复用；冻结安装通过，锁文件原文未变 |
| Node 22 干净 checkout | lint、类型检查、114 个测试文件 / 338 个普通测试全部通过；无预期失败豁免 |
| Node 22 打包消费 | 重建、tarball 白名单、40 个导出、两页离线快照、严格类型、安装后 CLI 全部通过 |
| 原工作区 Node 24.9.0 | lint、类型检查、114 个测试文件 / 338 个测试通过；`verify:clean` 的非 Node 22 拒绝分支已实测 |
| 工作流文件 | 三个 YAML 均可解析；冻结安装和 Node 22 配置回归通过 |
| GitHub Actions / Linux / Windows | 本轮未远端运行或验收，不能用本地结果代替 |

依赖下载曾超时，失败没有放宽冻结校验；后续完整重跑通过。抓取链路仍是本地手写 fixture，不代表真实网站可用性。没有外部发布、推送、远端工作流调度、规模化压测或断电恢复验收。


## 结构化输出审查修复（2026-10-25）

先运行对应回归，再运行全量检查：

```bash
pnpm exec vitest run tests/sections.test.ts tests/chunk-fragments.test.ts tests/structured-output.test.ts tests/markdown.test.ts
pnpm run check
pnpm run build
pnpm run verify:package
```

| 审查问题 | 修复与回归 |
| --- | --- |
| 外层容器让标题分节失效 | 使用实际 Koa 定义、嵌套标题容器和内存 Fetcher，确认索引锚点与 section 路径对应；同时覆盖前言、显式根选择器、空输入、实体转义及内联空格 |
| 每个 chunk 重复保存整节 HTML | 10 个独立段落只分配一次；逐块检查 HTML 到 Markdown 的一致性、text 内容、标题上下文的开关/转义、计数和路径字段 |
| 代码内部空行被当作切块边界 | 默认配置下含 5 段代码的 `pre` 完整保留；严格小限额下仍不拆代码，语言与围栏齐全；补充代码自身含反引号围栏时的转换/分块回归；额外验证列表、表格、callout 和重复调用不修改输入 |

三项原复现已变成普通回归，先在旧实现上观察到失败，再修复。规则只维护在 [public-api.md](public-api.md)；实现沿用现有 Cheerio/Turndown，没有新依赖、新公共导出或版本格式迁移。

本轮全量验证：Node 24.9.0，使用 `pnpm exec vitest run --maxWorkers=4`，116 个测试文件 / 353 个普通测试通过；lint、类型检查、构建，以及最终源码打包后的 40 个导出、独立严格类型消费、离线两页快照和安装后 CLI 验证通过。全部抓取输入为离线手写 fixture；未重跑 Node 22 干净安装、GitHub Actions、真实网站或其他操作系统验收，上一轮结果不能冒充本轮结果。未触发外部发布或推送。


默认测试并发下曾出现两个原有 CLI 用例的 5 秒超时，以及另一次 Python 100ms 看门狗用例的连接关闭断言失败。CLI 和 HTTP 截止时间测试分别独立执行通过，降低测试进程并发后全量通过；没有修改旧用例、断言或超时。测试 worker 数不影响抓取并发测试自身的并发参数。这是当时未解决的验收边界；不能把降低并发后的通过当作根因修复。后续处理见下一节。


## 默认并发下的 CLI / Python 时序修复（2026-10-26）

使用原命令，不需要并发覆盖参数：

```bash
pnpm run check
```

### 原因与最小修复

- **Python 测试把“可能已连接”当成“必然已连接”。** 100ms 看门狗在 `urlopen` 前启动，超时可以发生在建立连接之前；此时根本没有 HTTP response，自然不会出现 `response.close`。通过只对测试子进程生效的 `sitecustomize.py` 阻塞连接前步骤，已稳定复现旧断言失败，同时实测得到 `TimeoutError`、调用方未取消、请求数 0、残留连接数 0。生产超时实现没有改动。
- **资源断言改为真正的不变量。** 看门狗退出后，已接受的 TCP 连接必须全部关闭，不要求虚构一个响应关闭事件。新增连接前阻塞回归，保留原来的真实正文开始后取消/关闭测试；仍使用原 100ms 看门狗和既有等待期限。
- **CLI 用例混入了重复的开发加载器开销。** 结果测试每次都经 `tsx` 启动源码，smoke 又硬编码启动 `src/cli.ts`。10 路离线对照中，源码 CLI 首次请求前耗时 1.36–1.53 秒，编译入口为 0.46–0.84 秒；这是本机诊断样本，不是通用性能承诺。
- **改测新鲜的真实产物，不测旧缓存。** Vitest 全局初始化先清空 `dist`，调用现有 TypeScript 编译器一次，再启动默认并发 worker；watch 重跑也重新构建。结果用例只执行 JS，fixture 拒绝重新进入 TypeScript 加载器。源码帮助和列表入口仍有真实子进程覆盖；没有把 CLI 的退出码、文件写入或失败判断换成 mock。
- **smoke 与自身入口匹配。** 编译版从同目录启动 `cli.js`，不再依赖调用目录里的源码或开发依赖；源码版继续使用 `tsx`，但按模块路径解析加载器和入口。新增无源码工作目录回归，并实测源码 smoke 在独立工作目录中仍可使用离线 fixture 运行。帮助命令也不再预加载命令实现和全部 scraper。
- CLI 结果测试在删除输出目录前回收尚未完成的直接子进程，并等待其关闭；新增主动终止用例验证清理顺序。没有新增生产任务树取消接口。

### 验证与边界

- 默认 `pnpm run check` 连续执行 3 轮，采用遇错立即停止的批次；Node 24.9.0 下每轮 116 个测试文件 / 357 个测试通过，测试阶段分别为 10.92 / 10.88 / 11.45 秒。
- 打包后的 40 个运行时导出、严格类型消费、离线两页快照和安装后的 CLI 校验通过；依赖与锁文件未改动。
- 没有设置 `maxWorkers`、`fileParallelism`、`testTimeout` 或测试重试；原 5 秒默认用例期限、已有特定用例期限、CLI 子进程 20 秒上限和请求超时均未放宽。
- 人为留下的 `dist/stale-timing-probe.js` 在下一轮测试前被清除，验证产物并非来自旧构建。帮助运行时隔离及编译 smoke 的新回归已先在旧实现上失败，再修复。
- 抓取输入仍为离线 fixture / 回环服务；有限次数通过不代表任意机器、任意负载或真实网站永久稳定。本轮 Node 22 临时运行时下载超时，未完成 Node 22 复验；也未执行 GitHub Actions 或其他平台验收。没有推送、远端工作流调度或外部发布。
