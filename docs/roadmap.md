# devdocs-node 未来规划

> 最后更新：2026-05-11（Asia/Shanghai）

## 已完成基线

- `src/` 成为唯一生产代码入口。
- 删除早期原型目录：`core/`、`filters/`、`legacy-scrapers/`、`xscraper/`、`tasks/`、`test/`、`types/`、`utils/`、旧 `cli.ts`、旧 `worker.ts`、旧 `website/`。
- 依赖收敛到当前运行链路需要的最小集合：`cheerio`、`turndown`、`turndown-plugin-gfm` 与开发工具链。
- 保留 CI、更新检查、live smoke 三条自动化工作流。

## 近期优先级

### P1：收紧核心 API

目标：让 `src/domain/contracts.ts` 与 `src/index.ts` 的公开边界保持稳定、小而清晰。

- [x] 检查公开 export，避免把只供内部使用的 helper 暴露到 `src/index.ts`。
- [x] 增加 `tests/public-api.test.ts`，防止内部 scraper 与低层 pipeline helper 再次泄漏到包入口。
- [x] 增加 `docs/public-api.md`，说明包级导出范围与变更规则。
- [x] 增加 `package.json` exports 与 `tests/package-metadata.test.ts`，用包元数据限制公开根入口。
- [x] 为新增 CLI 参数补测试，避免 README 与实际参数漂移。
- [x] 增加文件行数约束测试，继续控制文件大小，优先拆分超过 500 行的测试或 scraper。
- [x] 拆分 `src/cli.ts` 为薄入口与 `src/cli/{commands,help,runtime}.ts`，降低命令扩展回归面。
- [x] 拆分 PostgreSQL scraper 到 `src/scrapers/postgresql/*`，将 constants、URL、metadata、entries、clean、version 分层，保留 definition 入口。

### P2：扩展 scraper 覆盖

目标：按真实需求迁移更多 DevDocs 文档。

- 优先选择有明确上游结构、可写 fixture、能跑 summary 的文档。
- 复杂候选 `bootstrap`、`docker`、`jquery/*`、`php`、`ruby`、`rails`、`angular`、`kubernetes` 已落地；后续优先从原版剩余 scraper 中挑选仍缺失且具备真实 summary 校验价值的文档。
- 每个新增文档必须有：registry 注册、fixture 测试、`runExpectations`、README/docs 更新。
- [x] 迁移 Prettier Docusaurus 文档，覆盖 sidebar discovery、heading entries 与代码块清洗。
- [x] 迁移 ESLint 文档，覆盖 docs-index discovery、skip 规则、Prism 代码块清洗。
- [x] 迁移 esbuild 文档，覆盖原版 `UrlScraper` 主体清理、h2/h3 entries、CLI/Go 代码块语言与 GitHub Pages fetch fallback。
- [x] 迁移 es-toolkit 文档，覆盖原版 `FileScraper` 的 `docs/intro.md` 与 `docs/reference/**/*.md` 路径、Compat/Error 类型前缀和 Markdown 渲染。
- [x] 迁移 date-fns 文档，覆盖原版 `FileScraper` 的 general Markdown、函数 JSDoc 页面、分类 entries 与最新 GitHub release 检查。
- [x] 迁移 jq 单页 manual，覆盖原版 `UrlScraper` 的 `main` 主体、二级 section entries、collapse 示例展开与 GitHub release 版本解析。
- [x] 迁移 JSDoc 文档，覆盖原版 `UrlScraper` 的 `article` 主体、about/plugins/howto/tags 分类、figure/pre 清洗与 npm 版本解析。
- [x] 迁移 Zsh 手册，覆盖原版 `UrlScraper` 的 split HTML manual、texinfo 编号清理、章节/函数 entries、索引页 skip 与版本解析。
- [x] 迁移 Socket.IO 文档，覆盖原版 v4/v3/v2 Docusaurus、Guides/Events/API entries、token-line 代码块清洗与 npm 版本解析。
- [x] 迁移 Lit 文档，覆盖原版 v3/v2/v1 导航分类、API heading entries、Built-in directives 目录 entries、CodeMirror 代码块清洗与 npm 版本解析。
- [x] 迁移 Electron 文档，覆盖原版 Docusaurus `.markdown` 主体、API code heading entries、web-view 路径替换、history skip 与 GitHub release 版本解析。
- [x] 迁移 CouchDB 文档，覆盖原版 Sphinx `articleBody` 主体、API/Cluster/DDocs/JSON/Replication 分区、section 拆分 entries、Sphinx 代码块清洗与官网版本解析。
- [x] 迁移 RethinkDB 文档，覆盖原版 JavaScript/Ruby/Python/Java 多语言、multi-lang URL 修正、API alias entries、旧版 `.docs-article` 清洗与 stale link skip。
- [x] 迁移 Lodash 单页文档，覆盖 toc entries、包装节点解包与示例代码清洗。
- [x] 迁移 Express 复杂文档，压测多入口、API 根页、自定义 pathResolver 与额外 entries。
- [x] 迁移 Webpack 复杂文档，压测 Concepts/Guides/API/Configuration/Loaders/Plugins 多分区抓取、导航过滤与 heading entries。
- [x] 迁移 Node.js API 文档，压测官方 API 导航、成员 heading entries、MJS/CJS 双代码块与版本解析。
- [x] 补强 Node.js Web APIs 覆盖，将 `webcrypto`、`webstreams` 纳入 `runExpectations`，避免官方 API 导航回归。
- [x] 迁移 Python Sphinx 文档，压测 Sphinx 页面清洗、标准库/API `dl/dt` entries、章节索引与大规模跳过规则。
- [x] 迁移 Rust 官方文档，压测 mdBook + rustdoc 多入口、标准库 all-items 大规模抓取、方法 entries 与非 HTML/print 跳过。
- [x] 完善 MDN family 采集，复用 shared MDN builder 覆盖 DOM/Web APIs、CSS Reference、HTML Reference、JavaScript Reference、SVG、WebExtensions 与 XSLT/XPath。
- [x] 迁移 Go/godoc 文档，压测本地 godoc 源、package 目录页、`manual-nav` API entries、textarea 预解析与源码链接保留。
- [x] 迁移 FastAPI MkDocs Material 文档，压测 `only_patterns` 多分区、tabbed-set 线性化、h2 entries 与 GitHub release 版本解析。
- [x] 迁移 Django Sphinx 文档，压测 Sphinx 清洗、console-block、API `dl/dt` entries、settings entries 与 `.html` 到目录 URL 归一。
- [x] 迁移 Koa GitHub Markdown 文档，压测 GitHub `.markdown-body`、API 根页标题降级、API 小节 entries 与 Markdown 内链重写。
- [x] 迁移 Playwright Docusaurus 文档，压测 `.markdown` 主体、token-line 代码块、alert 清理、API 类型与 heading entries。
- [x] 迁移 Astro/Starlight 文档，压测 Expressive Code、tutorial skip、section entries 与 Starlight 导航类型。
- [x] 迁移 Deno 文档，压测 runtime/API 多范围、API symbol 标题、CLI 类型、only/skip patterns 与 GitHub release 版本解析。
- [x] 迁移 Sass 文档，压测 signature anchors、module function/variable entries、SCSS/Sass/CSS 代码块与 breaking-changes skip。
- [x] 迁移 RxJS generated docs，压测 navigation/api-list JSON 入口、docs JSON `contents` 还原、API method entries 与自定义 transform。
- [x] 迁移 Linux man pages，压测 `dir_by_project.html` 类型映射、manN 页面抓取、目录页过滤与静态 HTML 清理。
- [x] 迁移 Dart API 文档，压测 `.main-content` 清理、breadcrumbs 类型、section unwrap、Dart 代码块与 footer 版本解析。
- [x] 迁移 cppreference C 文档，压测 cppref wrapper 清理、关键词别名、navbar 类型、C 代码块与 edit 路径 skip。
- [x] 迁移 Bun 文档，压测 `#content-area` 主体、code-block/code-group 归一、runtime/pm CLI heading entries 与 project/feedback skip。
- [x] 迁移 htmx 文档，压测 trailing slash URL、attributes/events 类型、`h3 code` entries 与 essays/examples skip。
- [x] 迁移 HTTP 文档，压测原版 MDN HTTP + datatracker RFC 多源设计、旧 Status/Methods/Headers URL 归一、RFC section entries 与超大 RFC 结构化输出。
- [x] 迁移 Jest 文档，压测原版 MultipleBaseUrls 双入口、Docusaurus sidebar 类型、API `h3 code` entries、token-line 代码块与真实 summary。
- [x] 迁移 Axios 文档，压测 root 简介替换、`main > .body` 主体、sponsor skip、代码块语言与 release 解析。
- [x] 迁移 Puppeteer GitHub Markdown 单页 API，压测单页 class/member entries、event/function 名称归一与 Markdown TOC 清理。
- [x] 迁移 npm docs，压测重复 URL 修正、旧版本/企业/组织页面 skip、token-line 代码块与 config/package settings entries。
- [x] 迁移 Next.js 文档，压测 `/docs` 入口归一、App/Pages/Architecture 类型、`.prose` 清理与分层 heading entries。
- [x] 迁移 nginx 文档，压测传统静态 HTML、模块页类型、directive 锚点提升、额外 directive entries 与版本解析。
- [x] 迁移 Tailwind CSS 文档，压测大规模 utility reference、nav 类型解析、代码块语言推断、长表格标记与 release 解析。
- [x] 迁移 Git manpage 文档，压测 topics dropdown 分类、隐藏初始路径、manpage 清洗、命令代码块语言与真实 summary。
- [x] 迁移 SQLite 文档，压测 docs/keyword_index 双入口、JS 表格降级、keyword index 额外 entries、HTML/SVG 清理与真实 summary。
- [x] 迁移 PostgreSQL 文档，压测 root/initial page 发现边界、导航元数据、命令/函数/配置/Data Types entries、skip 规则与真实 summary。
- [x] 迁移 DuckDB 文档，压测 current/stable URL 归一、offline-source 原版迁移到线上 current、Rouge 代码块、h2/h3 entries、skip 规则与真实 summary。
- [x] 迁移 Redis 命令文档，压测 root-only command discovery、metadata group 类型、form→pre 预处理、命令语法提升、超大客户端 codetabs 清理与真实 summary。
- [x] 迁移 Svelte 文档，压测 sidebar category entries、`#docs-content` 主体、Twoslash/Shiki 代码块、`$state`/`@render` 等特殊路径、内部链接重写与真实 summary。
- [x] 迁移 Three.js 文档，压测 docs index + manual list.json 双入口、API/manual 分类映射、Three.js token 转换、member/heading entries、超大 API 页 skip 与真实 summary。
- [x] 迁移 Bootstrap v5 文档，压测 v5.3 sidebar discovery、`.bd-content` 清理、heading/method/event entries、breadcrumb URL 修正与真实 summary。
- [x] 迁移 Docker 文档，压测 get-started/engine/compose/current CLI 多入口、当前 article 主体、API skip 与 stale legacy redirect 回归。
- [x] 迁移 jQuery family 文档，压测 core/UI/Mobile 三文档、WordPress API 旧结构、SyntaxHighlighter 清理、分类类型优先级与 stale mobile links。
- [x] 迁移 PHP Manual 文档，压测原版 FileScraper 入口、book/class link discovery、PHP 代码块、语言别名 entries、php.net CDN fallback 与真实 summary。
- [x] 迁移 Ruby RDoc 文档，压测原版 RDoc/FileScraper 设计、root navigation discovery、方法 entries、guide/global entries、RDoc 代码块清理与真实 summary。
- [x] 迁移 Ruby on Rails 文档，压测原版 RDoc + Guides 双入口、search_index 链接还原、Guides 清洗、API 类型映射、方法 entries 与真实 summary。
- [x] 迁移 Angular 文档，压测当前 angular.dev v18+ 路由、导航链接发现、API/CLI/Guide 分类、Shiki 代码块、CLI option 清理与真实 summary。
- [x] 迁移 Kubernetes API reference，压测 Docsy `.td-content`、API 作用域链接发现、breadcrumb 类型、对象 h2 entries、Operations 清理与当前版本压测。
- 对 VitePress/MkDocs/Sphinx/mdBook/rustdoc/MDN family/godoc 等站点类型，只在出现重复需求后沉淀 shared helper。
- 复杂 scraper 压测结论：当前 rule-based 架构能承载 Express、Webpack、Node.js、Python、Rust、MDN family、Go/godoc、FastAPI/MkDocs、Django/Sphinx、Docusaurus/Starlight、GitHub Markdown、GitHub Pages、cppreference、man pages、npm/Bun/htmx/Jest/Axios/esbuild/jq/JSDoc/Zsh/Socket.IO/Lit/Electron、Next.js/nginx/Tailwind CSS、Git manpage、SQLite、PostgreSQL、DuckDB、Redis 命令文档、CouchDB Sphinx 分区文档、RethinkDB 多语言旧站文档、Svelte sidebar 文档、Three.js API/manual 文档、Bootstrap v5 sidebar 文档、Docker 多入口产品文档、jQuery family WordPress API 文档、PHP Manual 超大手册、Ruby/RDoc 文档、Rails RDoc + Guides 混合文档、Angular v18+ 现代预渲染文档、Kubernetes Docsy API reference 这类多入口/多分区/复杂 API/Sphinx/mdBook/rustdoc/RDoc/MDN/本地源/静态 HTML/SPA 预渲染/现代框架文档/命令手册/数据库手册/旧式 API 站点；RxJS 证明必要时也可用自定义 `DocDefinition` 承载 JSON 入口；es-toolkit/date-fns 证明 FileScraper 型 Markdown/JSDoc 仓库可通过 Git tree、raw Markdown、npm package metadata 映射承载；`rewriteInternalLinks` 已支持传入自定义 pathResolver 并跳过残缺 href，后续复杂文档无需再复制内部链接重写逻辑。

### P3：发布产物链路

目标：明确 `.artifacts/` 到正式可消费产物的路径。

- 确认目标是本地目录、静态站点、npm 包、对象存储还是混合模式。
- 在目标明确前，只保留 `FileArtifactWriter`，不提前设计远端存储接口。
- 若恢复 Web UI，单独建立前端 app，不把生成产物提交到源码树。

### P4：质量与观测

目标：让回归问题尽早暴露。

- `pnpm run check` 继续作为本地基础 gate。
- `pnpm run build` 先清理 `dist/` 再编译，避免旧架构产物混入验证。
- `pnpm docs:smoke` 继续顺序执行，避免 CI 对外部站点并发过高。
- `HttpFetcher` 保留单次原生 fetch 超时，避免真实网络长跑被单个悬挂连接无限阻塞。
- `pnpm docs:run-many -- ... --summary` 用作多复杂文档压测入口，聚合每个文档的 `runExpectations` 校验，避免只看原始大报告。
- 新增文档进入代表集前，先用 `--docs=<doc-id>` 做单文档 smoke；Prettier、ESLint 已纳入默认代表集。
- Go 依赖本地 `godoc -http 0.0.0.0:6060` 源，不纳入默认真实网络 smoke；需要验证时单独启动 godoc 后运行 `pnpm docs:run -- go .artifacts --summary`。
- `docs:check-updates` 输出报告即可，不自动修改 scraper。

## 清理策略

- 删除条件：未被 `package.json`、`tsconfig`、`src/`、`tests/`、workflow 或文档引用，且不是运行产物需要的目录。
- 保留条件：当前 CLI/测试/CI 直接依赖，或作为明确迁移参考写入文档。
- 禁止做法：保留空壳目录、提交生成产物、为未来可能性提前抽象接口。

## 每次变更的完成标准

```bash
pnpm run check
pnpm run build
pnpm docs:list
```

涉及 scraper 行为时额外执行：

```bash
pnpm docs:run -- <doc-id> .artifacts --summary
pnpm docs:run-many -- .artifacts react babel --summary
pnpm docs:smoke -- --docs=<doc-id> --output-dir=.artifacts-smoke
```
