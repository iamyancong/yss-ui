---
title: OpenAI Codex 集成指南
description: Codex CLI / IDE 扩展 / ChatGPT 桌面端接入 YSS UI MCP、Skills 与 AGENTS.md 的专项指南
toc: content
---

# OpenAI Codex 集成指南

本页只写 **Codex 专属** 的接入内容。MCP 工具清单、Skills 同步机制与常规安装命令分别维护在 [MCP Server 查询](/guide/mcp) 与 [Skills 技能同步](/guide/ai-skills)，本页不重复维护，只做引用与 Codex 侧补充。

> 官方依据：[OpenAI Developers — Model Context Protocol](https://developers.openai.com/codex/mcp/)、[Config Basics](https://developers.openai.com/codex/config-basic/)（2026-12-14 核对）。英文 README 的 [OpenAI Codex Integration](../../README.en.md#9-openai-codex-integration) 章节提供面向国际开发者的摘要。

## 1. 适用范围：CLI、IDE 扩展与桌面端

按 OpenAI 官方文档，支持 MCP 并**共享同一份 `config.toml` 配置**的本地 Codex 客户端包括：

| 客户端 | 是否支持 MCP | 配置来源 | 说明 |
| --- | --- | --- | --- |
| Codex CLI | ✅ STDIO / Streamable HTTP | `~/.codex/config.toml`（可加项目级 `.codex/config.toml`） | 提供 `codex mcp add` / `codex mcp list` 命令 |
| Codex IDE 扩展 | ✅ | 同上 | 可从扩展右上角的齿轮 → **Codex Settings → Open config.toml** 打开配置 |
| ChatGPT 桌面端 | ✅ STDIO / Streamable HTTP | 同上 | 桌面端 UI 中填写 name、选择 STDIO、填写 command 与 args |

- ChatGPT **Web** 端通过 plugins 使用远程 MCP 工具，不走本地 `config.toml`；本页的 stdio 配置不适用。
- Codex Cloud / 远程执行环境中本地 stdio 进程未必可用，需单独确认连通性；本页面向本地开发机。
- 官方明确：配置文件位置默认是 `~/.codex/config.toml`，也可以用 `.codex/config.toml` 把 MCP server 限定到项目作用域，但**项目级 `.codex/` 层只在项目被标记为 trusted 时加载**。若项目未受信任，Codex 会跳过项目级 config、hooks 与 rules，用户级与系统级配置仍生效。
- 配置优先级（官方 Config Basics）：项目级 `.codex/config.toml`（从项目根到当前目录，最近者胜，仅 trusted）→ `--profile` 指定的 profile 文件 → 用户级 `~/.codex/config.toml` → 云托管默认值 → 系统级 `/etc/codex/config.toml`（Unix）。

> ⚠️ **不要把 `mcpServers` JSON 写成 Codex 的原生配置格式。** 那是 Cursor、Claude Code、Trae、Kiro 等 IDE 的格式。Codex 使用 TOML 的 `[mcp_servers.<server-name>]` 表；`@yss-ui/mcp install` 的 `codex` 目标会自动写入 TOML，其他目标才写 JSON。

## 2. 一键安装 MCP Server

```bash
npx -y @yss-ui/mcp install codex
```

核实过的安装器行为（对应 `packages/mcp/lib/install.js` 的 `codex` 目标）：

- 写入位置固定为 `~/.codex/config.toml`（用户级），`scoped: false`，因此 `--global` 对它无影响；
- 写入区块为 `[mcp_servers.yss-ui]`，`command = "npx"`，`args = ["-y", "@yss-ui/mcp"]`；
- 只替换 `yss-ui` 表内的键值行，保留文件中其他 server、注释与空行；重复执行显示「已存在（跳过）」；
- 交互式安装 `npx -y @yss-ui/mcp install` 时可在 12 个目标里勾选 Codex（编号见交互输出）。

等价的官方 CLI 写法与验证命令：

```bash
codex mcp add yss-ui -- npx -y @yss-ui/mcp
codex mcp list
```

`codex mcp list` 是官方提供的「查看已配置 servers」命令；在 Codex 会话内输入 `/mcp` 可查看已连接 server 与工具清单。

### Codex 专属 TOML 配置

```toml
# ~/.codex/config.toml（用户级，始终生效）
[mcp_servers.yss-ui]
command = "npx"
args = ["-y", "@yss-ui/mcp"]
```

项目级写法（**仅 trusted projects 生效**）：

```toml
# <project>/.codex/config.toml
[mcp_servers.yss-ui]
command = "npx"
args = ["-y", "@yss-ui/mcp"]
```

在 ChatGPT 桌面端的 MCP 配置界面中选择 **STDIO**、名称填 `yss-ui`、command 填 `npx`、args 填 `-y @yss-ui/mcp`，效果与上面的 TOML 一致。

### 安装器「不破坏已有配置」的验证

在临时 HOME 下用包含其他 server、注释与 `[features]` 表的 `config.toml` 实测 `npx -y @yss-ui/mcp install codex`：

- 修复前的实际结果：安装器把 `[mcp_servers.yss-ui]` 与下一个表之间的空行与用户注释一并删除，且对已正确的配置仍报告「已写入」（非幂等）——这是真实的**用户配置内容丢失**缺陷，证据为 `packages/mcp/lib/install.node.test.js` 新增的回归用例。
- 修复后的实际结果：仅 `yss-ui` 的 `args` 行发生变化，其他 server、`# IMPORTANT: ...` 注释、空行与 `[features]` 全部保留；第二次执行输出「已存在（跳过）」且文件内容不变。
- 修复范围最小：只调整 `writeCodexToml` 的区块边界处理（`[ \t]*$` 避免 `\s*` 跨行吞换行；保留最后一条键值行之后的注释与空行），并让写入失败时的手工兜底片段按 TOML / JSON 格式区分。回归测试已纳入 `pnpm test:mcp`。

## 3. Skills 安装与同步

MCP 负责只读查询，Skills 负责把开发规范与脚本装进项目；两者数据同源但需要分别安装（原因与协同约束见 [MCP Server 查询](/guide/mcp)）：

```bash
npx -y @yss-ui/skills-cli sync
```

核实过的行为（对应 `packages/skills-cli/bin/yss-skills.js` 的 `sync` 子命令）：

- 主目录 `.agents/skills/`（Codex / Agent Skills 标准目录），并按 Skill 粒度为 `.cursor/skills`、`.claude/skills`、`.trae/skills`、`.agent/skills` 创建软链（Windows 降级拷贝）；
- 更新 `.cursorrules` 的 `YSS AI SKILLS` 区块与 `.agents/rules/yss-ai-skills.md`；项目 `AGENTS.md` 已含 `<!-- YSS-UI:START -->` 标记块时跳过，避免重复加载；
- 自动维护 `.gitignore` / `.prettierignore` 标记块，不会删除第三方 Skills；
- 常用选项：`--force`、`--all`、`--local`、`--global`、`--global-only`、`--no-links`。

带本地执行脚本的 Skill（如 `yss-create-microapp`）必须先同步到本地；MCP 的 `get_skill` 会给出前置安装提示，**禁止自行编写替代脚本**。

## 4. AGENTS.md 规则集成

Codex 会读取项目根目录的 `AGENTS.md`。本仓库的规则由 `packages/skills/rules/` 单一事实源生成，`AGENTS.md` 末尾的 `<!-- YSS-UI:START --> … <!-- YSS-UI:END -->` 是**自动生成区块，禁止手改**；`pnpm check:ai-rules` / `pnpm validate:skills` 会校验源文件与生成物一致。

在业务项目里建议同时使用三层：

1. `AGENTS.md`：项目级规则（可在块外追加「生成 YSS UI 代码前必须先查 MCP」）；
2. `.agents/rules/yss-ai-skills.md` 与 `.agents/skills/`：任务→Skill 路由与规范正文；
3. MCP `get_codegen_rules`：完整硬规则的动态查询通道。

最小强制规则示例：

```
生成 YSS UI 组件代码前，必须先通过 yss-ui MCP 的 get_component_docs /
get_component_schema 查询真实 API，禁止凭记忆编写配置项。
```

## 5. MCP 工具连接验证

按可信度从高到低三层（工具清单与参数见 [MCP Server 查询](/guide/mcp) 与 [packages/mcp/README.md](https://github.com/iamyancong/yss-ui/blob/main/packages/mcp/README.md)）：

1. **配置层**：`codex mcp list` 列出 `yss-ui`；或会话内 `/mcp` 出现 `yss-ui` 与 11 个工具。
2. **进程层**（不依赖任何 AI 工具）：终端执行 `npx -y @yss-ui/mcp`，stderr 出现 `yss-mcp v<已安装版本> 已启动…` 即 server 正常（Ctrl+C 退出）。
3. **调用层**：对 Codex 说「用 yss-ui MCP 的 `list_components` 列出全部组件」。判定标准：出现**工具调用记录**（Codex 显示 tool call），且返回首行含真实索引版本与生成时间；仅有自然语言列表 = 未调用工具，是模型凭记忆作答。

## 6. 实际组件生成工作流

以下是可复现的 Agent 工作流，工具参数全部按当前 MCP 实现（`packages/mcp/lib/tools.js` 的 `TOOL_DEFINITIONS`）核实。可直接复制到 [examples/codex-quickstart/PROMPT.md](https://github.com/iamyancong/yss-ui/blob/main/examples/codex-quickstart/PROMPT.md)。

| 步骤 | 动作 | 工具 / 参数 |
| --- | --- | --- |
| 1 | 读取业务需求 | 阅读需求与项目 `AGENTS.md` |
| 2 | 查询生成硬规则 | `get_codegen_rules({})` |
| 3 | 查询目标版本消费契约 | `get_consumption_contract({ "componentsVersion": "1.13.1" })` |
| 4 | 查询组件文档 | `get_component_docs({ "name": "YTable", "section": "api" })`、`get_component_docs({ "name": "YFormily", "section": "api" })` |
| 5 | 查询结构化 Schema | `get_component_schema({ "name": "YTable", "detail": "core" })`、`get_component_schema({ "name": "YFormily" })` |
| 6 | 获取官方 Demo | `get_demo({ "component": "YFormily", "demo": "formily/modes" })`（不传 `demo` 先列清单）、`get_demo({ "component": "YTable" })` |
| 7 | 生成业务代码 | 按 Demo 与硬规则写 Vue 3 + TS 代码 |
| 8 | 类型检查 | `vue-tsc --noEmit` / `pnpm typecheck` |
| 9 | 构建与测试 | `vite build` 及项目测试命令 |

补充工具：`search_docs({ "query": "编辑表单回显", "limit": 5 })` 用于定位归属不确定的规范；`list_skills({})` / `get_skill({ "name": "page-form-module" })` 用于读取规范正文；`get_test_coverage({})` 查看覆盖率大盘；`preview_yss_schema({ "type": "formily" })` 在支持 MCP Apps 的宿主内打开交互预览卡（**Codex 官方 MCP 文档未声明 `ui://` MCP Apps 支持，因此该工具在 Codex 侧的渲染能力未经验证**）。

> 上述工作流描述的是「应当发生的工具调用序列」，不是 Codex 已执行的日志。当前环境未安装 Codex CLI，也未登录 Codex 会话，因此**未做 Codex 端到端验证**；可验证部分为 MCP 工具本身的真实调用结果与示例工程的本地构建结果，详见 [examples/codex-quickstart/RESULTS.md](https://github.com/iamyancong/yss-ui/tree/main/examples/codex-quickstart/RESULTS.md)。本项目不声称能够彻底消除模型幻觉。

## 7. 常见故障排查

| 现象 | 原因与处理 |
| --- | --- |
| `codex mcp list` 没有 `yss-ui` | 配置写到了项目级 `.codex/config.toml` 但项目未 trusted；改用用户级 `~/.codex/config.toml`，或先把项目标记为 trusted |
| `/mcp` 显示连接失败 | `npx -y @yss-ui/mcp` 首次需从 npm registry 下载；确认网络 / `.npmrc` 有效，或全局安装后把 command 改为 `yss-mcp` |
| 配置写成了 `{"mcpServers": ...}` | 这是其他 IDE 的格式；Codex 需要 `[mcp_servers.yss-ui]` TOML 表，重新执行 `npx -y @yss-ui/mcp install codex` |
| 安装后其他 MCP 配置或注释消失 | 升级到包含 `writeCodexToml` 修复的 `@yss-ui/mcp`；修复后安装器只改 `yss-ui` 键值行 |
| 探针问题只得到自然语言回答 | 智能体未真正调用工具；在 `AGENTS.md` 中加「生成 YSS UI 代码前必须先查 MCP」并开新会话 |
| 查询结果版本与项目组件库版本不一致 | 索引随 `@yss-ui/mcp` 发布，与组件库是**发布批次对应**关系，不保证逐位相同；用 `get_consumption_contract({ componentsVersion })` 核对目标版本，未验证版本不推断新能力 |
| Skills 规范未生效 | 执行 `npx -y @yss-ui/skills-cli sync`；确认 `.agents/skills/` 与 `AGENTS.md` 规则被当前会话读取；必要时显式点名 Skill |

## 8. MCP 版本与组件库版本兼容性

- 索引由 `pnpm mcp:index` 从文档站同源数据生成，随 `@yss-ui/mcp` 发布；发版流水线在发布 `@yss-ui/components` 时强制跟发 `@yss-ui/mcp`，并从 registry tarball 复核 `componentsVersion` 与当批组件目标版本一致。
- 当前发布批次：`@yss-ui/mcp@0.16.2`（索引 `componentsVersion: 1.13.0`，生成于 2026-12-08），`@yss-ui/components@1.13.1`。补丁版本差异不代表索引缺失，但**不能用索引版本推断未验证版本的插件能力**。
- 业务项目锁定旧版组件库时，可安装对应时期的 MCP：`npx -y @yss-ui/mcp@<version>`，并先调用 `get_consumption_contract({ componentsVersion })`；返回「版本未经当前索引验证」时应读取目标 `package.json` 的 `exports` 与 `consumption.json`，不要自动迁移或推荐官方 Vite 插件。
- 官方 Vite 插件自 `@yss-ui/components@1.7.0` 起提供，**完整验收范围为 Vite 6**；`plugin.vitePeer`（`^5.4.10 || ^6.0.0`）只是安装兼容范围，不等于完成浏览器验收，两者不要混用。
