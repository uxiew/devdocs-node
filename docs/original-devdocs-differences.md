# 与原版 DevDocs 的差异

> 更新：2026-10-24（Asia/Tokyo）
> 对照依据：本地原版 DevDocs 检出提交 `cf84cd89`；本轮没有重新运行 Ruby 测试或外网站点验收。

| 方面 | 原版 | 当前 Node 实现 |
| --- | --- | --- |
| 定位 | 完整文档浏览器、抓取、搜索、离线与应用部署 | 抓取、转换和本地可验证产物 |
| 文档定义 | Ruby class + filter stack | TypeScript 对象与函数组合 |
| 抓取 | Requester 动态排队、响应信息 | 动态页面并发；Fetcher 仍主要返回正文 |
| 版本 | scraper release 与 latest 查询分别表达 | 来源版本/来源观测与 latest 分开，保留旧字段兼容 |
| 存储 | FileStore 替换、清理未触达文件 | 隔离候选、完成凭据、目录提升和失败恢复 |
| 索引 | `{ entries, types }` | 搜索项数组，刻意不兼容原版布局 |
| `db_size` | `db.json` 文件大小 | 页面 HTML UTF-8 字节之和 |
| 额外产物 | 页面数据库与打包 | Markdown、sections/chunks、本地完整性凭据 |
| 发布 | 应用部署、打包/上传任务 | 没有外部发布链路 |

保持原版作为行为参考，不照搬全局状态或继承层级；也不能把“借鉴原版”当作字节级或浏览器消费兼容保证。当前完整性与恢复边界见 [quality-baseline.md](quality-baseline.md)。

原版主要参考位置：`lib/docs/core/`、`lib/docs/storage/`、`lib/docs/scrapers/`、`lib/docs/filters/`、`lib/tasks/docs.thor`。Node 对应位置见 [architecture.md](architecture.md)。

缺 Web UI、离线搜索和官方分发是当前产品范围，不在本轮补齐。迁移覆盖以 `pnpm docs:list` 为准，历史记录见 [scraper-migration-notes.md](scraper-migration-notes.md)。
