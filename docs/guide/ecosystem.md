---
title: 生态与下游应用
description: YSS UI 公开发布的 npm 子包、MCP / Skills 工具链与关联下游应用 Yuyan 的真实集成关系
toc: content
---

# 生态与下游应用

本页说明 YSS UI 生态的**真实组成**与可验证的集成关系。所有包名、版本、依赖声明与代码引用均来自公开发布产物与公开仓库代码（采集 2026-12-14）。未获授权的企业名称、客户信息、内部项目截图与内部服务地址不予公开。

## 1. YSS UI Components

[`@yss-ui/components`](https://www.npmjs.com/package/@yss-ui/components) 是核心组件库，当前 `latest` 为 **1.13.1**，基于 Vue 3、Ant Design Vue 4 与 VXE-Table 4.19+。

- 组件：`YTable`、`YEditTable`、`YFormily`、`YTree`、`YButton`、`YCard`、`YMonaco`、`YMonacoDiff`、`YSheet`、`YEcharts`、`YFilePreview`、`YConditionBuilder`、`YFileImport`、`YCron`、`YMonthCalendar`、`YSplitPane`、`YConfigProvider` 等（MCP 索引收录 16 个组件条目）。
- 官方公开子路径（同一个包的 `exports`，不是要分别安装的功能包）：`./table`、`./formily`、`./monaco`、`./echarts`、`./sheet`、`./file-preview`、`./file-preview/pptx`、`./lite`、`./locale`、`./style.css`、`./dist/style.css`、`./vite`、`./consumption.json`、`./entries/*`。
- 官方 Vite 插件 `@yss-ui/components/vite` 自 **1.7.0** 起提供，**完整验收范围为 Vite 6**（Vite 5 仅完成包管理器解析验证）；`plugin.vitePeer` 为安装兼容范围，不等于浏览器验收范围。
- `@yss-ui/components/consumption.json` 是机器可读消费契约，AI 通过 MCP `get_consumption_contract({ componentsVersion })` 查询目标版本；未知版本不推断新能力。

配套基础包：[`@yss-ui/hooks`](https://www.npmjs.com/package/@yss-ui/hooks)（1.3.0，`useTableHeight`、`useTreeHeight` 等 6 个 Hook）、[`@yss-ui/utils`](https://www.npmjs.com/package/@yss-ui/utils)（1.0.7，`handleBlobResponse`、`downloadBlob` 等）、[`@yss-ui/theme`](https://www.npmjs.com/package/@yss-ui/theme)（1.0.4，静态 `colors` / `spacing` / `typography` Token；暗色主题由业务侧 Ant Design Vue `ConfigProvider` 提供）。

## 2. MCP Server

[`@yss-ui/mcp`](https://www.npmjs.com/package/@yss-ui/mcp)（0.16.2）是随包发布**离线索引**的只读 stdio MCP Server，零网络、零 LLM 依赖、确定性输出。

- 11 个工具：`get_consumption_contract`、`list_components`、`get_component_docs`、`get_demo`、`search_docs`、`list_skills`、`get_skill`、`get_codegen_rules`、`get_component_schema`、`get_test_coverage`、`preview_yss_schema`（参数见 [MCP Server 查询](/guide/mcp)）。
- 当前索引快照：27 个组件/Hook/工具条目、179 个官方 Demo、17 个组件 Schema、43 个 Skills，`componentsVersion: 1.13.0`（与组件库是发布批次对应关系，不保证逐位相同）。
- 一键安装器支持 12 个 AI 工具目标；Codex 使用 TOML `[mcp_servers.yss-ui]`，其他 IDE 使用 `mcpServers` / `servers` JSON，见 [Codex 集成指南](/guide/codex-integration)。
- `preview_yss_schema` 依赖宿主的 MCP Apps（`ui://`）能力，仅在支持的宿主中渲染交互预览卡；Codex 官方 MCP 文档未声明该能力，故不作兼容性承诺。

## 3. Agent Skills

[`@yss-ui/skills`](https://www.npmjs.com/package/@yss-ui/skills)（1.15.0）是消费端 AI Skills 的**唯一源码**（`packages/skills/*`），含 40+ 个 `SKILL.md` 规范与 `rules/` 硬规则源。仓库内通过 `pnpm sync:skills-docs`、`pnpm validate:skills` 保持派生副本与生成规则一致。

跨生态分发：官方 Skills 另通过 Vercel 维护的 [skills.sh](https://www.skills.sh) 公开分发仓 [`iamyancong/yss-ui-skills`](https://github.com/iamyancong/yss-ui-skills) 收录（导出白名单由 `skills.config.json` 与 `.github/workflows/export-skills-sh.yml` 维护）。带本地执行脚本的 Skill（如 `yss-create-microapp`）需要先同步到本地，MCP 的 `get_skill` 会给出前置提示，**禁止自行编写替代脚本**。

## 4. Skills CLI

[`@yss-ui/skills-cli`](https://www.npmjs.com/package/@yss-ui/skills-cli)（1.2.2，命令 `yss-skills`）负责把 Skills 同步到业务项目与 AI IDE：

```bash
npx -y @yss-ui/skills-cli sync
```

主目录 `.agents/skills/`，兼容软链 `.cursor/skills`、`.claude/skills`、`.trae/skills`、`.agent/skills`（Windows 拷贝），同时维护 `.cursorrules`、`.agents/rules/yss-ai-skills.md` 与 `.gitignore` / `.prettierignore` 标记块；不删除第三方 Skills。完整选项见 [Skills 技能同步](/guide/ai-skills) 与 [packages/skills-cli/README.md](https://github.com/iamyancong/yss-ui/blob/main/packages/skills-cli/README.md)。

## 5. 脚手架与其他公开包

| 包 | 版本 | 作用 |
| --- | --- | --- |
| [`@yss-ui/create`](https://www.npmjs.com/package/@yss-ui/create) | 1.4.2 | 微应用创建 CLI（`yss-create` / `create-yss-app`） |
| [`create-yss-app`](https://www.npmjs.com/package/create-yss-app) | 1.4.2 | `npm create yss-app` 入口 |
| `llms.txt` / `llms-full.txt` | — | 文档站静态全量上下文导出，见 [LLMs.txt 全量文档](/guide/llms) |

七个子包的公开发布状态、版本数与 npm 下载统计见 [开源影响力证据](/guide/open-source-impact)。

## 6. Yuyan 桌面应用（关联下游）

[Yuyan](https://github.com/iamyancong/yuyan) 是**同一维护者（@iamyancong）开发的关联下游应用**，为开源、MIT 许可的跨平台（Tauri + Vue 3）运维及部署桌面端。**它不是独立第三方采用案例**，不作为企业客户或外部用户规模的证据。

根据公开仓库默认分支 `feat/github-actions-build` 的 `package.json`（采集 2026-12-14）：

```json
"@yss-ui/components": "^1.13.1",
"@yss-ui/hooks": "^1.2.1",
"@yss-ui/utils": "^1.0.6"
```

真实使用方式（同一分支的公开代码）：

- `vite.config.ts` 按依赖来源拆分构建产物，`@yss-ui/components` 归入 `vendor-yss-ui` chunk；
- 提供 `yss-components-isolation` 插件，用虚拟模块 `virtual:yss-heavy-components` 按需加载 `YMonaco` / `YMonacoDiff`，并剥离未使用的 Monaco 全局样式副作用；
- `src/` 下 470+ 个 `.vue` / `.ts` 文件构成实际业务页面，组件从 `@yss-ui/components` 根入口导入。

> 注意：`main` 分支存在另一份历史产品 `yuyan-vpn`（依赖 `@ycwang-dev/*`），与上述 YSS UI 集成无关；本页只描述默认分支的公开代码，不把两者混为一谈。

## 7. 社区案例征集

如果你在真实项目中使用了 YSS UI，欢迎**自愿**通过 [GitHub Issues](https://github.com/iamyancong/yss-ui/issues) 或 [Discussions（若维护者开启）](https://github.com/iamyancong/yss-ui/discussions) 提交使用经验，建议在标题加 `[Showcase]` 并包含：

- 使用的包名与版本、Vue / Vite 版本；
- 使用场景与遇到的问题（可公开的部分）；
- 是否使用了 MCP / Skills / 官方 Vite 插件，以及接入方式；
- 可公开的最小复现或截图。

请**不要**提交未获授权的企业名称、客户信息、内部项目截图、内网地址、账号或令牌；维护者会按 [CODE_OF_CONDUCT.md](https://github.com/iamyancong/yss-ui/blob/main/CODE_OF_CONDUCT.md) 与 [SECURITY.md](https://github.com/iamyancong/yss-ui/blob/main/SECURITY.md) 处理敏感内容。GitHub Discussions 是否开启由维护者决定，本页不代为修改仓库设置。
