# 可复现 AI Prompt

把下面整段作为一次会话的首条指令发给已接入 `yss-ui` MCP 的 Agent（Codex CLI / IDE 扩展，或任何支持 MCP 的宿主）。所有工具名与参数均按 `packages/mcp/lib/tools.js` 的 `TOOL_DEFINITIONS` 核实，可直接复现。

```text
你在 examples/codex-quickstart 这个 Vue 3 + TypeScript 工程里工作。先阅读 AGENTS.md，
然后严格按以下顺序执行，并把每一步的工具调用结果作为下一步的依据，不要凭记忆写组件配置。

1. 读取业务需求：实现一个「订单列表」页，包含 YTable 数据列表、关键字过滤、本地分页，
   以及新增 / 编辑 / 查看三种场景共用的抽屉表单（YFormily），数据来自本地 Mock，
   不调用任何远程 API。

2. 调用 yss-ui MCP 工具 get_codegen_rules({})，读取业务代码生成硬规则。

3. 调用 get_consumption_contract({"componentsVersion": "1.13.0"})，
   核对单包安装、根入口导入、样式与官方 Vite 插件契约。

4. 调用 get_component_docs({"name": "YTable", "section": "api"}) 与
   get_component_docs({"name": "YFormily", "section": "api"})，读取真实 API 章节。

5. 调用 get_component_schema({"name": "YTable", "detail": "core"}) 与
   get_component_schema({"name": "YFormily", "detail": "core"})，确认 Props / Emits / Slots。

6. 调用 get_demo({"component": "YFormily", "demo": "formily/modes"}) 获取三态表单官方写法，
   调用 get_demo({"component": "YTable", "demo": "table/basic"}) 获取列表与操作列官方写法。
   （若不传 demo 参数可先列出全部可用 Demo。）

7. 依据以上结果生成 / 修正业务代码：src/App.vue、src/components/OrderDrawer.vue、
   src/types.ts、src/mock/orders.ts、vite.config.ts。遵守硬规则：
   标准列表使用 :data/:columns/:loading/pageable/v-model:pagination/@page-change，
   工具栏 :toolbar-config="{ custom: true }" 且主按钮放 #toolbar-right，
   actionConfig 只用 buttons（禁止 actions），抽屉 FormLayout -> FormGrid -> 字段，
   查看态不显示保存按钮，SFC 顺序与 scoped style 固定，id/金额按字符串透传。

8. 执行类型检查：npm run typecheck。

9. 执行构建与测试：npm run build 与 npm test，报告真实结果，不要编造成功记录。
```

## 工作流与工具参数对照表

| 步骤 | 工具 | 参数 |
| --- | --- | --- |
| 2 | `get_codegen_rules` | `{}` |
| 3 | `get_consumption_contract` | `{"componentsVersion": "1.13.0"}` |
| 4 | `get_component_docs` | `{"name": "YTable", "section": "api"}`、`{"name": "YFormily", "section": "api"}` |
| 5 | `get_component_schema` | `{"name": "YTable", "detail": "core"}`、`{"name": "YFormily", "detail": "core"}` |
| 6 | `get_demo` | `{"component": "YFormily", "demo": "formily/modes"}`、`{"component": "YTable", "demo": "table/basic"}` |

补充工具：`search_docs({"query": "编辑表单回显", "limit": 5})`、`list_skills({})`、`get_skill({"name": "page-form-module"})`、`get_test_coverage({})`。

> 当前环境未安装 Codex CLI，也未登录 Codex 会话，**因此上述 Prompt 未在 Codex 中端到端执行**。已验证的是 MCP 工具链真实调用结果与示例工程本地构建/测试结果，见 [RESULTS.md](RESULTS.md)。
