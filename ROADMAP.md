# ROADMAP — YSS UI 公开路线图

本路线图只记录**有真实 GitHub Issue / PR / Release 依据**的事项，按 `Released` / `In Progress` / `Planned` / `Research` 区分状态。尚未完成的功能不写入已发布功能清单；状态以 GitHub Issue 实际 state 与发布 tag 为准（采集 2026-12-14）。

主追踪总纲：[#89 YSS UI × 雨燕 Agentic 前端体系演进总纲（M0~M3）](https://github.com/iamyancong/yss-ui/issues/89)（open，`enhancement`）。其正文把演进分为 M0（基础合龙）、M1（双核能力升维）、M2（评测飞轮与开源破圈）、M3（生成式工场）四个里程碑。

## Released — 已发布

| 事项 | 依据 | 状态证据 |
| --- | --- | --- |
| M0-1 MCP 响应 TOON 紧凑序列化层 | [#90](https://github.com/iamyancong/yss-ui/issues/90)（closed 2026-12-01） | [`@yss-ui/mcp@0.14.0`](https://github.com/iamyancong/yss-ui/releases/tag/mcp%400.14.0)，`docs/changelog/mcp.md` v0.14.0 记录 `format: 'toon'` |
| M0-2/3 Vue 3 MCP App 内核与 YFormily/YTable 实时交互预览卡 | [#91](https://github.com/iamyancong/yss-ui/issues/91)（closed 2026-12-01） | 同一 release `mcp@0.14.0`，新增 `preview_yss_schema` 与 `ui://yss-ui/preview.html` |
| M0-4 Tier 2b 确定性脚本工程治理 Skills 三件套 | [#92](https://github.com/iamyancong/yss-ui/issues/92)（closed 2026-12-01） | [`@yss-ui/skills@1.15.0`](https://github.com/iamyancong/yss-ui/releases/tag/skills%401.15.0)，接入 `pnpm validate:skills` |
| 在线文档地址、专题指南与更新日志索引 | — | [`@yss-ui/mcp@0.16.0`](https://github.com/iamyancong/yss-ui/releases/tag/mcp%400.16.0)，`docs/changelog/mcp.md` v0.16.0 |
| 官方 Vite 插件与统一消费契约 | [#24](https://github.com/iamyancong/yss-ui/issues/24) / [#25](https://github.com/iamyancong/yss-ui/issues/25) 相关评估 | `@yss-ui/components@1.7.0` 起，`./vite` 与 `consumption.json` 已发布；[统一消费报告](docs/guide/unified-consumption.md) |
| API 快照门禁与行为契约测试 | [#50](https://github.com/iamyancong/yss-ui/issues/50)（closed） | `api-snapshot/`、`pnpm check:api-snapshot` 纳入 `pnpm quality` 与 CI |
| 多包自动化发版与 MCP 索引强制同步 | [#29](https://github.com/iamyancong/yss-ui/issues/29)（closed） | `mcp@0.3.3`、`.github/workflows/release.yml`、`scripts/release/verify-published-release.mjs` |
| 当前稳定版本 | — | `components@1.13.1`、`mcp@0.16.2`、`skills@1.15.0`、`skills-cli@1.2.2`、`hooks@1.3.0`、`utils@1.0.7`、`theme@1.0.4`（见 [Releases](https://github.com/iamyancong/yss-ui/releases)） |

> 当前已发布能力以 [README.zh-CN.md](README.zh-CN.md) / [README.md](README.md) 与 [MCP Server 查询](docs/guide/mcp.md) 为准；本页后续分类的内容**均不属于已发布功能**。

## In Progress — 开发中 / 持续维护

当前仓库没有标记为 `in progress` 的功能 Issue。以下为**已有公开 Issue 且尚未修复**、或已在持续执行的维护工作流，均可验证：

| 事项 | 依据 | 说明 |
| --- | --- | --- |
| YCron 回显 Cron 表达式丢失指定日期/星期条件 | [#97](https://github.com/iamyancong/yss-ui/issues/97) | **open**（`bug`，2026-12-04 创建），待修复；未关闭 |
| YTable 1.13.1 `selectedRowKeys` 兜底主键静默行为变更 | [#99](https://github.com/iamyancong/yss-ui/issues/99) | **open**（`bug`，2026-12-09 创建），待修复；未关闭 |
| 组件可靠性与回归测试 | [CI 工作流](https://github.com/iamyancong/yss-ui/blob/main/.github/workflows/ci.yml)、[测试覆盖矩阵](docs/guide/test-coverage.md) | 持续执行的门禁与覆盖率维护，含低覆盖模块待补清单 |
| API 兼容性与敏感行为契约 | [CONTRIBUTING.md](CONTRIBUTING.md)、`scripts/release-behavior-allowlist.json` | 每次改动经 `check:api-snapshot` 与行为契约测试 |
| 依赖与依赖安全维护 | [.github/dependabot.yml](.github/dependabot.yml)、[#84](https://github.com/iamyancong/yss-ui/pull/84) 等 Dependabot PR | 已合并的依赖更新 PR 与 `pnpm.overrides` 持续维护 |
| 文档同步、MCP 索引同步与 Agent Skills 评测 | [MAINTAINERS.md](MAINTAINERS.md) | `pnpm validate:docs`、`pnpm mcp:index`、`pnpm eval:skills`、`pnpm validate:skills` |

## Planned — 已规划

以下均来自 [#89](https://github.com/iamyancong/yss-ui/issues/89) 总纲，Issue 当前为 **open**，状态按总纲原文标注：

| 里程碑 | 事项 | Issue | 总纲标注 |
| --- | --- | --- | --- |
| M1-3 | 企业级 AI 物料族：`YCitationPreview`、`YFormily` 智能萃取、`NL2Condition`、`YThoughtChain`、`YApprovalCard`（按需子路径 `./ai`） | [#93](https://github.com/iamyancong/yss-ui/issues/93) | ⏸️ 已验证封存（待真实业务接入），**未发布** |
| M2-1 | YSS SkillForge：Tier 3 编译级沙盒评测与 Executor-Analyst-Mutator 自进化闭环 | [#94](https://github.com/iamyancong/yss-ui/issues/94) | 📋 规划待办，**未发布** |
| M2-2 | `@yss-ui/mcp-app-sdk` 与 `@yss-ui/ag-ui-vue` | [#95](https://github.com/iamyancong/yss-ui/issues/95) | 📋 规划待办，**未发布** |
| M1-1 / M1-2 / M1-4 / M2-3 | 雨燕侧 MCP Apps 控制台、故障归因诊所、Always-on 巡检、Trust-Gated 网关 | [yuyan#70](https://github.com/iamyancong/yuyan/issues/70)、[#71](https://github.com/iamyancong/yuyan/issues/71)、[#72](https://github.com/iamyancong/yuyan/issues/72)、[#73](https://github.com/iamyancong/yuyan/issues/73) | 📋 规划待办（**关联下游仓库**，非 yss-ui 已发布能力） |

## Research — 调研中

| 方向 | 依据 | 说明 |
| --- | --- | --- |
| M2/M3 生成式微前端工场 | [#89](https://github.com/iamyancong/yss-ui/issues/89) 总纲 M2~M3、[yuyan#73](https://github.com/iamyancong/yuyan/issues/73) | 总纲中列为 M2~M3 提案，尚无本仓库实现或 Release |
| Tier 3 编译级 Skills 评测范式 | [#94](https://github.com/iamyancong/yss-ui/issues/94) 背景（5-Tier Evals、self-improving-agent-skills 参考范式） | 调研/规划阶段，现有 `validate:skills` 只覆盖 Tier 1 / 1b / 2 / 2b |
| AG-UI / MCP Apps 的 Vue 3 生态适配 | [#95](https://github.com/iamyancong/yss-ui/issues/95) 背景 | 参考生态现状调研，尚无发布包 |
| 国际化与社区贡献体验 | [CONTRIBUTING.md](CONTRIBUTING.md)、[ROADMAP.md](ROADMAP.md)、[docs/guide/open-source-impact.md](docs/guide/open-source-impact.md) | 面向国际开发者的文档与治理建设持续推进；GitHub Discussions 是否开启由维护者决定 |

## 后续方向（不改变上述状态）

按总纲与现有体系，未来计划可能涉及：Vue 3 企业级组件体系、MCP 查询与交互预览、Agent Skills 评测、AI Agent 开发体验、MCP Apps、AG-UI Vue、自动化测试与 API 兼容性、国际化与社区贡献。以上方向**均未写入已发布功能清单**，状态变更以对应 Issue / PR / Release 为准。

维护工作流与可验证链路见 [MAINTAINERS.md](MAINTAINERS.md)；生态现状见 [生态与下游应用](docs/guide/ecosystem.md)；影响力数据见 [开源影响力证据](docs/guide/open-source-impact.md)。
