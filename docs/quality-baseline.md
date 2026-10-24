# 质量基线与分阶段验收

本轮范围：动态页面并发、阶段 0（可重放基线）和阶段 1（失败判定、文件边界）。不扩展 scraper，不做快照发布、不接外部服务。审查基准为 Node `c3d7075`、原版 DevDocs `cf84cd89`。

## 先运行什么

```bash
pnpm exec vitest run tests/crawl-concurrency.test.ts tests/artifact-contract.test.ts
pnpm exec vitest run tests/vite.test.ts tests/prettier.test.ts tests/python.test.ts tests/koa.test.ts tests/rxjs.test.ts tests/local-file-run-doc.test.ts
pnpm exec vitest run tests/known-defects.test.ts
pnpm run check
pnpm run build
```

测试输入均为仓库内手写 synthetic fixture，不请求外网；不是历史站点完整快照，也不代表当前真实站点可用。原版仅作源码行为参照，本轮没有运行 Ruby 双实现差分。

| 代表类别 | 基线入口 | 重点断言 |
| --- | --- | --- |
| VitePress | `tests/vite.test.ts` | 入口归一、页面清洗、内部链接与索引 |
| Docusaurus | `tests/prettier.test.ts` | 导航发现、heading entries、代码块 |
| Sphinx | `tests/python.test.ts` | API entries、清洗、跳过规则 |
| GitHub Markdown | `tests/koa.test.ts` | 固定来源、标题锚点、相对链接 |
| JSON 文档 | `tests/rxjs.test.ts` | 导航/文档 JSON、内容还原 |
| 本地镜像 | `tests/local-file-run-doc.test.ts` | 本地读取、URL 发现与本地资源清理 |

## 产物兼容范围

保持现有公开函数签名、Node 产物路径与字段；不声明与 Ruby 产物格式兼容。

- 页面文件统一位于 `<doc-id>/pages/`，扩展名分别为 `.html`、`.md`、`.sections.json`。
- `index.json` 为搜索项数组，不是原版的 `{ entries, types }`。
- `meta.db_size` 为页面 HTML UTF-8 字节之和，不是原版 `db.json` 文件大小。
- structured 仍使用 `structureVersion: "v1"`。
- 路径/输入检查拒绝非法参数，以及失败返回非零退出码，属于有意修正，不保证保留之前的错误行为。

## 已落地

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
- smoke 必须收到对应文档的完整、成功、通过基线的摘要；缺失/损坏摘要或子进程异常退出均失败。没有新增公开取消 API；已有 smoke 子进程被信号终止按失败处理。
- 这里没有快照事务：不刷新中央目录不等于旧页面/索引已受到保护，K01–K03 仍未解决。

回归入口：`tests/cli-outcomes.test.ts`（真实子进程、离线 fetch）、`tests/smoke-result.test.ts`、`tests/run-summary.test.ts`、`tests/run-docs.test.ts`。

## 阶段 1：文件边界

- 文档 ID 是单目录名；页面路径可嵌套，但拒绝空路径、`.` / `..`、绝对路径、Windows 驱动器/反斜杠及 NUL。保留版本化 ID 和合法嵌套页面。
- 本地镜像 URL 按 origin 与目录边界匹配；解码后再检查路径，编码的分隔符不能用于越界。保留编码空格与目录 `index.html` 回退。
- 调用方明确选择的根目录可以是符号链接（也兼容系统临时目录别名）；根目录以下拒绝目录/文件符号链接，包括内部链接和悬空链接。现有镜像依赖子目录链接时需先改用真实文件。
- 页面、元信息、中央目录、缓存和诊断报告使用同一文件边界。CLI 派生的缓存/任务目录不得成为绕过原始输出根目录的入口。
- 写入采用同目录临时文件再替换，避免跟随最终硬链接并减少单文件截断；没有提供整份文档的原子提交或断电持久性保证。
- 只在 `ENOENT` 时把元信息判为缺失；JSON 损坏、结构错误、权限错误必须上报。summary 还检查 manifest 的文档 ID 与页数/索引数是否匹配本次报告。
- 用户显式指定的 `--report-file` 仍可位于输出目录之外，保持原接口；它不是网页输入。输出根目录应由可信执行者独占管理，这套检查不是抵御其他进程恶意并发替换父目录的操作系统沙箱。

回归入口：`tests/file-boundaries.test.ts`、`tests/summary-artifact-integrity.test.ts`、`tests/artifact-read-errors.test.ts`。权限错误使用注入的 EACCES/EPERM/EIO，路径和链接测试使用真实临时文件系统。

## 未修复的可执行回归

`tests/known-defects.test.ts` 的 **7 个 `it.fails` 是预期失败用例**：写的是正确行为断言，当前实现不满足。Vitest 将“确实失败”显示为通过；这不是功能验收成功。修复后测试会反而报错，必须移除 `.fails` 并验证正常通过，不能删除用例。

| 编号 | 仍未满足的行为 | 后续阶段 |
| --- | --- | --- |
| K01 | 替换构建不残留旧页面 | 2：快照 |
| K02 | 失败重建不覆盖上一版索引 | 2：快照 |
| K03 | 直接调用聚合器不安装失败的新构建 | 2：快照 |
| K04 | 固定来源版本不被 latest 查询覆盖 | 2：版本职责 |
| K05 | 同进程交错运行的 man 分类不串扰 | 3：运行隔离 |
| K06 | HTTP 截止时间覆盖正文读取 | 3：传输契约 |
| K07 | POST 不命中同 URL 的 GET 缓存 | 3：缓存契约 |

这些问题存在时不能宣布“可自动发布”。下一阶段还需真实来源快照、原版行为差分、干净依赖安装和 CI Node 22 验证；本机结果不能替代这些证据。
