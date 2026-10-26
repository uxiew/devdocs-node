# 架构与目录

> 更新：2026-10-26（Asia/Tokyo）

项目只负责文档采集与本地产物，不包含 Web UI、离线浏览器或远端分发。保留单包结构，不引入服务拆分或外部队列。

## 目录责任

```text
src/
├── cli.ts / cli-options.ts  # 入口与参数解析
├── cli/                    # 命令组装、日志、退出码
├── domain/                 # 文档、Writer、报告等类型契约
├── fetcher/                # HTTP、取消预算、备用传输、本地文件、只读请求缓存
├── html-core/              # 通用 DOM/链接/代码块处理
├── pipeline/               # 页面路径与通用 transform
├── markdown/               # HTML 到 Markdown
├── structured/             # sections/chunks
├── scrapers/               # 站点定义；shared 只放真正共用的站点逻辑
├── runtime/                # 动态队列、运行状态、运行编排、来源版本、摘要
├── storage/                # 文件边界、元信息、目录与诊断
│   └── snapshots/          # lock、receipt、session：互斥、完整性、提升/回滚
└── updates/                # latest 查询与更新报告
```

- `tests/`：离线 fixture、回环 HTTP、CLI 子进程和文件系统故障注入；`setup-build.ts` 在启动测试 worker 前统一构建，watch 重跑时也刷新产物。
- `scripts/`：干净安装与打包消费验证；`package-consumer/` 是独立消费 fixture，不随包分发。
- `docs/`：当前契约与历史迁移说明，不放抓取产物。
- `.github/workflows/`：质量检查、更新报告和真实网络 smoke；没有自动发布链路。

删除了无人引用的 `html-core/index.ts`、`structured/index.ts`，以及只转发导出的 `shared/dom-helpers.ts`、`shared/link-helpers.ts`。调用方直接引用真正实现。`markdown/index.ts` 仍是公开包入口的组成部分，不能按“barrel 都多余”删除。

## 运行流

```text
CLI / runDocs
  -> 组装 DocDefinition、Fetcher、Writer
  -> runDoc 请求可选的 Writer 写入会话
  -> 解析来源版本（不是 latest）
  -> 创建单次 runState
  -> 动态队列抓取 / preParse / filters / transform
  -> 向 candidate 写 HTML、Markdown、sections、index、manifest、meta
  -> 验证处理结果、质量基线和完整文件集合
  -> 生成完成凭据，串行提升目录；失败撤销候选
  -> RunReport / summary / 本地 docs.json

checkUpdates -> resolveLatestVersion 或兼容的 resolveVersion
```

请求预算与取消由 `fetcher` 负责，运行期可变分类放在上下文的 `runState`，不能存入模块级共享 Map。

`runDoc` 不直接依赖具体 File Writer；通过可选 `beginRun` 保持原有自定义 Writer 可用。文件快照实现集中在 `storage/snapshots/`，不放进 scraper。详细失败与兼容语义只维护在[质量基线](quality-baseline.md)和[公开 API](public-api.md)。

## 产物布局

```text
<output>/
├── <doc-id>/
│   ├── pages/**/*.html
│   ├── pages/**/*.md
│   ├── pages/**/*.sections.json
│   ├── index.json
│   ├── manifest.json
│   ├── meta.json
│   ├── .snapshot.json            # 完成凭据与文件 SHA-256
│   └── run-*.json               # CLI 诊断，不参与内容校验
├── docs.json
├── .cache/
└── .builds/
    ├── locks/                   # 文档锁与短期目录锁
    └── attempts/<doc-id>/<uuid>/ # candidate、previous、journal.json
```

正常成功后，当前页面路径不变，原目录作为 `previous/<doc-id>/` 保留。失败候选在可恢复异常下移除；不确定的恢复状态保留数据与锁，禁止继续猜测或覆盖。这里没有自动历史备份回收，不能把整个 `.builds/` 当作可随意删除的缓存。

## 维护原则

- 通用 HTML 能力放 `html-core`；站点特有逻辑留在 scraper，出现真实重复再抽取。
- 公共字段优先可选扩展；内部模块不随意从包根导出。
- 过期 YAML 状态镜像已删除，当前验收以 `quality-baseline.md` 为唯一记录，不再复制清单。
- 文件接近 800 行再评估责任拆分；现有行数门禁保持不变。
- 删除前检查引用；完成后运行 `pnpm run check && pnpm run build`。构建清理旧输出，避免已删除的模块仍留在 `dist`。
