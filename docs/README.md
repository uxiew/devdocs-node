# docs 目录说明

> 最后更新：2026-05-06（Asia/Shanghai）

`docs/` 只保存项目级说明、迁移资料与占位目录，不作为默认抓取产物目录。运行 `pnpm docs:run`、`pnpm docs:run-many` 或 `pnpm docs:page` 时，默认输出目录是 `.artifacts/`。

## 当前文件

| 路径 | 用途 |
| --- | --- |
| `docs/README.md` | 说明 `docs/` 与运行产物的边界 |
| `docs/rearchitecture-plan.yaml` | 架构重规划与当前落地状态快照 |
| `docs/project/.gitkeep` | 保留项目资料目录 |
| `docs/sources/.gitkeep` | 保留上游资料目录 |
| `docs/exports/.gitkeep` | 保留人工整理导出目录 |

## 产物目录约定

- `.artifacts/`：本地默认抓取输出，已忽略。
- `.artifacts-*`：测试、smoke、临时验证输出，已忽略。
- `website/public/docs`：前端展示用文档产物，已忽略。
- `dist/`：TypeScript build 输出，已忽略。

## 已迁移文档定义

文档注册入口是 `src/scrapers/registry.ts`。当前 `pnpm docs:list` 覆盖：

- `babel`
- `mdn-javascript`
- `react`
- `typescript`
- `vite`、`vite~7`、`vite~6`、`vite~5`、`vite~4`、`vite~3`
- `vitest`、`vitest~3`、`vitest~2`
- `vueuse`

新增文档时，请优先修改 `src/scrapers/` 与 `tests/`，只在这里补充项目级说明，不要把抓取生成物放进 `docs/`。
