# 核心能力对照与刻意差异

> 更新：2026-10-26（Asia/Tokyo）
> 本次对照：Node `bc7abfc`、本地原版 DevDocs `cf84cd89`。核对源码并执行 Node 内存/回环探针；没有运行 Ruby 双实现差分或重新验收外网站点。

## 对齐目标

对齐“来源 → 页面发现 → 清洗 → 索引 → 可消费的本地产物”中的有效行为，不照搬全局状态、Ruby 继承结构或前端应用。下面的“已有”只说明存在实现和相应证据，不表示全部站点、全部边界都已对齐。

优先级与验收条件只维护在 [roadmap.md](roadmap.md)，复现和验证状态只维护在 [quality-baseline.md](quality-baseline.md)。Ruby 路径相对原版仓库根，Node 路径相对本仓库根。

## 核心能力矩阵

| 能力 | 原版参考 | 当前 Node 实现与边界 | 对应计划 |
| --- | --- | --- | --- |
| 单页/全量处理 | `lib/docs/core/scraper.rb` 的 `build_page`、`build_pages` 都经过 `handle_response` 和 pipeline | 两条路径分别编排；已复现 text filter 上下文与 transform/discover 顺序不一致 | C1 |
| 响应与重定向 | `lib/docs/core/response.rb` 暴露状态、MIME、请求 URL、effective URL；`lib/docs/core/scrapers/url_scraper.rb` 据响应筛选页面 | 公共 Fetcher 主要返回正文；已复现重定向后相对链接使用旧 URL。其余响应边界仍需按案例核验 | C2 |
| 发现、归一与作用域 | `lib/docs/core/requester.rb`、`lib/docs/core/scraper.rb`、`lib/docs/filters/core/internal_urls.rb` 等 | `src/runtime/crawl-support.ts`、`src/pipeline/`、`src/html-core/links.ts` 已有队列、去重和规则；跨来源、重定向、索引路径需要组合验收 | C2、C3 |
| 清洗与索引语义 | `lib/docs/filters/<文档>/`、`lib/docs/core/entry_index.rb` | `src/scrapers/` + `src/html-core/` + `createRuleBasedDocDefinition`；已有手写 fixture，仍需同输入内容与 entries 对照 | C3 |
| 本地文件来源 | `lib/docs/core/scrapers/file_scraper.rb` | `LocalFileFetcher` 与单文档 `--source-dir` 已有；`runDocs` 当前固定构造 HTTP Fetcher，批量本地来源尚未补齐 | C4 |
| 多文档与版本 | 文档定义、版本注册及 `lib/tasks/docs.thor` | registry、版本变体、来源版本/latest 分离、批量及失败续跑已有；真实来源组合验收仍不足 | C4、C5 |
| 本地构建生命周期 | `lib/docs/storage/`、`lib/docs/core/page_db.rb`、`lib/docs/core/manifest.rb` | 隔离候选、完成凭据、目录提升、失败保留旧版及中央目录校验已有；进程崩溃恢复并未因此完成 | 保持现有门禁；恢复列支撑项 |
| Markdown / sections / chunks | 没有相同的 Node 结构化产物契约 | Node 自有增强；片段一致性与代码块保护已有回归，应验证消费质量，不要求与 Ruby 不存在的格式比较 | C3、C5 |

主要 Node 入口是 `src/runtime/`、`src/fetcher/`、`src/scrapers/`、`src/structured/`、`src/storage/`。

## 必须区分的状态

- **已复现、待修复：** C1 的双路径语义差异、C2 的重定向链接基准错误；不能因为完整工程测试通过而忽略。
- **已有能力、需扩大证据：** 清洗规则、entries、来源/版本选择、批量和结构化输出。先补代表样本与回归，不直接判定它们全部有缺陷或全部完成对齐。
- **明确缺口、待按使用场景补齐：** 批量本地来源选择；这不是现有 `run-many` 已承诺的 `--source-dir` 功能。
- **刻意不兼容或范围外：** 见下表，不计入当前缺陷数。

## 刻意保留的 Node 差异

| 项目 | 当前约定 |
| --- | --- |
| 产品范围 | 文档采集内核与本地产物，不含原版 Web 浏览器、离线搜索应用和部署系统 |
| 定义方式 | TypeScript 对象与函数组合，不复刻 Ruby class/filter 的继承结构 |
| `index.json` | 搜索项数组，不是原版 `{ entries, types }` |
| `meta.db_size` | 页面 HTML UTF-8 字节之和，不是原版 `db.json` 大小 |
| 额外产物 | Markdown、sections/chunks、快照完成凭据；字段兼容规则见 [public-api.md](public-api.md) |
| 分发 | 仅本地包和产物验证，没有外部发布链路 |

实现相似不等于字节级或原版浏览器消费兼容。若未来需要原版格式，应单独定义消费需求和转换边界，不能在核心修复中悄悄改掉现有格式。

## 来源与历史记录

当前文档注册查询 `pnpm docs:list`；[scraper-migration-notes.md](scraper-migration-notes.md) 保留历史迁移映射和当时的网络结果，不是当前覆盖承诺或执行计划。新增差异先归类为缺陷、刻意差异或来源变更，再进入核心队列，不复制静态站点清单。
