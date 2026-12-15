# 实际运行结果记录

采集时间：2026-12-14（GMT+8）。以下为**真实执行**的命令与输出摘要，未包含任何伪造的工具调用日志、运行截图或成功记录。示例在临时目录 `/tmp/yss-quickstart-run`（从 `examples/codex-quickstart` 复制）中验证，避免在仓库内产生 `node_modules/` 与 `dist/`。

环境：macOS (darwin arm64)、Node.js v22.23.4、npm（随 Node 提供）、Vite 6.4.6。

## 1. MCP 工具链真实调用（非 Codex 会话）

在 yss-ui 仓库内用 `DocStore` + `handleToolCall`（`packages/mcp/lib/store.js`、`packages/mcp/lib/tools.js`，即 MCP Server 实际实现）按 PROMPT 顺序调用。索引为 `@yss-ui/mcp@0.16.2` 内置的 `data/index.json`：`componentsVersion = 1.13.0`，`generatedAt = 2026-12-08T06:33:10.079Z`，`TOOL_DEFINITIONS.length = 11`。

| 调用 | 结果 |
| --- | --- |
| `get_codegen_rules({})` | 5,730 字符，返回业务代码生成硬规则 |
| `get_consumption_contract({"componentsVersion":"1.13.0"})` | 3,754 字符完整契约，含 `./vite` 与 `plugin.vite = ^6.0.0` |
| `get_consumption_contract({"componentsVersion":"1.13.1"})` | 79 字符：`版本 1.13.1 未经当前索引验证；请读取目标 package.json 的 exports 与 consumption.json，不自动迁移或推荐新插件。` |
| `get_component_docs({"name":"YTable","section":"api"})` | 21,426 字符 |
| `get_component_docs({"name":"YFormily","section":"api"})` | 9,774 字符 |
| `get_component_schema({"name":"YTable","detail":"core"})` | 5,261 字符（总属性 56，展示 45 项核心属性） |
| `get_component_schema({"name":"YFormily","detail":"core"})` | 1,830 字符（总属性 26，展示 14 项核心属性） |
| `get_demo({"component":"YFormily","demo":"formily/modes"})` | 2,473 字符，三态表单官方写法 |
| `get_demo({"component":"YTable","demo":"table/basic"})` | 7,319 字符，列表与操作列官方写法（含 `actionConfig.buttons`） |
| `list_components({})` | 首行 `YSS UI v1.13.0（索引生成于 2026-12-08T06:33:10.079Z，在线文档：https://iamyancong.github.io/yss-ui/）` |

真实契约字段：`plugin = {"entry":"@yss-ui/components/vite","introducedIn":"1.7.0","vite":"^6.0.0","vitePeer":"^5.4.10 || ^6.0.0","viteValidation":"Vite 6 完整验收；Vite 5 仅验证包管理器解析，未完成浏览器验收。"}`。

结论：示例固定 `@yss-ui/components@1.13.0` 与 `vite ^6.0.0` 与索引/契约一致；对 `1.13.1` 工具明确拒绝推断新插件能力，示例 README 已注明升级路径。

## 2. 示例工程本地验证

```bash
cd /tmp/yss-quickstart-run
npm install                 # 公开 npm registry
npm test                    # node --experimental-strip-types --test tests/*.node.test.mjs
npm run typecheck           # vue-tsc --noEmit
npm run build               # vue-tsc --noEmit && vite build
```

| 命令 | 结果 |
| --- | --- |
| `npm install --omit=optional`（首次） | 119 packages，`npm warn ERESOLVE overriding peer dependency` |
| `npm install @rollup/rollup-darwin-arm64 --no-save` | 补装 Rollup 平台原生包 |
| `npm install`（补齐 `less` 后最终安装） | `added 19 packages, and changed 61 packages in 9s` |
| `npm test` | **4 tests / 4 pass / 0 fail**（Mock 数据结构、关键字过滤、传入数据源过滤、状态文案覆盖） |
| `npm run typecheck` | **通过**（exit 0，无输出错误） |
| `npm run build` | **通过**：`vite v6.4.6`，3969 modules transformed，`✓ built in 3.82s` |

> 2026-12-15 复验：为满足仓库 `check:test-runner-separation` 守卫，测试文件改名为 `tests/orders.node.test.mjs`（`npm test` 脚本同步更新）。同步到临时工程后重跑 `npm test`（4/4 通过）、`npm run typecheck`（通过）、`npm run build`（`✓ built in 4.05s`）均通过。

构建产物（真实输出）：

```
dist/yss-consumption-modules.json           0.25 kB
dist/index.html                             0.41 kB
dist/assets/index-CzCqhJga.css            561.35 kB │ gzip: 102.86 kB
dist/assets/index.esm-DBVnnmQo.js           6.21 kB │ gzip:   2.51 kB
dist/assets/zh-CN-Dx7i0Jub-C6K2zt9o.js     20.18 kB │ gzip:   7.64 kB
dist/assets/zh-TW-BZifcJX9-4Vhvjb9o.js     20.18 kB │ gzip:   7.80 kB
dist/assets/en-US-DXKsM3bJ-BkHcjYgA.js     21.58 kB │ gzip:   7.42 kB
dist/assets/index-HiyrV1oy.js           2,720.83 kB │ gzip: 815.47 kB
```

`dist/yss-consumption-modules.json` 是官方 `@yss-ui/components/vite` 插件生成的消费模块清单，证明插件与根入口具名导入链路真实生效。构建有 `chunks > 500 kB` 的常规提示（示例未做业务代码拆分），不影响成功状态。

### 过程中暴露并修复的真实问题

1. 首次用 `npm install --omit=optional` 时 `vite build` 失败：`Cannot find module @rollup/rollup-darwin-arm64`（Rollup 平台原生包是 optionalDependency）。补齐后通过，并在 README 中明确**不要**使用 `--omit=optional`。
2. 首次 `vite build` 失败：`Preprocessor dependency "less" not found`（示例使用 `<style scoped lang="less">`）。已在 `package.json` 的 devDependencies 补 `less ^4.4.1`，重新安装后构建通过。

以上两次失败与修复均如实记录，未隐藏。

## 3. Codex 端到端验证：**未验证**

- 当前环境 **未安装 Codex CLI**（`which codex` 返回 `codex not found`），也没有登录 Codex / ChatGPT 会话，因此 `PROMPT.md` 的 9 步工作流**未在 Codex 中实际执行**。
- `codex mcp add` / `codex mcp list` / `/mcp` 的正确性依据 OpenAI 官方文档核对（见 [Codex 集成指南](../../docs/guide/codex-integration.md)），而非本机执行结果。
- MCP 安装器行为在**真实安装器 + 临时 HOME** 下验证过（`npx -y @yss-ui/mcp install codex` 等价的 `node packages/mcp/bin/yss-mcp.js install codex`），并发现且修复了 Codex TOML 区块替换吞掉注释与空行的缺陷，回归测试纳入 `pnpm test:mcp`。
- 本项目不声称能够彻底消除模型幻觉；示例可通过类型检查、构建与测试验证生成代码的可编译性，但不能保证业务语义正确。

## 4. 可复现步骤

```bash
# 1) 复制示例到任意目录
cp -R examples/codex-quickstart /tmp/yss-quickstart-run && cd /tmp/yss-quickstart-run

# 2) 安装并验证
npm install
npm run typecheck
npm test
npm run build

# 3) 接入 MCP（需要本机安装 Codex CLI 或其他 MCP 宿主）
npx -y @yss-ui/mcp install codex
codex mcp list
```
