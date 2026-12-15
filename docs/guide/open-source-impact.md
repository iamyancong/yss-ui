---
title: 开源影响力证据
description: 基于 npm 官方下载统计 API、GitHub Releases / Issues / Actions 与公开下游依赖的可验证影响力数据
toc: content
---

# 开源影响力证据

本页只使用**真实公开数据**，用于说明 YSS UI 的公开可获取性与维护活跃度。所有数值都标明数据来源、时间范围与采集时间，并附可验证链接。本页不建设独立统计平台，优先使用动态徽章与官方链接。

**采集时间：2026-12-14（GMT+8）**。数据为采集时刻的快照，会随时间变化；需要最新值时请访问下方数据源自行复核。

## 1. 已公开发布的 npm 包

来源：npm registry 官方 API `https://registry.npmjs.org/<encoded-package>`（采集 2026-12-14）。

| 包 | 最新 `dist-tags.latest` | 已发布版本数 | 首次发布时间（`time.created`） |
| --- | --- | --- | --- |
| [`@yss-ui/components`](https://www.npmjs.com/package/@yss-ui/components) | 1.13.1 | 32 | 2026-09-09 |
| [`@yss-ui/hooks`](https://www.npmjs.com/package/@yss-ui/hooks) | 1.3.0 | 5 | 2026-09-09 |
| [`@yss-ui/utils`](https://www.npmjs.com/package/@yss-ui/utils) | 1.0.7 | 2 | 2026-09-09 |
| [`@yss-ui/theme`](https://www.npmjs.com/package/@yss-ui/theme) | 1.0.4 | 2 | 2026-09-09 |
| [`@yss-ui/mcp`](https://www.npmjs.com/package/@yss-ui/mcp) | 0.16.2 | 49 | 2026-08-27 |
| [`@yss-ui/skills`](https://www.npmjs.com/package/@yss-ui/skills) | 1.15.0 | 34 | 2026-08-27 |
| [`@yss-ui/skills-cli`](https://www.npmjs.com/package/@yss-ui/skills-cli) | 1.2.2 | 10 | 2026-08-27 |

另有公开脚手架包 [`@yss-ui/create`](https://www.npmjs.com/package/@yss-ui/create) 与 [`create-yss-app`](https://www.npmjs.com/package/create-yss-app)（均为 1.4.2）。

## 2. npm 下载统计

来源：npm 官方下载统计 API `https://api.npmjs.org/downloads/point/<period>/<package>`。

- **时间范围**：`last-month` = 2026-11-14 → 2026-12-13；`last-week` = 2026-12-07 → 2026-12-13；`last-day` = 2026-12-13。
- **采集时间**：2026-12-14。
- 可复核示例：`https://api.npmjs.org/downloads/point/last-month/@yss-ui%2Fcomponents`。

| 包 | last-month | last-week | last-day |
| --- | --- | --- | --- |
| `@yss-ui/components` | 1,765 | 467 | 1 |
| `@yss-ui/hooks` | 603 | 87 | 0 |
| `@yss-ui/utils` | 412 | 70 | 0 |
| `@yss-ui/theme` | 393 | 63 | 0 |
| `@yss-ui/mcp` | 3,375 | 943 | 5 |
| `@yss-ui/skills` | 1,840 | 140 | 4 |
| `@yss-ui/skills-cli` | 819 | 74 | 12 |

动态徽章（随时间自动更新，无需维护数值）：

```
https://img.shields.io/npm/dm/@yss-ui/components
https://img.shields.io/npm/dm/@yss-ui/mcp
https://img.shields.io/npm/dm/@yss-ui/skills
```

> **重要说明**：npm 下载次数**不等于独立用户数量**。下载统计包含 CI 构建、依赖重复安装、镜像同步与自动化测试等机器流量，也不区分同一用户的多次安装。**不得把各包下载量之和描述为独立用户量**，不得据此推算企业采用数、活跃项目数或独立贡献者数。若某接口临时不可访问，本页保留数据源链接并说明无法获取，不填入猜测数值。

## 3. GitHub 公开记录

来源：GitHub REST API `https://api.github.com/repos/iamyancong/yss-ui`（采集 2026-12-14）。

| 指标 | 采集值 | 说明 |
| --- | --- | --- |
| Star | 2 | 动态徽章：`https://img.shields.io/github/stars/iamyancong/yss-ui` |
| Fork | 0 | — |
| Open issues（含 PR） | 18 | 详见 [Issues](https://github.com/iamyancong/yss-ui/issues) |
| Watchers / subscribers | 0 | — |
| GitHub Discussions | 未开启 | `has_discussions: false`；是否开启由维护者决定 |
| License | MIT | [LICENSE](https://github.com/iamyancong/yss-ui/blob/main/LICENSE) |
| 仓库创建时间 | 2026-09-08 | — |
| 默认分支 | `main` | — |

### Releases

来源：`/repos/iamyancong/yss-ui/releases`。采集时最近 20 条中可见 17 个发布标签，最新若干条：

| Tag | 发布时间 |
| --- | --- |
| `mcp@0.16.2` | 2026-12-08 |
| `mcp@0.16.0` | 2026-12-08 |
| `components@1.13.1` | 2026-12-08 |
| `mcp@0.15.0` / `components@1.13.0` | 2026-12-07 |
| `skills@1.15.0` | 2026-12-01 |
| `skills-cli@1.2.2` | 2026-11-30 |

完整列表见 [GitHub Releases](https://github.com/iamyancong/yss-ui/releases)。

### Issues / PR / Actions

- 已关闭 Issue 中的代表性维护案例见 [MAINTAINERS.md](https://github.com/iamyancong/yss-ui/blob/main/MAINTAINERS.md)（Issue → 修复 → 回归测试 → Release 链路）。
- 当前待解决问题：[#97](https://github.com/iamyancong/yss-ui/issues/97)（YCron 回显）、[#99](https://github.com/iamyancong/yss-ui/issues/99)（YTable `selectedRowKeys` 兜底主键行为），**均为 open**。
- GitHub Actions：采集时 `total_count = 431` 次运行记录，最近一次 `CI / CD Pipeline` 成功（2026-12-14）；公开运行记录见 [Actions](https://github.com/iamyancong/yss-ui/actions)。
- 贡献者记录（`/contributors`）：`iamyancong` 168 次、`github-actions[bot]` 51 次、`dependabot[bot]` 6 次、`cursoragent` 2 次。**Bot 的自动化提交不计为社区贡献者提交**，本页不据此宣称独立贡献者数量。

## 4. 测试覆盖率与质量证据

- [测试覆盖矩阵](/guide/test-coverage.md)（由仓库覆盖率数据生成）：全库行覆盖率 81.56%、分支 76.17%、函数 72.51%、语句 81.56%；同时如实列出低覆盖模块（如 `theme/colors` 0%、`utils/getUrlData` 10%）。
- `api-snapshot/` 保存所有导出组件 Props / Emits / Slots / Exposed 与 Hooks 类型签名基准；`pnpm check:api-snapshot` 纳入 `pnpm quality` 与 CI。
- CI 工作流 [`.github/workflows/ci.yml`](https://github.com/iamyancong/yss-ui/blob/main/.github/workflows/ci.yml) 并行执行 lint、类型检查、单测与 Node 测试、Skills 安全扫描、包构建、消费端集成与文档构建，全部通过后部署 GitHub Pages。

## 5. 公开下游依赖声明

[Yuyan](https://github.com/iamyancong/yuyan) 是**同一维护者开发的关联下游应用**，不是独立第三方采用案例。其默认分支 `feat/github-actions-build` 的公开 `package.json` 声明：

```json
"@yss-ui/components": "^1.13.1",
"@yss-ui/hooks": "^1.2.1",
"@yss-ui/utils": "^1.0.6"
```

`vite.config.ts` 中还将 `@yss-ui/components` 拆分为 `vendor-yss-ui` 构建分块，并提供 Monaco 隔离插件。详见 [生态与下游应用](/guide/ecosystem)。

其他公开消费证据仅限上述 npm 包的公开发布记录与下载统计；未经授权的企业名称、客户信息、内部项目截图与内部服务地址不予公开。

## 6. 数据使用约定

- 数据只用于说明项目公开可获取、可持续维护与真实集成情况，**不用于包装用户规模或企业采用规模**。
- 引用时须同时标明数据来源与时间范围；数值变化以官方 API 实时结果为准。
- 社区使用案例采取自愿提交方式，入口见 [生态与下游应用 · 社区案例征集](/guide/ecosystem)。
