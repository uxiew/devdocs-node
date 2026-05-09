# 与原版 DevDocs 的差异

> 最后更新：2026-05-08（Asia/Shanghai）
> 对比基准：本机 `/Users/bing/Projects/devdocs` 与 DeepWiki 索引的 `freeCodeCamp/devdocs` 架构概览。

## 总体定位差异

| 维度 | 原版 DevDocs | devdocs-node 当前设计 |
| --- | --- | --- |
| 主要目标 | 完整 API 文档浏览器：抓取、打包、Web UI、搜索、离线支持、部署 | 文档抓取与结构化产物生成内核，优先服务迁移、验证和后续可编程消费 |
| 技术栈 | Ruby、Sinatra、Thor、Nokogiri、Typhoeus、Sprockets、CoffeeScript/Vanilla JS | Node.js、TypeScript、Cheerio、Turndown、Vitest、ESLint |
| Web 层 | `lib/app.rb` + `assets/` + `views/` + service worker | 当前没有生产 Web UI；只保留产物生成接口 |
| Scraper 表达 | Ruby class + filter stack + 大量 `lib/docs/scrapers` / `lib/docs/filters` | `DocDefinition` + 小型 TypeScript transform/helper |
| 存储/分发 | page DB、manifest、package、S3/Heroku/Docker 流程 | 本地 `ArtifactWriter` 写入 HTML/Markdown/structured/index/manifest/meta；远端发布未定 |
| 测试策略 | Minitest + 原版集成测试 | Vitest fixture 单测、run summary、live smoke |

## 原版关键子系统

原版 `/Users/bing/Projects/devdocs` 的主要结构：

- `lib/docs/core/`：`Doc`、`Scraper`、`FilterStack`、`EntryIndex`、`Manifest`、`Requester` 等核心类。
- `lib/docs/scrapers/`：大量 Ruby scraper 定义。
- `lib/docs/filters/`：核心 filter 与站点专用 filter。
- `assets/`、`views/`、`public/`：浏览器端 UI、样式、搜索和离线能力。
- `Thorfile` / `Rakefile`：CLI 与维护任务。
- `Dockerfile*`、`.github/`：部署与持续集成。

## 当前项目的刻意取舍

### 保留的思想

- 文档以一个定义对象描述：名称、入口、版本、链接发现、清洗、entries、质量基线。
- HTML 处理分为通用 filter 与站点特化规则。
- 最终产物包含页面、索引、manifest/meta。
- 需要真实站点 smoke，不能只依赖静态类型和单测。

### 放弃或暂缓的能力

- 不迁移 Sinatra Web 应用、CoffeeScript UI、Sprockets asset pipeline。
- 不保留早期 Node 原型 `core/`、`filters/`、`xscraper/`，避免两套运行时并存。
- 不复制原版全部 scraper；每次只迁移当前可验证文档。
- 不提前引入对象存储或发布平台抽象，等产物模型稳定后再决定。

## 已迁移覆盖

当前 registry 覆盖：

- `astro`
- `axios`
- `babel`
- `bun`
- `c`
- `dart`
- `deno`
- `django`
- `duckdb`
- `eslint`
- `express`
- `fastapi`
- `git`
- `go`
- `htmx`
- `jest`
- `koa`
- `lodash`
- `man`
- `mdn-css`
- `mdn-dom`
- `mdn-html`
- `mdn-javascript`
- `nextjs`
- `nginx`
- `node`
- `npm`
- `playwright`
- `postgresql`
- `prettier`
- `puppeteer`
- `python`
- `react`
- `redis`
- `rust`
- `rxjs`
- `sass`
- `sqlite`
- `svelte`
- `tailwindcss`
- `threejs`
- `typescript`
- `vite`、`vite~7`、`vite~6`、`vite~5`、`vite~4`、`vite~3`
- `vitest`、`vitest~3`、`vitest~2`
- `vueuse`
- `webpack`


## 差异带来的影响

- 优点：Node 版边界更小、类型更明确、测试更快，适合逐步迁移和结构化内容输出。
- 缺口：还不是完整 DevDocs 替代品，缺 Web UI、离线搜索、官方发布链路和大规模 scraper 覆盖。
- 维护策略：继续以原版作为行为参考，但不要复制原版的历史包袱；只有真实运行需要的能力才迁入。
