# devdocs-node

> 更新：2026-10-26（Asia/Tokyo）

用 Node.js + TypeScript 实现的 DevDocs 风格文档采集内核：抓取、清洗、索引、Markdown/结构化输出，以及可验证的本地文档快照。不是原版 Web 应用的完整替代品，也没有连接外部发布服务。

## 当前优先方向

优先完善现有文档的抓取、清洗、索引和产物消费，而不是增加 scraper 数量或继续扩建 CI/发布。下一步从单页/全量语义一致性、重定向 URL 处理开始；顺序与验收条件见[核心功能计划](docs/roadmap.md)，阅读导航见 [docs/README.md](docs/README.md)。现有安全和测试门禁继续保留。

## 快速开始

要求 Node.js 22+、`pnpm@10.26.0`。

```bash
pnpm install --frozen-lockfile
pnpm docs:list
pnpm run check
pnpm run verify:package
```

Vitest 每轮测试前会清理并构建 `dist/`，CLI 黑盒测试使用本轮编译产物；直接运行单个测试也一样，不需要预先手工构建。

新验证文件需要先 `git add`，再运行 `verify:clean`；它只复制已跟踪文件的当前内容。依赖安装会访问包注册表，抓取验收使用离线 fixture，不执行外部发布。

`src/` 是唯一生产源码入口。`dist/`、`.artifacts/`、`.artifacts-*` 都是生成物，不提交到 Git。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `pnpm docs:list` | 当前文档与版本变体列表，以 registry 为准 |
| `pnpm docs:page -- <doc-id> [path-or-url] --output-dir=.artifacts-debug` | 单页调试，建议使用独立目录 |
| `pnpm docs:run -- <doc-id> [output-dir] --summary` | 单文档构建、质量检查和本地快照替换 |
| `pnpm docs:run-many -- [output-dir] [doc-id...] --summary` | 批量构建与失败续跑 |
| `pnpm docs:manifest -- [output-dir]` | 校验完整快照并生成 `docs.json` |
| `pnpm docs:check-updates -- [doc-id...] --format=markdown` | 查询上游版本，不修改 scraper |
| `pnpm docs:smoke -- --docs=koa --output-dir=.artifacts-smoke` | 真实网络 smoke；不同于离线测试 |
| `pnpm run check` | lint、类型检查、构建、测试 |
| `pnpm run build` | 清空旧 `dist/` 后重新编译 |
| `pnpm run verify:package` | 重建并打本地 tarball，验证独立消费者的 API、类型和安装后的 CLI |
| `pnpm run verify:clean` | Node 22 下以空依赖目录和空 store 运行冻结安装及全部质量/消费检查 |

示例：

```bash
pnpm docs:run -- koa .artifacts --page-concurrency=4 --summary
pnpm docs:run-many -- .artifacts react koa --doc-concurrency=2 --page-concurrency=4 --summary
pnpm docs:run-many -- .artifacts --resume-failed --summary
pnpm docs:run -- php .artifacts-php --source-dir=/path/to/php-manual --summary
```

批量自定义输出目录请写为 `./output` 或绝对路径，避免被识别成文档 ID。完整参数使用 `pnpm dev -- --help` 查看。

## 使用前先了解的边界

- **失败不等于替换成功。** 页面处理或质量检查失败时，CLI 退出非零；快照行为、恢复步骤见[质量基线](docs/quality-baseline.md)。
- **旧目录不会被静默认证。** 没有完成凭据的历史产物仍可读取，但不会自动安装；目录生成遇到这些旧产物时拒绝覆盖旧目录清单。需要重新构建，而不是手工伪造凭据。
- **单页调试不是整份文档构建。** 不要用 `docs:page` 修改已提交快照；这样会使校验值失效。使用上表中的独立调试目录。
- **来源版本不是 latest。** 构建记录版本来源，更新检查另查 latest。配置声明不等于上游页面的实时版本观测。
- **K01–K07 已全部转为普通回归。** 本地通过不代表真实站点、其他平台或外部发布已验收，详情见质量基线。

## 项目结构与文档

- [架构与目录](docs/architecture.md)：模块责任、运行流、产物布局。
- [质量基线](docs/quality-baseline.md)：测试入口、快照边界、恢复、已知缺陷；验收状态以此为准。
- [公开 API](docs/public-api.md)：兼容范围与扩展方式。
- [核心功能计划](docs/roadmap.md)：当前优先级、实施顺序与验收条件。
- [与原版的差异](docs/original-devdocs-differences.md)：行为参考与刻意不兼容项。
- [迁移记录](docs/scraper-migration-notes.md)：历史站点迁移和当时的验证记录。
