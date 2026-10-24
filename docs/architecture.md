# devdocs-node 架构设计

> 最后更新：2026-05-08（Asia/Shanghai）

## 架构定位

`devdocs-node` 是 DevDocs 文档处理链路的 Node.js/TypeScript 实现。当前项目只保留可运行的抓取、转换、索引、结构化输出、版本检查与自动化验证能力，不再保留早期 `core/`、`filters/`、`xscraper/` 试验代码。

项目的主设计目标：

1. 用显式类型契约替代全局可变状态。
2. 用小模块组合替代继承式 scraper 框架。
3. 用 `run summary`、fixture 测试与 live smoke 守住真实站点行为。
4. 让产物边界清晰：源码在 `src/`，测试在 `tests/`，项目文档在 `docs/`，运行产物在 `.artifacts/`。

## 当前目录边界

```text
src/
├── cli.ts                  # CLI 命令编排
├── cli-options.ts          # CLI 参数解析
├── domain/                 # DocDefinition、Artifact、RunReport 等核心契约
├── fetcher/                # HTTP、本地文件、缓存、重试抓取器
├── html-core/              # DOM、链接、代码块、语义清洗等通用 HTML 能力
├── markdown/               # HTML -> Markdown 转换与项目规则
├── pipeline/               # 通用 HTML transform、base URL 与 path 处理
├── runtime/                # crawl runner、runDoc/runDocs、debug、summary、batch report
├── scrapers/               # 已迁移文档定义与 registry
├── storage/                # 文件写入、manifest/meta/docs.json 聚合
├── structured/             # section/chunk 结构化输出
└── updates/                # 上游版本检查与报告格式化
```

当前保留的顶层目录应保持少量且高内聚：

- `src/`：生产代码唯一入口。
- `tests/`：Vitest 单测、fixture 集成测试。
- `docs/`：架构、差异、路线图。
- `.github/workflows/`：CI、更新检查、live smoke。

## 运行流

```text
DocDefinition
  -> resolve version / hydrate manifest
  -> build crawl queue
  -> Fetcher.fetchText/fetchJson
  -> processResponse / preParse
  -> HTML filters / link discovery
  -> transform PageArtifact
  -> write pages + markdown + structured + index + manifest + meta
  -> RunReport + DocRunSummary validation
```

关键契约：

| 契约 | 文件 | 责任 |
| --- | --- | --- |
| `DocDefinition` | `src/domain/contracts.ts` | 文档元数据、入口 URL、抓取规则、转换逻辑、质量基线 |
| `Fetcher` | `src/domain/contracts.ts` | 文本/JSON 获取抽象，便于 HTTP、本地镜像和测试替换 |
| `ArtifactWriter` | `src/domain/contracts.ts` | 页面、索引、manifest、meta、Markdown、结构化 JSON 写入边界 |
| `RunReport` | `src/domain/contracts.ts` | 单次抓取的页面数、失败数、缓存、重试、输出路径等运行结果 |
| `DocRunSummary` | `src/runtime/run-summary.ts` | 面向 CI/live smoke 的紧凑校验摘要 |

## Scraper 设计原则

- 优先用 `createRuleBasedDocDefinition()` 表达常见文档站。
- VitePress 类站点复用 `src/scrapers/shared/vitepress.ts`，不要抽出过大的通用框架。
- MDN family 已沉淀到 `src/scrapers/mdn.ts`；Sphinx 已有 Python/Django 两个复杂迁移样本，下一次新增 Sphinx 文档时优先评估抽取 shared helper，避免继续复制清洗逻辑。
- 站点特有逻辑留在对应 scraper 文件内，只有跨 2 个以上文档复用且稳定时再移动到 `shared/` 或 `html-core/`。
- 每个 scraper 至少有 fixture 测试；涉及真实站点 DOM 变化时补 `docs:run --summary` 或 `docs:smoke` 记录。

## 产物模型

单文档输出示例：

```text
.artifacts/<doc-id>/
├── pages/*.html
├── pages/*.md
├── pages/*.sections.json
├── index.json
├── manifest.json
└── meta.json
```

- `pages/*.html`：清洗后的页面 HTML。
- `pages/*.md`：面向阅读和 LLM 消费的 Markdown。
- `pages/*.sections.json`：section/chunk 结构化内容。
- `index.json`：搜索索引条目。
- `manifest.json`：文档级构建信息。
- `meta.json`：对齐 DevDocs 风格的元信息。

## 可维护性规则

- 不再新增未被脚本、测试或文档引用的空壳目录。
- 单文件超过 500 行时优先评估拆分；严禁超过 800 行。
- 新增 TypeScript API 需要 TSDoc；新增 CLI option 要同步 README 与测试。
- `package.json` 是脚本事实源，README 只描述已存在脚本。
- `pnpm run build` 必须先清理 `dist/`，避免已删除源码对应的旧 JS 产物残留。
- 删除代码前先用 `rg` 确认引用，再运行 `pnpm run check && pnpm run build`。
