# 复杂文档迁移与采集验证记录

> 最后更新：2026-05-09（Asia/Shanghai）

本文记录近期按原版 `/Users/bing/Projects/devdocs` 迁移的复杂文档。这里的“验证”指已在本仓库添加可重复的 fixture 测试，覆盖入口发现、URL 归一、跳过规则、HTML 清洗、entries 生成、版本解析或 manifest 输出；真实网络全量抓取仍按 `docs:run --summary` / `docs:smoke` 分批执行。

## 本轮关注清单状态

| 文档 | 当前状态 | 本仓库实现 | 原版实现参考 | 已覆盖验证 |
| --- | --- | --- | --- | --- |
| MDN DOM / CSS / HTML | 已迁移 | `src/scrapers/mdn.ts` + `src/scrapers/mdn-web.ts` 共享 MDN builder，分别实现 path/name/type 规则 | `lib/docs/scrapers/mdn/{dom,css,html}.rb` + `lib/docs/filters/{dom,css,html}` | `tests/mdn-web.test.ts` |
| Deno | 已迁移 | `src/scrapers/deno.ts`，保留 runtime/API/deploy/subhosting 范围、API symbol 标题、CLI 类型与 skip 规则 | `lib/docs/scrapers/deno.rb` + `lib/docs/filters/deno/*` | `tests/deno.test.ts` |
| Astro | 已迁移 | `src/scrapers/astro.ts`，保留 Starlight 主体清理、tutorial/getting-started skip、section entries | `lib/docs/scrapers/astro.rb` + `lib/docs/filters/astro/*` | `tests/astro.test.ts` |
| Dart | 已迁移 | `src/scrapers/dart.ts`，保留 API `.main-content` 清理、breadcrumbs 类型、section unwrap 与 Dart 代码块 | `lib/docs/scrapers/dart.rb` + `lib/docs/filters/dart/*` | `tests/dart.test.ts` |
| Rust | 已迁移 | `src/scrapers/rust.ts`，覆盖 mdBook + rustdoc、std methods、error codes、非 HTML/print skip | `lib/docs/scrapers/rust.rb` + `lib/docs/filters/rust/*` | `tests/rust.test.ts` |
| Sass | 已迁移 | `src/scrapers/sass.ts`，保留 signature anchors、module function/variable entries、SCSS/Sass/CSS 代码块 | `lib/docs/scrapers/sass.rb` + `lib/docs/filters/sass/*` | `tests/sass.test.ts` |
| C | 已迁移 | `src/scrapers/c.ts`，迁移 cppreference C path、关键词别名、navbar 类型和 C 代码块清理 | `lib/docs/scrapers/cppref/c.rb` + `lib/docs/filters/c/*` + `cppref/clean_html.rb` | `tests/c.test.ts` |
| RxJS | 已迁移 | `src/scrapers/rxjs.ts`，直接消费 `generated/navigation.json` 和 `generated/docs/**.json`，还原 contents HTML | `lib/docs/scrapers/rxjs.rb` + `lib/docs/filters/rxjs/*` | `tests/rxjs.test.ts` |
| Linux man pages | 已迁移 | `src/scrapers/man.ts`，从 `dir_by_project.html` 构建 page→project type 映射并抓取 manN 页面 | `lib/docs/scrapers/man.rb` + `lib/docs/filters/man/*` | `tests/man.test.ts` |
| Koa | 已迁移 | `src/scrapers/koa.ts`，保留 GitHub Markdown docs、API 根页降级标题、API 小节 entries | `lib/docs/scrapers/koa.rb` + `lib/docs/filters/koa/*` | `tests/koa.test.ts` |
| Playwright | 已迁移 | `src/scrapers/playwright.ts`，保留 Docusaurus markdown、token-line 代码块、API 类型与 heading entries | `lib/docs/scrapers/playwright.rb` + `lib/docs/filters/playwright/*` | `tests/playwright.test.ts` |
| Bun | 已迁移 | `src/scrapers/bun.ts`，保留 `#content-area` 主体、code-block/code-group 清洗、runtime/pm CLI heading entries 与 project/feedback skip | `lib/docs/scrapers/bun.rb` + `lib/docs/filters/bun/*` | `tests/bun.test.ts` |
| htmx | 已迁移 | `src/scrapers/htmx.ts`，保留 `.content` 主体、trailing slash URL、attributes/events 类型与 `h3 code` entries | `lib/docs/scrapers/htmx.rb` + `lib/docs/filters/htmx/*` | `tests/htmx.test.ts` |
| Jest | 已迁移 | `src/scrapers/jest.ts`，保留 getting-started + expect 双入口、Docusaurus sidebar 类型推导、API `h3 code` entries、token-line 代码块清理、skip patterns 与 npm 版本解析 | `lib/docs/scrapers/jest.rb` + `lib/docs/filters/jest/*` | `tests/jest.test.ts`；真实 `pnpm docs:run -- jest .artifacts-jest --summary` 通过，35 页/347 entries |
| Axios | 已迁移 | `src/scrapers/axios.ts`，保留 root 简介替换、`main > .body` 清理、sponsor skip 与 GitHub release 版本解析 | `lib/docs/scrapers/axios.rb` + `lib/docs/filters/axios/*` | `tests/axios.test.ts` |
| Puppeteer | 已迁移 | `src/scrapers/puppeteer.ts`，保留 GitHub Markdown 单页 API、Class/member entries、event/function 名称归一 | `lib/docs/scrapers/puppeteer.rb` + `lib/docs/filters/puppeteer/*` | `tests/puppeteer.test.ts` |
| npm | 已迁移 | `src/scrapers/npm.ts`，保留 docs URL 修正、旧版本/企业/组织页面 skip、token-line 代码块与 config/package settings entries | `lib/docs/scrapers/npm.rb` + `lib/docs/filters/npm/*` | `tests/npm.test.ts` |
| Next.js | 已迁移 | `src/scrapers/nextjs.ts`，保留 `/docs`→`/docs/reference` 入口归一、`.prose` 主体清理、App/Pages/Architecture 类型与分层 heading entries | `lib/docs/scrapers/nextjs.rb` + `lib/docs/filters/nextjs/*` | `tests/nextjs.test.ts` |
| nginx | 已迁移 | `src/scrapers/nginx.ts`，保留 `download.html` 版本解析、模块页主体清理、directive 锚点提升、模块/指令 entries 与 skip 规则 | `lib/docs/scrapers/nginx.rb` + `lib/docs/filters/nginx/*` | `tests/nginx.test.ts` |
| Tailwind CSS | 已迁移 | `src/scrapers/tailwindcss.ts`，保留 utility reference 主体清理、nav 类型解析、long quick reference 标记、代码块语言推断与 release 解析 | `lib/docs/scrapers/tailwindcss.rb` + `lib/docs/filters/tailwindcss/*` | `tests/tailwindcss.test.ts` |
| Git | 已迁移 | `src/scrapers/git.ts`，保留 Git manpage 主体清理、topics dropdown 类型、隐藏初始路径、`.html` URL 归一、命令代码块语言与首页版本解析 | `lib/docs/scrapers/git.rb` + `lib/docs/filters/git/*` | `tests/git.test.ts`；真实 `pnpm docs:run -- git .artifacts-git --summary` 通过，205 页/205 entries |
| SQLite | 已迁移 | `src/scrapers/sqlite.ts`，保留 docs/keyword_index 双入口、skip 范围、JS 生成表格降级、keyword index 额外 entries、HTML/SVG 清理与 chronology 版本解析 | `lib/docs/scrapers/sqlite.rb` + `lib/docs/filters/sqlite/*` | `tests/sqlite.test.ts`；真实 `pnpm docs:run -- sqlite .artifacts-sqlite --summary` 通过，548 页/1835 entries |
| PostgreSQL | 已迁移 | `src/scrapers/postgresql.ts`，保留 reference/root + initial pages、只从 initial pages 发现链接、skip/skip_patterns、导航元数据、SQL 命令/函数/配置/Data Types entries 与 HTML 清理 | `lib/docs/scrapers/postgresql.rb` + `lib/docs/filters/postgresql/*` | `tests/postgresql.test.ts`；真实 `pnpm docs:run -- postgresql .artifacts-postgresql --summary` 通过，734 页/2596 entries |
| DuckDB | 已迁移 | `src/scrapers/duckdb.ts`，保留 current docs 入口、stable/current URL 归一、installation/archive/reference 与超大 C API 页 skip、Rouge 代码块清理、h2/h3 entries、GitHub release 版本解析 | `lib/docs/scrapers/duckdb.rb` + `lib/docs/filters/duckdb/*` | `tests/duckdb.test.ts`；真实 `pnpm docs:run -- duckdb .artifacts-duckdb --summary` 通过，391 页/2737 entries |
| Redis | 已迁移 | `src/scrapers/redis.ts`，保留命令网格 root-only discovery、命令页 metadata group 类型、form→pre 预处理、命令语法提升、超大客户端 codetabs 清理与 GitHub release 版本解析 | `lib/docs/scrapers/redis.rb` + `lib/docs/filters/redis/*` | `tests/redis.test.ts`；真实 `pnpm docs:run -- redis .artifacts-redis --summary` 通过，499 页/499 entries |
| Svelte | 已迁移 | `src/scrapers/svelte.ts`，保留 sidebar category entries、`#docs-content` 主体清理、Twoslash/Shiki line 代码块合并、on-this-page/edit/controls 清理、内部链接重写与 npm 版本解析 | `lib/docs/scrapers/svelte.rb` + `lib/docs/filters/svelte/*` | `tests/svelte.test.ts`；真实 `pnpm docs:run -- svelte .artifacts-svelte --summary` 通过，84 页/84 entries |
| Three.js | 已迁移 | `src/scrapers/threejs.ts`，保留 docs index + manual list.json 双入口、API/manual 类型映射、Three.js token 转 HTML、代码块归一、member/heading entries、内部链接重写与 npm 版本解析 | `lib/docs/scrapers/threejs.rb` + `lib/docs/filters/threejs/*` | `tests/threejs.test.ts`；真实 `pnpm docs:run -- threejs .artifacts-threejs --summary` 通过，842 页/6666 entries |

## 原版采集方式提炼

- URL 文档：原版大多继承 `UrlScraper`，通过 `base_url`、`root_path`、`initial_paths`、`only_patterns`、`skip_patterns`、`fix_urls` 控制抓取范围。
- 文件/预生成文档：Dart、man pages 在原版属于 `FileScraper` 风格，Node 版目前统一映射为 `DocDefinition` + HTTP/local fetcher，可继续扩展本地输入。
- JSON 生成文档：RxJS 原版先读 navigation/api-list JSON 再把 docs JSON 的 `contents` 当 HTML 处理；Node 版保留这个链路，没有依赖运行 Angular 应用。
- Filter stack：原版 `html_filters.push 'xxx/entries', 'xxx/clean_html'` 分离 entries 与清洗；Node 版在单个 scraper 内用 `cleanHtml`、`entryType`、`rootEntryResolver`、`collectEntries` 显式表达同一流程。
- 内部链接：原版依赖 filter stack 的 URL 归一；Node 版统一用 `rewriteInternalLinks`，复杂路径通过 `pathResolver` 注入。

## 对当前架构的压测结论

- `createRuleBasedDocDefinition` 能覆盖大多数 HTML 文档：Astro、Deno、Dart、Sass、C、man pages、Koa、Playwright、Bun、htmx、Jest、Axios、Puppeteer、npm、Next.js、nginx、Tailwind CSS、Git、SQLite、PostgreSQL、DuckDB、Redis、Svelte、Three.js。
- 对非 HTML 入口，仍可直接实现 `DocDefinition`：RxJS 用自定义 `discoverLinks` + `transform` 处理 JSON 入口。
- 新文档作者只需补齐 4 类局部规则：`canonicalizeUrl`、`shouldVisit`、`cleanHtml`、entries 解析；公共能力先复用 `html-core` 与 shared link helper。
- 后续若 Dart/FileScraper、本地包、归档包场景继续增加，再考虑沉淀“文件源/索引源”辅助 builder。
