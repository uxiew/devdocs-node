# docs 目录说明

> 最后更新：2026-05-08（Asia/Shanghai）

`docs/` 只保存项目级设计、迁移决策与维护路线，不保存抓取生成物。运行 `pnpm docs:run`、`pnpm docs:run-many` 或 `pnpm docs:page` 时，默认输出目录仍是 `.artifacts/`。

## 文档索引

| 路径 | 用途 |
| --- | --- |
| `docs/architecture.md` | 当前 Node 版架构、模块边界、运行流与维护原则 |
| `docs/original-devdocs-differences.md` | 与原版 `/Users/bing/Projects/devdocs` 的架构、能力、产物差异 |
| `docs/quality-baseline.md` | 离线基线、产物契约与未修复的预期失败用例 |
| `docs/public-api.md` | 包级公开 API 导出边界与变更规则 |
| `docs/roadmap.md` | 未来规划、清理策略、扩展优先级 |
| `docs/rearchitecture-plan.yaml` | 面向自动化/脚本读取的架构状态快照 |
| `docs/scraper-migration-notes.md` | 复杂文档迁移状态、原版实现映射与验证记录 |

## 产物目录约定

- `.artifacts/`：本地默认抓取输出，已忽略。
- `.artifacts-*`：测试、smoke、临时验证输出，已忽略。
- `dist/`：TypeScript build 输出，已忽略；`pnpm run build` 会先清空再生成。
- `website/public/docs`：如果未来恢复前端展示层，该目录仍视为生成产物，不提交。

## 维护约束

- 新增架构说明优先更新现有文档，避免散落多个重复 Markdown。
- 新增运行能力必须能被 `package.json` 脚本、测试或 CI 引用；否则不要提交空壳目录。
- 抓取产物、缓存、临时 smoke 报告只放 `.artifacts*`，不要放入 `docs/`。
