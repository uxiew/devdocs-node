# devdocs-node

> 最后更新：2026-05-11（Asia/Shanghai）

`devdocs-node` 是一个用 Node.js + TypeScript 重建 DevDocs 文档抓取与产物生成链路的工程化版本。目标不是复制原版 Ruby/Sinatra 应用，而是复用 DevDocs 的文档定义思想，提供更清晰的抓取、转换、索引、结构化输出与自动化验证能力。

当前仓库已经从早期 `core/`、`filters/`、`xscraper/` 原型，收敛到以 `src/` 为唯一生产代码入口的可测试实现。旧原型目录已删除，后续新增功能应优先落在 `src/` 分层内。

## 现状快照

- 包管理器：`pnpm@10.26.0`
- 运行时：Node.js 22+（CI 使用 Node.js 22）
- 语言：TypeScript，ESM (`"type": "module"`)
- 抓取与解析：Node 原生 `fetch`、`cheerio`
- 测试：Vitest
- 质量基线：ESLint + TypeScript typecheck + Vitest + build
- CI：`.github/workflows/ci.yml`
- 周期任务：文档更新检查与 live smoke workflow

## 快速开始

```bash
pnpm install
pnpm docs:list
pnpm run check
pnpm run build
```

常用脚本以 `package.json` 为准：

| 命令 | 作用 |
| --- | --- |
| `pnpm docs:list` | 列出当前已迁移的文档定义 |
| `pnpm docs:page -- <doc-id> [path-or-url]` | 调试单页抓取，只输出该页产物 |
| `pnpm docs:run -- <doc-id> [output-dir] --summary` | 抓取单个文档并输出校验摘要 |
| `pnpm docs:run-many -- [output-dir] [doc-id...]` | 批量抓取文档，可配并发、失败续跑与 `--summary` 压测摘要 |
| `pnpm docs:manifest -- [output-dir]` | 聚合已安装文档的 `docs.json` |
| `pnpm docs:check-updates -- [doc-id...]` | 检查已配置版本的文档是否落后 |
| `pnpm docs:smoke -- --output-dir=.artifacts-smoke` | 执行真实网络 smoke 校验 |
| `pnpm run lint` | ESLint 校验 |
| `pnpm run typecheck` | TypeScript 类型检查 |
| `pnpm run test` | Vitest 测试 |
| `pnpm run clean` | 清空 `dist/`，避免旧构建产物残留 |
| `pnpm run build` | 先清空再编译到 `dist/` |
| `pnpm run check` | 依次执行 lint、typecheck、test |

示例：

```bash
pnpm docs:run -- babel .artifacts --summary
pnpm docs:run-many -- .artifacts react babel --doc-concurrency=2 --page-concurrency=4
pnpm docs:run-many -- .artifacts-heavy node typescript webpack --summary
pnpm docs:run -- php .artifacts-php --source-dir=/path/to/php-manual --summary
pnpm docs:check-updates -- react babel --format=markdown
```

> 说明：`pnpm` 支持 `pnpm <script>` 作为 `pnpm run <script>` 的简写；脚本命名与参数仍以本仓库 `package.json` 为事实源。

## 项目文档

详细设计与规划统一维护在 `docs/`：

- `docs/architecture.md`：当前架构、模块边界、运行流与维护原则。
- `docs/original-devdocs-differences.md`：与原版 `/Users/bing/Projects/devdocs` 的差异。
- `docs/public-api.md`：包级公开 API 导出边界与变更规则。
- `docs/quality-baseline.md`：离线回归、成功判定、文件边界和仍未修复的已知问题。
- `docs/roadmap.md`：未来规划、清理策略和扩展优先级。
- `docs/rearchitecture-plan.yaml`：机器可读的架构状态快照。

## 当前已迁移文档

`pnpm docs:list` 当前输出以下文档定义：

| ID | 名称 | 来源 |
| --- | --- | --- |
| `angular` | Angular | `https://angular.dev/` |
| `astro` | Astro | `https://docs.astro.build/en/` |
| `axios` | Axios | `https://axios-http.com/docs/` |
| `babel` | Babel | `https://babeljs.io/docs/` |
| `bootstrap` | Bootstrap | `https://getbootstrap.com/docs/5.3/` |
| `bun` | Bun | `https://bun.com/docs/` |
| `c` | C | `https://en.cppreference.com/w/c/` |
| `couchdb` | CouchDB | `https://docs.couchdb.org/en/3.5.1/` |
| `dart` | Dart | `https://api.dart.dev/stable/2.18.5/` |
| `date-fns` | date-fns | `https://date-fns.org/v2.29.2/docs/` |
| `deno` | Deno | `https://docs.deno.com/` |
| `django` | Django | `https://docs.djangoproject.com/en/6.0/` |
| `docker` | Docker | `https://docs.docker.com/` |
| `duckdb` | DuckDB | `https://duckdb.org/docs/current/` |
| `electron` | Electron | `https://www.electronjs.org/docs/latest` |
| `eslint` | ESLint | `https://eslint.org/docs/latest/` |
| `esbuild` | esbuild | `https://esbuild.github.io/` |
| `es-toolkit` | es-toolkit | `https://raw.githubusercontent.com/toss/es-toolkit/v1.45.1/docs/` |
| `express` | Express | `https://expressjs.com/en/` |
| `fastapi` | FastAPI | `https://fastapi.tiangolo.com/` |
| `git` | Git | `https://git-scm.com/docs/` |
| `go` | Go | `http://localhost:6060/pkg/` |
| `htmx` | htmx | `https://htmx.org/` |
| `http` | HTTP | `https://developer.mozilla.org/en-US/docs/Web/HTTP/` |
| `jest` | Jest | `https://jestjs.io/docs/` |
| `jq` | jq | `https://jqlang.org/manual/v1.7/` |
| `jsdoc` | JSDoc | `https://jsdoc.app/` |
| `jquery` | jQuery | `https://api.jquery.com/` |
| `jquerymobile` | jQuery Mobile | `https://api.jquerymobile.com/` |
| `jqueryui` | jQuery UI | `https://api.jqueryui.com/` |
| `koa` | Koa | `https://github.com/koajs/koa/blob/v3.0.0/docs/` |
| `kubernetes` | Kubernetes | `https://kubernetes.io/docs/reference/kubernetes-api/` |
| `lit` | Lit | `https://lit.dev/docs/` |
| `lit~2` | Lit | `https://lit.dev/docs/v2/` |
| `lit~1` | Lit | `https://lit.dev/docs/v1/` |
| `lodash` | lodash | `https://lodash.com/docs/4.18.1/` |
| `man` | Linux man pages | `https://man7.org/linux/man-pages/` |
| `mdn-css` | MDN CSS Reference | `https://developer.mozilla.org/en-US/docs/Web/CSS/` |
| `mdn-dom` | MDN Web APIs | `https://developer.mozilla.org/en-US/docs/Web/API/` |
| `mdn-html` | MDN HTML Reference | `https://developer.mozilla.org/en-US/docs/Web/HTML/` |
| `mdn-javascript` | MDN JavaScript Reference | `https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/` |
| `mdn-svg` | MDN SVG | `https://developer.mozilla.org/en-US/docs/Web/SVG/` |
| `mdn-web-extensions` | MDN Web Extensions | `https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/` |
| `mdn-xslt-xpath` | MDN XSLT & XPath | `https://developer.mozilla.org/en-US/docs/Web/XML/` |
| `nextjs` | Next.js | `https://nextjs.org/docs/` |
| `nginx` | nginx | `https://nginx.org/en/docs/` |
| `node` | Node.js | `https://nodejs.org/api/` |
| `npm` | npm | `https://docs.npmjs.com/` |
| `php` | PHP | `https://www.php.net/manual/en/` |
| `playwright` | Playwright | `https://playwright.dev/docs/` |
| `postgresql` | PostgreSQL | `https://www.postgresql.org/docs/18/` |
| `prettier` | Prettier | `https://prettier.io/docs/` |
| `puppeteer` | Puppeteer | `https://github.com/puppeteer/puppeteer/blob/v7.1.0/docs/api.md` |
| `python` | Python | `https://docs.python.org/3.14/` |
| `rails` | Ruby on Rails | `https://api.rubyonrails.org/` |
| `react` | React | `https://reactjs.org/docs/` |
| `redis` | Redis | `https://redis.io/docs/latest/commands/` |
| `rethinkdb` | RethinkDB | `https://rethinkdb.com/` |
| `rethinkdb~ruby` | RethinkDB | `https://rethinkdb.com/` |
| `rethinkdb~python` | RethinkDB | `https://rethinkdb.com/` |
| `rethinkdb~java` | RethinkDB | `https://rethinkdb.com/` |
| `ruby` | Ruby | `https://docs.ruby-lang.org/en/4.0/` |
| `rust` | Rust | `https://doc.rust-lang.org/` |
| `rxjs` | RxJS | `https://rxjs.dev/` |
| `sass` | Sass | `https://sass-lang.com/documentation/` |
| `socketio` | Socket.IO | `https://socket.io/docs/v4/` |
| `socketio~3` | Socket.IO | `https://socket.io/docs/v3/` |
| `socketio~2` | Socket.IO | `https://socket.io/docs/v2/` |
| `sqlite` | SQLite | `https://sqlite.org/` |
| `svelte` | Svelte | `https://svelte.dev/docs/svelte/` |
| `tailwindcss` | Tailwind CSS | `https://tailwindcss.com/docs/` |
| `threejs` | Three.js | `https://threejs.org/docs/` |
| `typescript` | TypeScript | `https://www.typescriptlang.org/docs/` |
| `vite` | Vite | `https://vite.dev/` |
| `vite~7` | Vite | `https://v7.vite.dev/` |
| `vite~6` | Vite | `https://v6.vite.dev/` |
| `vite~5` | Vite | `https://v5.vite.dev/` |
| `vite~4` | Vite | `https://v4.vite.dev/` |
| `vite~3` | Vite | `https://v3.vite.dev/` |
| `vitest` | Vitest | `https://vitest.dev/` |
| `vitest~3` | Vitest | `https://v3.vitest.dev/` |
| `vitest~2` | Vitest | `https://v2.vitest.dev/` |
| `vueuse` | VueUse | `https://vueuse.org/` |
| `webpack` | webpack | `https://webpack.js.org/` |
| `zsh` | Zsh | `https://zsh.sourceforge.io/Doc/Release/` |

## 架构分层

```text
src/
├── cli.ts                  # CLI 薄入口
├── cli/                    # CLI 命令、help 与观测输出
├── cli-options.ts          # CLI 参数解析
├── domain/                 # DocDefinition、Artifact、RunReport 等契约
├── fetcher/                # HTTP、本地文件、缓存、重试抓取器
├── html-core/              # DOM 清洗、链接、语义、代码块等通用 HTML 处理
├── markdown/               # HTML 到 Markdown 的结构化转换
├── pipeline/               # 通用页面转换与路径/base URL 处理
├── runtime/                # crawl runner、runDoc、runDocs、debug page、summary
├── scrapers/               # 已迁移文档定义与 registry
├── storage/                # 文件产物写入、meta/manifest/docs.json
├── structured/             # section/chunk 结构化输出
└── updates/                # 版本更新检查与报告格式化
```

核心流程：

```text
DocDefinition
  -> resolve version / build start URLs
  -> Fetcher 获取页面
  -> HTML pipeline 清洗与链接发现
  -> transform 生成 PageArtifact
  -> ArtifactWriter 写入 pages/index/manifest/meta/markdown/structured
  -> RunReport + summary 校验
```

## 产物边界

- 抓取产物默认写入 `.artifacts/`，这是运行输出，不提交。
- 临时 smoke 或测试产物建议使用 `.artifacts-*`，同样不提交。
- `docs/` 是项目说明与资料目录，不再作为默认抓取输出目录。
- 如果未来恢复前端展示层，`website/public/docs` 仍视为生成产物，不提交。

单文档输出通常包含：

```text
<output-dir>/<doc-id>/
├── pages/*.html
├── pages/*.md
├── pages/*.sections.json
├── index.json
├── manifest.json
└── meta.json
```

## 增加或迁移文档

1. 在 `src/scrapers/` 新增小而专注的文档定义文件。
2. 优先复用 `createRuleBasedDocDefinition`、`html-core`、`pipeline` 与 `runtime/html-filters` 中已有能力。
3. 在 `src/scrapers/registry.ts` 注册文档；若是历史版本，优先复用 `createVersionedDocDefinition(s)`。
4. 添加聚焦测试到 `tests/`，使用最小 fixture 验证路径、entries、filter 与版本 pin 行为。
5. 运行：

```bash
pnpm run check
pnpm run build
pnpm docs:run -- <doc-id> .artifacts --summary
```

## 验证与发布

本地提交前建议至少执行：

```bash
pnpm run check
pnpm run build
pnpm docs:list
```

涉及 scraper 行为时，再补充：

```bash
pnpm docs:run -- <doc-id> .artifacts --summary
pnpm docs:run-many -- .artifacts react babel --summary
pnpm docs:smoke -- --docs=<doc-id> --output-dir=.artifacts-smoke
```

> Go 文档沿用原版 DevDocs 的本地 `godoc` 采集方式；运行 `go` 前需先启动 `godoc -http 0.0.0.0:6060`，再执行 `pnpm docs:run -- go .artifacts --summary`。
> PHP 原版是本地 `FileScraper`；若已从 `php.net/download-docs.php` 解压英文手册，可用 `--source-dir=/path/to/php-manual` 避免 7k+ 页面逐个走线上 CDN。长耗时线上压测可配 `--page-concurrency=8 --cache-max-age-ms=86400000`。

CI 会在 `main`、`codex/**` 分支 push 以及 PR 上运行 lint、typecheck、test、build。计划任务会定期生成更新检查报告与 live smoke 报告。

## 维护原则

- 保持 KISS：先复用现有小工具，避免提前抽象大型框架。
- 以真实运行结果为准：README、docs 与脚本说明必须能从 `package.json`、CLI 输出和测试结果复现。
- `docs/` 与 `.artifacts/` 职责分离，避免把运行产物误提交。
- 包级 API 只从根入口导出；新增导出前先同步 `src/index.ts`、`package.json` exports、测试与 `docs/public-api.md`。
- 删除代码前先用 `rg` 确认引用，再运行 `pnpm run check && pnpm run build`；`build` 会先清理 `dist/`，避免旧产物误导验证。
- 新增 TypeScript API 应补充 TSDoc，新增 scraper 应有测试与最小 live 校验方式。
- 单文件超过 500 行时优先评估拆分；不要让文件超过 800 行。
