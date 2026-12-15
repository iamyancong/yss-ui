# AGENTS.md — Codex Quickstart 示例工程规则

本文件是 AI Agent（Codex CLI / IDE 扩展、Cursor、Claude Code 等）在本示例工程内工作时的项目级规则。

## 工程事实

- Vue 3 + TypeScript + Vite 6，pnpm / npm 均可安装；包管理不使用任何私有 registry。
- 组件库固定 `@yss-ui/components@1.13.0`，与 `@yss-ui/mcp@0.16.2` 内置索引的 `componentsVersion: 1.13.0` 一致。
- 官方 Vite 插件：`import { yssUi } from '@yss-ui/components/vite'`；不要导入 `@yss-ui/components/style.css`，不要全局 `app.use(YSSUI)`。
- 数据全部来自 `src/mock/orders.ts`，不调用任何远程 API。

## 硬规则

1. **先查 MCP 再写代码**：写任何 YSS UI 组件配置前，先通过 `yss-ui` MCP 调用 `get_codegen_rules`、`get_consumption_contract`、`get_component_docs`、`get_component_schema`、`get_demo`。禁止凭记忆猜 Props / 事件 / 插槽 / 导出名。
2. **MCP 不可用时**：阅读本仓库 `docs/guide/mcp.md` 与 `packages/skills/rules/`，仍不得虚构 API。
3. 标准列表必须包含 `:data`、`:columns`、`:loading`、`pageable`、`v-model:pagination`、`@page-change`；工具栏使用 `:toolbar-config="{ custom: true }"`，主按钮放 `#toolbar-right`。
4. `actionConfig` 使用 `buttons`，禁止不存在的 `actions`；禁止 `request`、`search-params` Props。
5. 抽屉表单使用 `YFormily` 的 `mode`（0 新增 / 1 编辑 / 2 查看），遵循 `FormLayout(labelWidth 140, labelAlign right) -> FormGrid(maxColumns 2, minColumns 1, minWidth 320) -> 字段`；查看态不显示保存按钮。
6. SFC 顺序固定为 `<script setup lang="ts">` → `<template>` → `<style scoped lang="less">`；禁止在业务代码中 `import './style.less'`。
7. 禁止硬编码品牌色与 hover/active/selected/focus 色阶；接口或 Mock 的 number 字段（id / 金额）按字符串透传，禁止 `Number()` / `parseInt` / `+x`。
8. 生成代码后必须执行 `npm run typecheck` 与 `npm run build`，并执行 `npm test`。

## 建议工作流

见 [PROMPT.md](PROMPT.md)：读取需求 → `get_codegen_rules` → `get_consumption_contract` → `get_component_docs` → `get_component_schema` → `get_demo` → 生成代码 → 类型检查 → 构建与测试。

> 本规则不声称能够彻底消除模型幻觉；正确性依赖 Agent 真正调用工具以及工程自身的类型检查与测试。
