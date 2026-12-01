---
name: yss-ripple-checker
description: 在后端 openapi 契约变更、接口字段改名、状态枚举调整或多语言字典增删后，通过内置确定性脚本执行全仓涟漪影响面分析，定位受影响的表格列、Formily 字段、测试用例与简繁英三语词条缺口；初次接入接口请用 api-integration，编写多语言规范请用 i18n-locale-management。
toc: content
---

# YSS 契约变更与三语词条涟漪影响面核查

> 在后端 openapi 契约变更、接口字段改名、状态枚举调整或多语言字典增删后，通过内置确定性脚本执行全仓涟漪影响面分析，定位受影响的表格列、Formily 字段、测试用例与简繁英三语词条缺口；初次接入接口请用 api-integration，编写多语言规范请用 i18n-locale-management。


## 触发条件

- 后端更新 `openapi.json`（删除字段、字段改名或变更字段类型）后，需要全仓排查前端哪些业务页面、表格列或表单字段会随之失配。
- 修改某个状态枚举、公共常量键名或导出符号后，需要一次性找出所有遗漏同步的业务代码、单测与配置文件。
- 增删页面文案或字典词条后，需要检测 `zh-CN` / `zh-TW` / `en-US` 多语言目录是否存在漏翻或孤儿键。

## 不适用场景

- 首次按 `openapi.json` 生成 Orval 接口并编写列表/表单调用逻辑：使用 `api-integration`。
- 设计全新的多语言目录结构或微前端 locale 通信方案：使用 `i18n-locale-management`。
- 审计单次 Git diff 是否混改需求或违反组件行数/色值规范：使用 `yss-scope-creep-detector`。

## 硬约束（禁止/必须）

- **必须先跑脚本建全仓索引**：修改关联文件前，必须先运行 `scripts/check-ripple.mjs` 输出完整的影响点列表（文件路径、行号与分类），禁止凭记忆手工“改两处就收工”。
- **按四类影响面逐一核对**：
  1. `columns_or_schema`（`constant.ts` 中的 `YTable` 列 `field`/`dataIndex`、`YFormily` Schema 键名）；
  2. `business_code`（`.vue` 模板绑定、Hooks 表单回填、计算属性与提交载荷）；
  3. `i18n`（简繁英三语 JSON 词条镜像键）；
  4. `test`（单元测试夹具与断言快照）。
- **大数类型变动专项告警**：若 OpenAPI 对比发现某字段从 `string` 变为 `integer`/`number` 或反向变更，必须重点核查是否涉及雪花 ID / 金额精度防御。
- **禁止静默忽略三语缺口**：`totalMissingI18n > 0` 时，必须补齐全部语种对应键或明确说明回退策略。

## 标准代码骨架

运行本地确定性涟漪扫描脚本：

```bash
# 1. 追踪单个或多个改名字段的全仓引用
node .agents/skills/yss-ripple-checker/scripts/check-ripple.mjs --cwd . --symbol customerNo,auditStatus --json

# 2. 对比新旧 OpenAPI 契约，自动提取破坏性字段并反查前端全仓引用
node .agents/skills/yss-ripple-checker/scripts/check-ripple.mjs \
  --cwd ./src \
  --openapi-old ./openapi.prev.json \
  --openapi-new ./openapi.json \
  --json

# 3. 核查多语言目录简繁英三语镜像缺口
node .agents/skills/yss-ripple-checker/scripts/check-ripple.mjs --i18n-dir ./src/locales --json
```

输出影响面清单后的标准整改闭环：

```markdown
1. 先汇总 `openApiChanges` 中被删除/改类型的字段清单；
2. 按 `columns_or_schema` -> `business_code` -> `i18n` -> `test` 顺序逐文件更新；
3. 改完后重跑 `check-ripple.mjs` 确认旧字段残留为 0、三语缺口为 0；
4. 运行项目 `pnpm type-check` 复核无类型失配。
```

## 交付检查清单

- [ ] 已执行 `scripts/check-ripple.mjs` 列出全部受影响的列配置、表单字段、业务代码与测试。
- [ ] 已核查并处理 OpenAPI 删除字段与类型变更（含大数精度评估）。
- [ ] 多语言三语镜像缺口已清零（`totalMissingI18n === 0`）。
- [ ] 整改完成后已重跑脚本与 `pnpm type-check` 确认无遗漏引用。

## 失败兜底策略

- 本地未同步技能脚本时，提示先执行 `npx -y @yss-ui/skills-cli sync`，禁止临时自写粗糙 grep 脚本替代。
- 若项目中多语言文件使用 `.ts` 而非 `.json`，先使用 `--symbol` 追踪新增文案键名，再结合 `i18n-locale-management` 核对三语文件结构。
