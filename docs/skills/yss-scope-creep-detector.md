---
name: yss-scope-creep-detector
description: 检查前端业务仓库在提交前或 PR 审查中是否存在范围漂移、越界改动与混改多个需求，并通过内置确定性脚本自动核查主组件超 150 行、误改 mutator 或构建配置、硬编码色值及大数强转等架构红线；仅生成提交信息请用 frontend-commit，常规页面开发不触发本技能。
toc: content
---

# YSS 变更范围漂移与架构红线审查

> 检查前端业务仓库在提交前或 PR 审查中是否存在范围漂移、越界改动与混改多个需求，并通过内置确定性脚本自动核查主组件超 150 行、误改 mutator 或构建配置、硬编码色值及大数强转等架构红线；仅生成提交信息请用 frontend-commit，常规页面开发不触发本技能。


## 触发条件

- 准备提交代码、发起 PR / Merge Request 前，需要审计当前 Git diff 是否超出本次需求意图（范围蔓延、混改多 Issue、夹带无关重构）。
- 需要批量核查本次改动的 `.vue` / `.ts` / `.less` 是否违反 YSS 业务工程红线（`index.vue > 150` 行、直引 `.less`、虚构 `YModal`/`YInput`、误改 `mutator.ts`、大数强转或硬编码色值）。
- 多轮 AI 协助迭代后，需要给出“保留 / 拆分独立提交 / 回退越界改动”的客观决策建议。

## 不适用场景

- 仅需生成 Conventional Commits 提交信息或修复 commitlint 拦截：使用 `frontend-commit`（组件库自身用 `commit-linting`）。
- 需要新建页面、拆分组件或编写业务逻辑：使用 `yss-ui-business-page-generation` 或 `page-skeleton`。
- 需要核查 OpenAPI 字段改名或三语词条联动影响：使用 `yss-ripple-checker`。

## 硬约束（禁止/必须）

- **必须先跑确定性脚本取证**：严禁凭肉眼浏览 diff 拍脑袋下结论，必须优先执行本技能内置脚本 `scripts/detect-scope-creep.mjs` 获取文件扩散评分与结构化违规清单。
- **脚本零副作用**：内置脚本为纯本地只读检查，不得修改工作区文件、不得访问凭据或网络。
- **分级处置原则**：
  - `error` 级红线（`INDEX_VUE_OVER_150_LINES`、`DIRECT_STYLE_IMPORT`、`HALLUCINATED_Y_COMPONENT`）必须阻塞合并并先修复；
  - 触碰 `mutator` 或 `vite.config` 等敏感文件必须在审查报告顶部显式标红并确认是否有明确授权；
  - `spreadScore >= 55` 或跨越 3 个以上业务模块时，必须给出按功能边界拆分原子提交的具体方案。
- **禁止静默回滚他人改动**：发现无关改动时先列清单征得用户确认，不得擅自执行 `git checkout --` 或 `git reset`。

## 标准代码骨架

使用本地已同步的确定性脚本采集工作区或暂存区范围报告：

```bash
# 1. 扫描当前工作区未提交改动（含未跟踪新文件），输出 JSON 报告
node .agents/skills/yss-scope-creep-detector/scripts/detect-scope-creep.mjs --json

# 2. 仅扫描已暂存（git add）改动
node .agents/skills/yss-scope-creep-detector/scripts/detect-scope-creep.mjs --staged --json

# 3. 对比基线分支（如 PR 审查对比 main）
node .agents/skills/yss-scope-creep-detector/scripts/detect-scope-creep.mjs --base origin/main --json
```

向用户输出审查结论的标准结构：

```markdown
### 变更范围与红线体检结论
- **判定结论**：`CLEAN` / `REVIEW_NEEDED` / `SPLIT_OR_FIX_REQUIRED`（扩散评分 `X/100`）
- **改动统计**：共 X 个文件，跨 Y 个模块，+A / -D 行
- **必须修复（Error）**：逐条列出文件、违规码与修复方式
- **越界/拆分建议**：明确标注哪些文件属于本次需求（Keep）、哪些应拆成独立提交（Split）、哪些建议回退（Revert）
```

## 交付检查清单

- [ ] 已运行 `scripts/detect-scope-creep.mjs` 获取客观扩散评分与违规清单。
- [ ] 已逐项核验 `error` 级红线与高危文件（`mutator` / `vite.config` / `package.json`）。
- [ ] 已对照用户原始需求意图，将每个改动模块归类为「保留 / 拆分 / 需确认」。
- [ ] 未在未授权情况下擅自丢弃或覆盖工作区代码。

## 失败兜底策略

- 本地未安装技能目录（找不到 `.agents/skills/yss-scope-creep-detector/scripts/detect-scope-creep.mjs`）时，先提示用户运行 `npx -y @yss-ui/skills-cli sync` 安装，严禁自行编造替代脚本。
- 若目标目录不是 Git 仓库或指定 `--base` 分支不存在，先用只读 `git status` / `git branch -a` 确认正确基线后再重跑脚本。
