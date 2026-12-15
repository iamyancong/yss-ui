# YSS UI × Codex Quickstart

一个**不依赖企业内部 GitLab、私有 npm 仓库或内部 API** 的最小 Vue 3 示例，用于演示 AI Agent 通过 MCP 查询真实组件契约后生成业务代码的工作流。

包含：YTable 数据列表（关键字过滤 + 本地分页 + 操作列）、YFormily 新增 / 编辑 / 查看三态抽屉表单、本地 Mock 数据、TypeScript 类型定义、官方 Vite 插件与样式加载规则、`AGENTS.md`、MCP 接入说明、可复现 Prompt、构建与测试命令。

## 环境

- Node.js `>= 22.10.0`（仓库要求一致）
- npm 或 pnpm（示例本身不限定包管理器，不依赖 workspace）

## 安装与运行

```bash
cd examples/codex-quickstart
npm install
npm run dev        # Vite 开发服务器
npm run typecheck  # vue-tsc --noEmit
npm run build      # vue-tsc --noEmit && vite build
npm test           # node --experimental-strip-types --test tests/*.node.test.mjs
```

> `npm install` 只访问公开 npm registry。首次安装需下载依赖，之后走本地缓存。请勿使用 `npm install --omit=optional`：Rollup 的平台原生包（如 `@rollup/rollup-darwin-arm64`）属于 optionalDependencies，跳过会导致 `vite build` 失败。

## MCP 接入（Codex CLI / IDE 扩展 / ChatGPT 桌面端）

```bash
# 1. 注册 MCP Server（写入 ~/.codex/config.toml）
npx -y @yss-ui/mcp install codex
codex mcp list

# 2. 同步官方 Skills 与规则（可选，规范与脚手架脚本）
npx -y @yss-ui/skills-cli sync
```

Codex 使用 TOML 而非 `mcpServers` JSON：

```toml
# ~/.codex/config.toml
[mcp_servers.yss-ui]
command = "npx"
args = ["-y", "@yss-ui/mcp"]
```

项目级 `.codex/config.toml` 只在项目被标记为 trusted 时加载；在会话中输入 `/mcp` 可查看已连接的 server 与 11 个工具。完整说明见 [Codex 集成指南](../../docs/guide/codex-integration.md) 与 [MCP Server 查询](../../docs/guide/mcp.md)。

## 版本与契约

| 项 | 值 | 原因 |
| --- | --- | --- |
| `@yss-ui/components` | `1.13.0` | 与 `@yss-ui/mcp@0.16.2` 内置索引 `componentsVersion: 1.13.0` 精确一致，`get_consumption_contract({"componentsVersion":"1.13.0"})` 返回完整验证契约 |
| `vite` | `^6.0.0` | 官方 `@yss-ui/components/vite` 插件完整验收范围为 Vite 6（Vite 5 仅完成包管理器解析验证） |
| `@vitejs/plugin-vue` | `^5.2.1` | 与 Vite 6 兼容 |

升级到 `@yss-ui/components@1.13.1` 或更高版本前，先用 `get_consumption_contract({"componentsVersion": "<目标版本>"})` 核对；索引未验证的版本不会返回插件契约，此时应读取目标 `package.json` 的 `exports` 与 `consumption.json`，不要自动迁移或推荐新插件。

## 组件消费方式要点

- 单包 + 根入口具名导入 + 页面局部注册；不 `app.use(YSSUI)`。
- `vite.config.ts` 使用 `vue()` 与 `yssUi()` 官方插件；**不**在业务代码导入 `style.css`，样式由插件按组件加载。
- YTable 标准列表：`:data`、`:columns`、`:loading`、`pageable`、`v-model:pagination`、`@page-change`；`:toolbar-config="{ custom: true }"`；`#toolbar-right` 放主按钮；`actionConfig` 只用 `buttons`。
- YFormily 三态：`mode` 0/1/2，`FormLayout(labelWidth 140, labelAlign right)` → `FormGrid(maxColumns 2, minColumns 1, minWidth 320)` → 字段；查看态不显示保存按钮。
- Mock 的 id / 金额按字符串透传，禁止数字转换。

## 文件清单

| 文件 | 作用 |
| --- | --- |
| `AGENTS.md` | Agent 项目级规则（先查 MCP、禁止猜 API、硬规则） |
| `PROMPT.md` | 可复现的 AI Prompt 与工具参数对照表 |
| `RESULTS.md` | 实际运行结果记录（含未验证项说明） |
| `src/App.vue` | YTable 列表 + 工具栏 + 抽屉编排 |
| `src/components/OrderDrawer.vue` | YFormily 三态表单抽屉 |
| `src/types.ts` | TypeScript 类型定义 |
| `src/mock/orders.ts` | 本地 Mock 数据与纯函数过滤 |
| `tests/orders.node.test.mjs` | 本地数据契约单元测试（`*.node.test.*` 命名遵循仓库测试运行器隔离约定，避免被组件库 Vitest 误扫） |
| `vite.config.ts` | 官方 Vite 插件接入 |
