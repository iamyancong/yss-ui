---
name: yss-dependency-doctor
description: 对前端或移动端微应用的 package.json 执行静态依赖体检与升级风险预演，通过内置确定性脚本排查跨端误引 PC 依赖、直引 Formily UI 包、未锁版本通配符、重复依赖声明与旧插件冲突，并结合 MCP 消费契约给出升级清单；初始化新工程请用 create-yss-app。
toc: content
---

# YSS 微应用依赖体检与升级预演医生

> 对前端或移动端微应用的 package.json 执行静态依赖体检与升级风险预演，通过内置确定性脚本排查跨端误引 PC 依赖、直引 Formily UI 包、未锁版本通配符、重复依赖声明与旧插件冲突，并结合 MCP 消费契约给出升级清单；初始化新工程请用 create-yss-app。


## 触发条件

- 准备升级 `@yss-ui/components`、`@yss-ui/hooks`、`@yss-ui/utils`、`@yss-ui/theme` 或 Vite / Vue 相关依赖前，需要评估破坏性变更与升级检查项。
- 接手存量微应用或排查构建/样式隔离/移动端打包异常时，需要对 `package.json` 做全面依赖健康度诊断。
- 需要核查移动端项目是否误引 PC 端包、业务项目是否误装 `@formily/antdv` 或存在 `*`/`latest` 浮动版本。

## 不适用场景

- 从零初始化全新 YSS 微前端工程骨架：使用 `create-yss-app`（离线用 `yss-create-microapp`）。
- 查询单个组件 Props、Events 或官方文档示例：使用 `component-selection-imports` 或 `@yss-ui/mcp`。
- 检查单次 Git diff 的代码范围蔓延与组件行数超标：使用 `yss-scope-creep-detector`。

## 硬约束（禁止/必须）

- **纯静态只读体检**：内置脚本仅读取 `package.json`，严禁触碰 `.npmrc`、读取私服鉴权 Token 或在未经确认时执行 `pnpm up` / 改写锁文件。
- **必须联动 MCP 核对消费契约**：凡体检报告中检出 `@yss-ui/components`，必须调用 `@yss-ui/mcp` 的 `get_consumption_contract({ componentsVersion })` 核对当前版本与目标版本的子路径、peerDependencies 及 `@yss-ui/components/vite` 插件边界；未知版本严禁凭记忆推断新能力。
- **阻断级依赖违规必须标红**：
  - 移动端微应用（含 `vant` / `@yss-ui/mobile-formily` / `@capacitor/core`）严禁引入 `@yss-ui/components`、`ant-design-vue`、`vxe-table`；
  - 业务微应用严禁直接依赖 `@formily/antdv` / `@formily/antd*`；
  - 严禁在生产项目中使用 `latest`、`*`、`next` 等不可复现浮动版本。
- **冲突插件零并存**：若启用 `@yss-ui/components/vite` 官方样式隔离插件，必须排查并移除旧版样式前缀/隔离插件。

## 标准代码骨架

运行本地确定性依赖体检脚本：

```bash
# 1. 自动识别项目形态（PC / Mobile）并输出 JSON 诊断报告
node .agents/skills/yss-dependency-doctor/scripts/diagnose-deps.mjs --pkg ./package.json --json

# 2. 强制按移动端规则体检
node .agents/skills/yss-dependency-doctor/scripts/diagnose-deps.mjs --pkg ./package.json --mode mobile --json
```

标准升级预演报告输出格式：

```markdown
### 依赖体检与升级预演报告
- **项目形态**：PC 微应用 / 移动端微应用（结论：`HEALTHY` / `WARNINGS` / `ACTION_REQUIRED`）
- **阻断项（Error）**：跨端误引 / 直引 Formily UI / 未锁版本清单
- **告警项（Warn）**：重复依赖 / 旧样式隔离插件冲突
- **@yss-ui 升级核验**：已结合 `get_consumption_contract` 核对目标版本 exports、peerDependencies 与验证命令
- **升级后必跑验证**：`pnpm type-check` → `pnpm lint:check` → `pnpm build`
```

## 交付检查清单

- [ ] 已运行 `scripts/diagnose-deps.mjs` 输出完整分级体检清单。
- [ ] 已对 `@yss-ui/components` 目标版本调用 `get_consumption_contract` 核对真实契约。
- [ ] 已明确指出重型按需依赖（Monaco / ECharts / Univer）的首屏分包核验点。
- [ ] 未在用户确认前擅自升级依赖或改动锁文件。

## 失败兜底策略

- 本地找不到 `scripts/diagnose-deps.mjs` 时，提示先运行 `npx -y @yss-ui/skills-cli sync` 安装技能，禁止编造替代脚本。
- 若 `@yss-ui/mcp` 当前不可用或目标版本超出本地索引范围，明确告知用户并要求核对目标包 `node_modules/@yss-ui/components/package.json` 的真实 `exports` 字段。
