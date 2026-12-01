---
title: AI Skills 更新日志
nav:
  title: 更新日志
  path: /changelog/skills
toc: content
---

# AI Skills 更新日志

YSS AI Skills（`@yss-ui/skills`）的版本更新记录。

## v1.15.0

`2026-12-01`

### ✨ Features

- **Tier 2b 确定性脚本工程治理 Skills 三件套 (#92)**：新增 `yss-scope-creep-detector`（提交前与 PR 范围漂移及 YSS 红线脚本体检）、`yss-ripple-checker`（OpenAPI 契约变更、字段改名候选与简繁英三语词条缺口全仓涟漪分析）、`yss-dependency-doctor`（前端/移动端微应用 `package.json` 静态依赖体检与升级风险预演）。
- **Tier 2b 脚本回归门禁 (#92)**：新增 `scripts/skills/run-skill-script-tests.mjs` 与隔离夹具单测，接入 `pnpm validate:skills`。

---

## v1.14.3

`2026-11-30`

### 📝 Documentation

- **commit-linting**：同步 `.commitlintrc.js` 中的 scope 清单与目录映射表，补齐 `create`、`skills-cli` 与 `deps-dev`。

---

## v1.14.2

`2026-11-30`

### 🐛 Bug Fixes

- **yss-create-microapp**：同步 `@yss-ui/create` 核心模块与脚本输出，支持模板地址凭据打码、非交互 Git 拉取超时与禁止 GCM 弹窗、私有模板地址不再提示 GitHub (#52)。

### 📝 Documentation

- **create-yss-app**：更新 `references/troubleshooting.md` 模板拉取失败、私有仓库权限及超时排查说明 (#52)。

---

## v1.14.1

`2026-11-30`

### 🔧 Chore

- **npm 包元数据补齐**：`package.json` 补充 `license`、`homepage`、`repository`（含 `directory`）与 `bugs` 字段，便于在 npm 页面跳转源码与反馈问题；无运行时代码变更。

---

## v1.14.0

`2026-11-20`

### 🔧 Chore

- **导出与同步脚本路径优化**：对齐 scripts 模块化重构后的 skills 导出与测试脚本路径。

---

## v1.13.0

`2026-11-20`

### ✨ Features

- **component-selection-imports**：补充 YFilePreview 对 Office「加密文档」的说明：密码预览、`password` 直开、`rememberPassword`，以及业务侧 `isOfficeFileEncrypted` / `verifyOfficeFilePassword`（从 `@yss-ui/components/file-preview` 导入）。

---

## v1.12.0

`2026-11-19`

### ✨ Features

- **规则单一事实源**：在 `@yss-ui/skills` 中新增 `rules/`（包含常驻规则唯一来源 `core.md`、代码生成详细规则 `codegen.md` 以及生成配置 `targets.json`），实现跨 IDE 规则单一事实源治理。
- **动态规则渲染模块**：`@yss-ui/skills-cli` 新增 `lib/ai-rules.js` 规则解析与渲染模块；`sync` 写入的 `.agents/rules/yss-ai-skills.md` 改为运行时从下载的 `@yss-ui/skills/rules/core.md` 动态渲染，彻底移除 CLI 内原有的硬编码规则模板。

### ⚠️ 行为变化与升级说明

- **page-module-development**：删除已软废弃的兼容壳目录、评测用例与文档页，不再随 `@yss-ui/skills` 发布（此前 `yss-skills sync --all` 仍会把它装进项目）。`skills.config.json#deprecatedSkills` 继续保留该名称，已同步过的业务仓库重新执行 `sync` 会自动清理残留目录；新页面统一使用 `yss-ui-business-page-generation`。
- **下游规则内容瘦身**：生成的 `.agents/rules/yss-ai-skills.md` 不再列出全量 skill 清单（各 IDE 均具备自动发现能力），Hard Stops 改为 6 条核心摘要（完整代码生成规则统一走 MCP `get_codegen_rules`）。
- **旧版包回退与升级**：若使用的 skills 源不含 `rules/`，`skills-cli sync` 将保留现有规则文件并输出黄色警告提示升级；升级后重新执行 `npx -y @yss-ui/skills-cli sync` 即可刷新为最新规则。
- **AGENTS.md 已含规则块时不再写旧文件**：`skills-cli sync` 检测到项目 `AGENTS.md` 已包含 `<!-- YSS-UI:START -->` 标记块时，跳过写入 `.agents/rules/yss-ai-skills.md`（不删除已有文件），避免 Antigravity/Cursor 重复加载。

### 🔧 Chore

- **本仓规则生成化**：本仓库根目录 `.cursorrules`、`.cursor/rules/rule.mdc` 与 `AGENTS.md` 中的 `YSS-UI` 标记块改为由 `pnpm build:ai-rules` 自动化生成（本仓库删除 `.agents/rules/yss-ai-skills.md`，避免 Antigravity/Cursor 重复加载）；`check:ai-rules` 接入 `validate:skills` 与 CI 门禁防止手动篡改漂移；组件库维护者约定迁入 `.agents/skills/lib-component-add` 与 `lib-docs-sync`。
- **AGENTS.md 门禁调整**：`check:agents-size` 由「≤ 100 行」改为「≤ 32 KiB」（Codex 读取项目 AGENTS.md 的默认上限，超出会被截断）。

### 🧪 Test & Quality

- **一致性校验**：`check-skills-consistency` 新增检查，`deprecatedSkills` 中的名称若仍存在 skill 目录、评测目录或文档页即报错，防止废弃 skill 再次进包。
- **规则测试套件**：新增规则单测套件与回退测试，覆盖占位符展开、BOM/换行标准化、快照比对与 CLI sync 幂等性。

---

## v1.11.0

`2026-10-29`

### ✨ Features

- **文件预览大文件规范**：`component-selection-imports` 补充 `YFilePreview` 大文件预览、非阻塞提示条与单元格截断说明（`largeFileWarnSize`、`excelMaxCells`），明确禁止业务侧自行按文件大小拦截、弹确认框或换用其他表格预览库。

---

## v1.10.5

`2026-10-28`

### ✨ Features

- **文件预览缩放规范**：`component-selection-imports` 与组件速查表补充 `YFilePreview` 内置缩放用法（`v-model:zoom`、`zoomable` 等），明确禁止用 CSS 缩放容器或手写缩放按钮。

---

## v1.10.4

`2026-10-28`

### 🐛 Bug Fixes

- **`.gitignore` 只忽略 IDE Skills 兼容路径**：`@yss-ui/skills-cli` 的 `ensureGitIgnore` 改为按 `skills.config.json#symbolicLinks` 生成 `.agent/skills`、`.cursor/skills`、`.claude/skills`、`.trae/skills`（结尾不带斜杠，兼容整个 skills 目录本身就是软链接的情况），不再整目录忽略 `.agent/`、`.cursor/`、`.claude/`、`.trae/`，避免 `.cursor/rules`、`.cursor/mcp.json`、`.claude/settings.json` 等团队共享配置被静默排除出版本控制；覆盖判断改为逐行解析，`.cursor/skills/` 带斜杠或 `!` 否定规则视为未覆盖，用户主动写的整目录规则保持不动；保留原文件 CRLF 换行，存在多个重复标记块时只保留第一个位置的一份，并规范化、拒绝越界或通配的 `symbolicLinks` 配置 (#60)。
- **`.prettierignore` 同步收窄**：`ensurePrettierIgnore` 的 IDE 目录同样只忽略 Skills 兼容路径（保留 `.agents/`、`.cursorrules` 与旧版 `.codex/skills`），`.cursor/mcp.json` 等配置恢复可被 Prettier 格式化 (#60)。
- **兼容目录第三方 Skill 提示**：同步时若 `.cursor/skills` 等兼容目录中存在非 YSS 托管条目，CLI 输出提示，建议将团队自研 Skill 移至主目录 `.agents/skills` 以纳入版本控制 (#60)。
- **frontend-commit 暂存范围收窄**：只禁止暂存 `.agent/skills`、`.cursor/skills`、`.claude/skills`、`.trae/skills` 等 Skills 软链接派生路径，`.cursor/rules`、`.cursor/mcp.json`、`.claude/settings.json` 等团队 IDE 配置按正常改动处理 (#60)。
- **README 清理命令修正**：`skills-cli` README 中的存量清理命令由整目录 `git rm -r --cached .agent .cursor .claude .trae` 改为只移除 `*/skills`，避免把团队已跟踪的 rules / mcp.json / settings 从仓库中删除 (#60)。

### ⚠️ 行为变化与升级说明

- 从 `@yss-ui/skills-cli@1.1.1` 升级后，重新执行一次 `npx -y @yss-ui/skills-cli sync`：`.gitignore` 与 `.prettierignore` 中的 `YSS AI SKILLS` 标记块会被自动替换为只忽略 Skills 兼容路径的规则，无需手工编辑。
- 替换后执行 `git status`：1.1.1 生效期间在 `.cursor/`、`.claude/`、`.trae/`、`.agent/` 下新建、被静默忽略的 rules / mcp.json / settings 等文件会重新显示为未跟踪，请确认后补交。
- 若曾在标记块之外手工复制过 1.1.1 文档中的整目录规则（`.cursor/` 等），CLI 会视为用户主动选择而保留，请手动改为 `.cursor/skills` 等具体路径。
- 若曾按 1.1.1 README 执行过整目录 `git rm -r --cached`：尚未提交时用 `git restore --staged .agent .cursor .claude .trae` 撤销；已提交则从历史提交中恢复被移除的团队配置。
- `.cursor/skills` 等兼容目录会被整体忽略：团队自研或第三方 Skill 请放在主目录 `.agents/skills`。

---

## v1.10.3

`2026-10-27`

### 🐛 Bug Fixes

- **软链接清单相对路径与 `.gitignore` 自动防御**：`@yss-ui/skills-cli` 在生成 `.agent/skills` 等 IDE 兼容软链接目录的 `.yss-skills-manifest.json` 时，将 `source` 从本机绝对路径改为相对路径 `../../.agents/skills`；同步时自动通过 `ensureGitIgnore` 为存量微应用补齐 `.agent/`、`.cursor/`、`.claude/`、`.trae/` 忽略规则，消除多人执行 `pnpm sync:skills` 时的本地路径冲突。
- **前端提交软链接目录拦截**：`frontend-commit` 明确仅允许主目录 `.agents/` 与 `.cursorrules` 入库，禁止暂存 `.agent/`、`.cursor/`、`.claude/`、`.trae/` 等本地 IDE 软链接派生目录。

---

## v1.10.2

`2026-10-26`

### 🐛 Bug Fixes

- **自定义 prefixCls 选择器推荐更新**：`yss-formily` 与 `formily-foundation` 查询表单样式示例中的 `:deep(.ant-formily-form-item)` 更新为组件自有语义类名 `:deep(.yss-formily-item)`，避免业务配置自定义 `ConfigProvider` `prefixCls` 后样式失效；`use-table-height` 同步说明绑定 Card 时自动定位 `.y-card__body`（或当前前缀的 `card-body`）(#59)。

---

## v1.10.1

`2026-10-22`

### ✨ Features

- **Excel 预览对象**：`component-selection-imports`、组件速查表、`file-export-download` 说明 xlsx 里的图表、图片、形状、批注、超链接、条件格式和迷你图由 FilePreview 叠加显示；echarts 未安装时图表显示占位，不要引入公式计算库。曲面图 / 地图图表 / 无位图 EMF / 公式类条件格式仍可能占位或不生效。`i18n-locale-management` 补充 Excel 图表 / 图片占位文案走 `filePreview` 语言包。

---

## v1.10.0

`2026-10-21`

> 本版本只修正 Skill 文案，没有新增能力。版本号为次版本，是因为与组件库同批发布 (#57)。

### 🐛 Bug Fixes

- **文件预览选型**：`component-selection-imports` 与组件速查表补充 `YFilePreview`、`YFilePreviewModal`、`useFilePreview`，明确只能从 `@yss-ui/components/file-preview` 子路径导入；`file-export-download` 将「仅预览不保存」的场景指向文件预览组件；`yss-frontend-dev` 路由表补充文件预览；`i18n-locale-management` 补充文件预览的语言适配边界 (#57)。
- **文件预览扩展用法**：`component-selection-imports`、组件速查表、`file-export-download` 补充懒加载来源 `FileSourceLoader`、`customDownload`、`slots.actions` 与 `FilePreviewController.update()` 的用法，鉴权文件不再要求先手动下载成 Blob (#57)。
- **文件预览格式**：上述 Skill 补充图片的支持范围，以及 doc / ppt 由后端转 PDF 后以 `fileType: 'pdf'` 预览的写法 (#57)。
- **文件预览切换与翻页**：`component-selection-imports`、组件速查表、`file-export-download` 说明多文件弹窗标题自带文件切换下拉（`fileSwitcher`，设置 `title` 时为普通标题），URL / 懒加载来源可传 `fileSize`，循环翻页用 `loop: true`，避免再手写文件列表下拉 (#57)。
- **函数式预览上下文**：`component-selection-imports`、组件速查表、`file-export-download` 说明 `useFilePreview()` 需在 `setup` 中调用，弹窗继承调用位置的 `ConfigProvider` 主题 / 语言与 `provide` 的值，不必为暗色主题或国际化改用组件写法 (#57)。
- **PPTX 按需启用**：`component-selection-imports` 新增「文件预览 PPTX（实验性 opt-in）」规则：只有用户明确需要预览 `.pptx` 时才 `pnpm add @aiden0z/pptx-renderer@1.4.0`，并在 `main.ts` 调用一次 `@yss-ui/components/file-preview/pptx` 的 `registerPptxRenderer()`；禁止直接导入 `@aiden0z/pptx-renderer`、禁止从其他入口导入或在页面里重复注册；`.ppt` / `.doc` 走后端转 PDF。组件速查表与 `file-export-download` 同步改为同样的启用方式 (#57)。
- **Excel 预览与公式结果**：`file-export-download` 说明预览中公式显示为空 / 提示没有保存计算结果时，由后端导出时写入计算结果（xlsxwriter 传 `value`，openpyxl 改写值或用 LibreOffice 重算），不要换预览库或在前端计算公式 (#57)。
- **PPTX 图片**：`component-selection-imports` 的「文件预览 PPTX」规则补充图片处理：TIFF 与缺失 / 外链等由组件处理，矢量 EMF / WMF 默认显示占位，只有用户明确需要时才安装 rtf.js 并通过 `loadMetafile` 只导入 EMFJS / WMFJS 分包；禁止自行解压 pptx 转换图片或导入 rtf.js 包入口 (#57)。

---

## v1.9.4

`2026-10-16`

### 🐛 Bug Fixes

- **相对链接门禁补齐与自动净化**：增强 `scripts/export-skills-sh.mjs` 中的 `validateRelativeLinks`，将扫描与净化范围拓展至行内反引号代码块（`` `../<skill>/...` ``）及裸路径，全面覆盖 `SKILL.md` 及 `references/`、`scripts/`、`agents/`、`examples/` 等随 Skill 分发的全量子目录；新增 `sanitizeExportContent` 自动将未公开 Skill 引用改写为统一纯文字提示（方案 A）并阻断分发断链 (#58)。
- **描述门禁与口径统一**：新增 `validateSkillDescription` 门禁（支持单行与 YAML 折行/多行）；统一 `create-yss-app`、`vue3-best-practices` 与 `i18n-locale-management` 的表述口径，消除对未公开 Skill 的直接提及 (#58)。

---

## v1.9.3

`2026-10-16`

### 🐛 Bug Fixes

- **相对链接门禁补齐**：增强 `scripts/export-skills-sh.mjs` 中的 `validateRelativeLinks`，将扫描与净化范围拓展至行内反引号代码块（`` `../<skill>/...` ``）及裸路径，全面覆盖 `SKILL.md` 及 `references/`、`scripts/`、`agents/`、`examples/` 等随 Skill 分发的全量子目录；新增 `validateSkillDescription` 门禁（支持单行与 YAML 折行/多行），拦截 frontmatter description 中残留的非公开 Skill 名称 (#58)。
- **导出期非公开 Skill 引用自动净化**：新增 `sanitizeExportContent`，在保持 `packages/skills` 源码中相对链接可点击跳转（方案 A）的同时，对外导出时自动将指向非公开 Skill（如 `commit-linting`、`component-development`、`java-backend-commit` 等）的路径平滑改写为统一纯文字提示（`内部维护 Skill \`xxx\`（仅内部 sync:skills 分发可用）`），彻底杜绝公开分发仓断链 (#58)。
- **描述与正文残留修正**：修正 `create-yss-app` 与 `vue3-best-practices` 的 frontmatter description，消除对未公开 Skill（`yss-create-microapp`、`component-development`）的直接提及；修正 `i18n-locale-management` 正文引用口径，统一为「内部维护类规范」，引导 Agent 走规范选路 (#58)。

---

## v1.9.2

`2026-10-15`

### 🐛 Bug Fixes

- **公开分发排除离线兜底**：公开分发仓 yss-ui-skills 排除离线兜底 Skill yss-create-microapp，避免与 create-yss-app 入口混淆；内部 sync:skills 分发不受影响 (#49)。
- **消除相对断链与增强离线探测**：create-yss-app 中对 yss-create-microapp 的引用改为纯文字，避免公开导出时产生断链；完全离线降级通道增加本地脚本存在性探测，未安装时引导恢复网络而非报错 (#49)。

---

## v1.9.1

`2026-10-15`

### 🐛 Bug Fixes

- **导出白名单补齐**：在公开导出子目录白名单 `allowedSubdirs` 中补齐 `examples`，修复随 Skill 分发时遗漏业务代码示例（如 `page-skeleton` 等模版）的问题 (#49)。
- **一键安装体验完善**：分发仓库 `iamyancong/yss-ui-skills` 首页 README 补充一键全量安装命令 `npx skills add iamyancong/yss-ui-skills --skill '*' -y`，规范安装使用说明 (#49)。
- **发版自动导出闭环**：在 npm 发版工作流中增加 `@yss-ui/skills` 发布校验，发版成功后自动调用导出流水线直接同步推送至主分支 `main` (#49)。

---

## v1.9.0

`2026-10-15`

### 🚀 Features

- **create-yss-app**：新增微应用工程搭建首选顶层 Skill，通过官方脚手架与 `@yss-ui/create` CLI 交互在线快速生成工程骨架；强制实施 `--dry-run --json` 预检门禁与用户确认机制，支持驼峰 `activeRule`、端口探测与代理配置推导，脱机离线自动提示切换至 `yss-create-microapp` (#49)。
- **yss-frontend-dev**：新增业务开发与流程编排总线顶层 Skill（仅 72 行轻量路由），提供状态识别、页面有限构件（列表、编辑表格、表单、树、Sheet、导入导出等）分流路由与真实 MCP API 查阅质量门禁，未命中构件在交付清单中显式标注缺口 (#49)。
- **skills.sh 公开分发与流水线**：新增 `scripts/export-skills-sh.mjs` 导出脚本与 `.github/workflows/export-skills-sh.yml`，依据 `skills.config.json` 自动解析导出 30 个业务公开白名单，排除 library 维护类、已废弃技能与 Java 后端提交规范；生成 `skills/MANIFEST.json` 并支持同步至 `iamyancong/yss-ui-skills` 独立分发仓供 skills.sh 索引收录 (#49)。
- **安全扫描规则增强**：在 `scripts/scan-skills-security.js` 与 `scripts/verify-no-secrets.py` 中扩充私网 IP（`10.x`、`172.16-31.x`、`192.168.x`）及内部系统域名检测规则；导出流水线实施零容忍门禁（不认 `skillscan:allow` 豁免）且深度核验相对链接与断链 (#49)。

### 🔄 Refactor

- **yss-create-microapp**：重塑为完全脱机、局域网或无 npm 环境下的底层脚本后备入口，更新触发评测集并消除与在线首选入口 `create-yss-app` 的词法路由冲突 (#49)。

---

## v1.8.0

`2026-10-14`

### 📝 Documentation

- **yss-create-microapp**：在 SKILL.md 失败兜底策略中补充本地脚本缺失时的安装指引（优先 `npx @yss-ui/create`，或运行 `npx -y @yss-ui/skills-cli sync`）与禁止自行编写临时生成脚本的硬约束；在硬约束中明确使用内部模板仓库时的 Git 凭据前置要求 (#36)。

---

## v1.7.1

`2026-10-13`

### 🐛 Bug Fixes

- **yss-create-microapp**：同步核心 core 模块更新，包括默认包管理器对齐 pnpm、改写 packages 下实际存在的全部 .env* 文件且不凭空创建缺失文件、修复 lockfile 超时杀死子进程后的写回竞争态、公共镜像源兜底前校验镜像版本可用性、元数据查询超时重试与模板版本一致时不误报警告 (#56)。

---

## v1.7.0

`2026-10-13`

### 🚀 Features

- **yss-create-microapp**：生成后自动把 `@yss-ui/*` 依赖升到最新版，并处理好 `pnpm-lock.yaml`；想保留模板版本加 `--no-sync-deps` (#53)。
- **yss-create-microapp**：生成后自动同步最新 AI Skills，不用再问用户。同步需要联网，最长等 120 秒；失败只提示，不影响创建。没网时加 `--no-skills` (#54)。

---

## v1.6.0

`2026-10-10`

### 🚀 Features

- **page-module-development**：标记为软废弃（加入 `deprecatedSkills`，并从 `categories.app` 移除），保留旧项目兼容别名壳，新业务页面统一主推 `yss-ui-business-page-generation` (#50)。
- **yss-create-microapp**：统一 activeRule 为雨燕驼峰规范，支持从应用英文名自动推导单段路由；执行脚本重构为基于 `@yss-ui/create` 共享核心 `core` 的薄包装，零外部依赖保持独立运行 (#48)。
- **skills.config**：将 `yss-create-microapp` 从 `library` 分类移至 `app` 默认同步分类，不带 `--all` 参数默认同步即可安装使用 (#48)。
- **yss-create-microapp**：默认模板改为 GitHub 公开仓库 `iamyancong/microapp-template-vue3`（分支 `main`）；模板拉取失败时提示检查 GitHub 访问或用 `--template-url` / `YSS_FRONTEND_TEMPLATE_URL` 覆盖，脚本非交互运行不再挂起等待 git 凭据 (#51)。

### ⚠️ 行为变化与升级说明

本次为 minor 版本：`yss-create-microapp` 的脚本 `scripts/create.mjs` 对旧用法有以下不兼容变化，升级后请核对调用参数与下游脚本 (#48)。

| 项 | 旧行为 | 新行为 | 升级建议 |
| --- | --- | --- | --- |
| `--active-rule` 校验 | 允许大写开头、任意数字开头，如 `/OrderCenter`、`/1order` | 对齐雨燕规则 `^\/(?:[a-z]+(?:[A-Z][a-z0-9]+)*\|[a-z]+(?:-[a-z0-9]+)*)$`，`/OrderCenter`、`/1order`、`/order_center` 退出码 2 | 改为小驼峰 `/orderCenter` 或短横线 `/order-center` |
| `--name` 校验 | 允许数字开头，如 `1app` | 必须以小写字母开头（`^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`），`1app` 退出码 2 | 改为字母开头，如 `app1` |
| `--active-rule` 默认值 | 固定 `/micro` | 由 `--name` 推导小驼峰：`order-center → /orderCenter`；推导结果不合法时退回短横线形式（`app-1 → /app-1`、`crm2 → /crm-2`） | 依赖 `/micro` 的主应用注册配置请显式传 `--active-rule /micro` |
| `--api-base` 默认值 | `/api/micro` | 跟随新的 activeRule 推导，如 `/api/orderCenter` | 需要固定值时显式传 `--api-base` |
| `--port` 默认值 | 固定 `8081` | 从 `8081` 起向上探测首个空闲端口，被占用时自动变为 `8082` 等并输出提示 | CI 或需要固定端口时显式传 `--port 8081` |
| `--proxy-target` 默认值 | `http://localhost:3000` | 优先级 `--proxy-target` > `YSS_PROXY_TARGET` 环境变量 > 常量 `http://127.0.0.1:3000` | 依赖 `localhost` 字面量的代理配置请显式传参或设置环境变量 |

以上变化在 `@yss-ui/create` CLI 与本 skill 脚本中同时生效，两者基于同一份 core 代码，生成结果逐文件一致。

---

## v1.5.5

`2026-10-10`

### 📝 Documentation

- **ytable-usage**：同步更新 `needLoading` 异步回调规范，说明 1.7.6 默认自动按正常 resolve 成功关闭弹层、异常停止 loading 保持弹层供重试，并说明可通过 `manualClose: true` 开启严格受控关闭模式 (#37)。

---

## v1.5.4

`2026-10-10`

### 📝 Documentation

- **ytable-usage**：在操作列与行键规范中补充轮询及高频刷新表格显式配置 `row-config="{ keyField: 'id', useKey: true }"` 的最佳实践建议，说明操作列按稳定行身份保持的机制，并补齐 `needLoading` 配合 `helpers.close()` / `helpers.hideLoading()` 的生命周期说明 (#35)。

---

## v1.5.3

`2026-09-28`

### 📝 Documentation

- **component-selection-imports**：更新 components 1.7.3 无插件样式关联说明为已发布状态，移除“当前待发布”措辞，与统一入口消费契约保持一致 (#32)。

---

## v1.5.2

`2026-09-20`

### 📝 Documentation

- **component-selection-imports**：补齐 components 1.7.3 无插件 ESM 生产构建的组件样式关联说明，区分显式全量 CSS、官方插件转换和旧版本兼容边界，避免 Agent 因未接入插件就要求业务额外导入全量样式。

---

## v1.5.1

`2026-09-16`

### 📝 Documentation

- **统一消费契约**：将官方 Vite 插件的版本说明更新为“自 1.7.0 起已发布”，明确 Vite 6 验收边界，避免 Agent 把已发布能力识别为待发布能力。

---

## v1.5.0

`2026-09-15`

### ✨ Features

- **统一消费规则**：根入口具名导入继续为默认，补齐 table/formily 可选子路径和同包官方插件的版本检查、旧项目兼容及安装体积边界。

---

## v1.4.4

`2026-09-14`

### ⚠️ Deprecations

- **page-module-development**: 进入 Phase 1 软废弃阶段，正文与元数据增加 `[DEPRECATED]` 警示；将旧版页面模块开发触发用例收编至 `yss-ui-business-page-generation`，消除 Tier 2 词法评测碰撞与冗余重定向开销 (#6)。

---

## v1.4.3

`2026-09-12`

### 💄 Improvements

- **component-selection-imports**: 规范 Monaco / ECharts / Sheet 等重型依赖按需消费方式，支持从官方子路径或主入口异步导入，杜绝未使用的重型模块及其 CSS 被打包到业务页面中。

---

## v1.4.2

`2026-09-12`

### 💄 Improvements

- **component-selection-imports**: 强化样式敏感工程与微前端子应用的组件导入指引，明确推荐优先使用 `@yss-ui/components/lite` 纯净入口并按需显式导入样式，防止全局样式副作用污染。
- **yedit-table-usage**: 补充大表性能约束与反模式防护（强制固定行高、严禁每格嵌入 Formily 表单、横纵双向虚拟滚动合理阈值与分页优先）。
- **yss-formily**: 补充长列表与大表性能反模式警示，严禁在海量表格行中循环嵌套实例化 Formily 表单，明确推荐抽屉编辑或 YEditTable 内置轻量组件体系。

---

## v1.4.1

`2026-09-11`

### ✨ Features

- **ysheet-usage**: 新增 YSheet 协同表格 Skill，固化 optionalDependencies、主入口异步组件与 `@yss-ui/components/sheet` Preset 子路径，避免 AI 从 `@univerjs/*` 幻觉导入或漏配 `extraPresets`/`extraLocales`。
- **ycondition-builder-usage**: 新增 YConditionBuilder 条件树 Skill，规范 `ConditionGroup`、`loadFields`/`loadValues`、操作符 `kind`、`strictMode` 与 `disabled`，明确 `readonly`/`segments`/`getValue('legacy')` 不可用。
- **yfile-import-usage**: 新增 YFileImport 两步导入弹窗 Skill，强调 `nextStep.onSuccess`、`importResult.successkey/failkey`、`loadings` 字符串标识，并与导出下载 Skill 分流。
- **use-url-state**: 新增 `useUrlState` Skill，规范当前路由 URL query 的 history 无感更新、`setState` 删 key 语义和 `router`/`push` 选择。
- **use-polling-task**: 新增 `usePollingTask` Skill，规范静默轮询调度、`isCurrent` 失效保护、`pauseWhenHidden` 与页面 loading 解耦。

### 🔧 Build

- **Skills Metadata**: 官方 Skill 数量更新为 39；为上述 5 个 Skill 补充 trigger eval 正例与相邻 near-miss。

---

## v1.4.0

`2026-09-05`

### ✨ Features

- **i18n-locale-management**: 统一语言事务、请求头内存状态、门户修订号、独立模式与清理规范；补充编辑状态保持、日期/数字语义和引擎能力边界，修正规范与完整三语目标的冲突。

- **ytable-usage**: 新增表格国际化多语言工厂函数规范（`createColumns(t)`、`createActionConfig(handlers, t)`），强化分页总数提示 `showTotal` 国际化模板绑定与工具栏按钮多语言词条约束，杜绝硬编码中文；补充操作列列宽多语言智能自适应与安全下限纠偏规范说明。
- **page-list-module**: 强化列表模块全链路多语言规范，规定查询/重置按钮、列名、操作列、工具栏按钮及分页器均需通过多语言词条绑定。
- **yss-formily & formily-foundation**: 新增 Formily Schema 国际化工厂函数范式（`createSearchSchema(t)` / `createFormSchema(t)`），禁止导出包含硬编码中文的静态 Schema 常量，规范字段标题、占位符、枚举字典与校验规则文案的动态多语言响应。
- **page-form-module**: 规范弹窗/抽屉表单标题、确认/取消按钮以及表单 Schema 的多语言工厂函数驱动模式。
- **yss-ui-business-page-generation**: 总入口 Skill 增加国际化项目全链路工厂规范，统一自动判定国际化项目并强制生成无中文硬编码的业务页面与交付检查清单。
- **i18n-locale-management**: 优化微应用路由标题多语言渐进式非强制规范，澄清普通/隐藏路由与多语言标题映射边界。

---

## v1.3.9

`2026-09-01`

### ✨ Features

- **i18n-locale-management**: 新增国际化多语言字典设计与维护规范 Skill，规范业务模块独立目录拆分、中英镜像对齐、三级语义命名分层（columns/modal/actions/messages 等）、Vite 零配置自动化扫描装配与通用词条复用。
- **component-testing**: 新增组件库测试维护 Skill，规范公开契约、受控状态、事件载荷、浏览器 API mock、异步等待和卸载清理的 Vitest / Vue Test Utils 测试方式。
- **skill-development**: 新增 YSS 官方 Skill 开发维护 Skill，固化唯一源码、分类配置、trigger eval、派生文档、安全扫描和目标版本 changelog 链路。

### 🔧 Build

- **Trigger Evals**: 为两个维护者 Skill 增加真实正例和相邻 near-miss，用词法路由门禁验证测试任务、Skill 源码维护与普通组件开发/Skill 使用之间的边界。
- **Skills Metadata**: 当前官方 Skill 数量更新为 33，易漂移的说明文档改用 `30+` 或动态范围表述。

---

## v1.3.8

`2026-08-27`

### ✨ Features

- **sync-internal-dev 技能规范**: 新增内网 `dev` 代码一键同步至 GitHub `main` 分支的官方维护类技能规范与评测用例，规范独立临时分支隔离、配置防污染、内网脱敏与 GitHub Actions 自动发包流程。
- **生态命名大一统**: 包名正式升级为 `@yss-ui/skills` 与 `@yss-ui/skills-cli`，并完善 NPM 官方发布说明与企业私服配置支持。

### 📝 Documentation

- **文档与 README**: 为 `@yss-ui/skills` 与 `@yss-ui/skills-cli` 补齐详细的使用指引、参数列表与跨 IDE 目录映射说明。

---

## v1.3.7

`2026-08-19`

### ✨ Features

- **Skills 标准目录**: 项目级单一事实源调整为 `.agents/skills`，对齐 Codex / Agent Skills 自动发现约定；YSS UI 源码仓的主目录直接链接 `packages/skills` 并同步全部维护技能，`.agent/skills`、Cursor、Claude 与 Trae 目录则作为按 Skill 粒度的兼容入口，保留各目录已有的第三方 Skills。

### 🐛 Bug Fixes

- **Skills CLI / 重复发现**: 用户级 Codex 同步统一使用 `~/.agents/skills`；升级时仅根据 YSS 同步清单清理旧 `~/.codex/skills` 中的托管项，避免同名 Skill 重复出现且不影响其他用户 Skill。
- **Skills CLI / 规则路径**: `.cursorrules` 与 `.agents/rules/yss-ai-skills.md` 改为从 `primaryTarget` 生成 Skill 路径，移除写死的 `.agent/skills`。

### 🔧 Build

- **Skills Sync Tests**: 增加 `.agents/skills` 主目录、旧整目录链接兼容、第三方 Skill 保留、废弃用户目录定向清理与规则路径生成测试，并在 `validate:skills` 中固化目录架构约束。
- **Skills Source Cleanup**: 移除仓库中已跟踪的 `.agent/skills` YSS 派生副本，保留非 YSS 第三方 Skill；组件库本地入口统一由链接解析到 `packages/skills`。

---

## v1.3.6

`2026-08-19`

### ✨ Features

- **Skills CLI / 多 IDE 同步**: 新增用户级 Codex、Cursor、Claude、Trae 与通用 Agents 目录同步；源码仓库使用 `pnpm sync:skills:ides` 后按 Skill 粒度链接到 `packages/skills` 单一事实源，持续读取当前最新内容，同时保留各目录中的第三方 Skills。

### 🐛 Bug Fixes

- **Formily Foundation / Page Form Module**: 对齐 YFormily 校验反馈归一化能力，明确自定义长度、格式和跨字段校验不得重复承担必填职责；空值交由 `required` 统一处理，非空值仅展示当前实际失败的校验消息。
- **Skills CLI / Source Resolution**: yss-ui 源码仓库的 `pnpm sync:skills` 固定使用当前 `packages/skills`，避免优先下载尚未发版的旧包并覆盖本地最新 Skill；同步清单自动清理已废弃的 `microapp-commit`。

### 📝 Documentation

- **Formily Foundation / Page Form Module**: 补充内置 FormItem 适配层的运行时兜底说明，覆盖空消息过滤、重复消息去重与残留必填提示清理，同时强调适配层不能替代正确的 Schema 校验职责拆分。
- **Page Skeleton**: 统一标准页面示例的 Less 样式导入写法与颜色函数格式，保持生成代码符合当前样式检查规范。
- **Release Workflow / Changelog Generation / Commit Linting**: 明确首页 `highlight` 属于长期产品总体介绍，常规发版只能更新版本号和日期，禁止将其替换为当次变更摘要。

### 🔧 Build

- **Homepage Release Guard**: 将首页产品定位抽离为独立契约，增加受保护快照测试并接入 pre-commit 与文档构建校验，误改 `highlight` 时直接阻止提交和 CI。
- **Skills Sync Tests**: 覆盖多 IDE 同步保留第三方 Skills、清理废弃 YSS Skills、项目目录按项链接及 monorepo 本地源优先级。
- **Test Runner**: Vitest 排除由 Node.js 原生 test runner 执行的脚本，避免全量测试将已通过的 `node:test` 文件误判为无测试套件。

---

## v1.3.5

`2026-08-18`

### 🐛 Bug Fixes

- **Page Form Module / YSS Formily**: 固化弹窗与抽屉表单的数据前置同步原则，要求在 `openCreate` / `openEdit` 中同步设置 `formModel`，禁止通过 `watch(visible)` 滞后回填，避免多次新增/编辑切换后的空白回显和脏状态残留。
- **Formily Foundation / Page Form Module**: 必填文本校验增加 `whitespace: true`，长度与格式规则改为非空时才执行的函数式校验，修复纯空格可绕过必填以及空值多条错误拼接的问题。

### 📝 Documentation

- **Page Form Module**: 标准骨架改为 `v-model="formModel"` 单一数据源，补充 `destroy-on-close` + `v-if` 生命周期隔离，并移除依赖动态 `:key` 强制重建表单的示例。
- **Formily Foundation**: 补充含空白字符、长度区间与 `allowClear` 的文本字段校验示例。

---

## v1.3.4

`2026-08-17`

### ✨ Features

- **YTable Usage**: 规范「表格多选与批量操作标准模式」，明确 Checkbox 列配置、行主键 `row-config.keyField` 声明、受控双向绑定、批量按钮置灰与清空选中态的标准写法。
- **Page List Module / Business Page Generation**: 简化工具栏使用规则，主操作直接放入 `#toolbar-right` 插槽即可自动渲染工具栏，无需冗余配置 `:toolbar-config="{ custom: true }"`（避免无端展示列设置齿轮图标）。

---

## v1.3.3

`2026-08-17`

### 📝 Documentation

- **Changelog Generation**: 补充 `@yss/mcp` 派生发版与索引同步规范，明确文档/Demo 驱动发版时 changelog 由发版脚本自动补全。
- **Commit Linting**: scope 表与发版检测规则补充 `@yss/mcp` 派生索引输入源（`docs/components/**`、`docs/hooks/**`、`docs/utils/**`、`.cursorrules`、`.dumirc.ts`）。

---

## v1.3.2

`2026-08-14`

### ✨ Features

- **MCP 优先文档检索**: 统一 16 个业务消费类 Skill 的组件文档检索链路，优先使用 `get_codegen_rules`、`list_components`、`get_component_docs`、`get_demo` 和 `search_docs` 精确查询；仅在 MCP 不可用、调用失败或校正后仍无结果时回退 `llms-full.txt`。
- **检索失败与版本兜底**: 明确 MCP 未命中时先校正组件名称和文档归属；文档与项目依赖版本不一致时，通过当前源码、CodeGraph 和真实导出交叉核验，禁止猜测 API。
- **Utils 文档路由**: 文件下载 Skill 改用 `search_docs` 定位 `handleBlobResponse` 与 `downloadBlob`，避免将工具函数错误地按组件别名查询。

### 📝 Documentation

- **Skills / LLM Artifacts**: 同步更新业务页面、表格、树、Formily、API、文件下载和高度 Hook 的 Skill 文档，并重新生成 `llms-full.txt`。

---

## v1.3.1

`2026-08-13`

### ✨ Features

- **Evals 触发评测门禁**: 新增全部 30 个 skill 的触发路由评测用例与安全扫描（`packages/skills/evals/`），并入 `pnpm validate:skills` 执行，守住 description 触发面不回归。

### 🐛 Bug Fixes

- **触发词汇修复**: `page-form-module` 补充「数据回显/表单被清空」、`formily-mode-slot-detail` 补充「查看态只读/详情页展示」、`ytree-usage` 补充「字段映射」、`frontend-commit` 补充「项目」——修复"Vue 项目的改动提交"等话术被错误路由到 `java-backend-commit` 的问题。

### 📝 Documentation

- **Commit Linting**: scope 与 changelog 映射表补充 `packages/mcp/**` → `mcp`。

---

## v1.3.0

`2026-08-12`

### ✨ Features

- **Frontend Commit**: 新增前端规范提交 Skill，覆盖仓库规则优先级、原子提交拆分、业务 scope 选择、commitlint stdin 校验、密钥拦截与安全提交流程，附带 Type/Scope 参考与 agents 元数据。
- **Java Backend Commit**: 新增 Java 后端规范提交 Skill，覆盖 Maven/Gradle 模块 scope、跨层原子提交、Flyway/Liquibase 迁移风险检查、wrapper 验证与安全提交流程。

### 💥 Breaking Changes

- **Microapp Commit**: 移除 `microapp-commit`，由 `frontend-commit` 接替；旧的目录名 scope（`views`/`hooks` 等）不再推荐，改为业务模块 scope。已同步过的业务仓库重新执行 `pnpm sync:skills` 后清单自动更新，残留的 `microapp-commit` 目录可手动删除。

### 📝 Documentation

- **Commit Linting / Changelog Generation**: 「不适用场景」路由由 `microapp-commit` 更新为 `frontend-commit` 与 `java-backend-commit`。
- **Skills Navigation**: Dumi 侧边栏与 Skills 索引补充两个新 Skill 入口，并在命名迁移说明中记录 `microapp-commit` 的替换关系。

---

## v1.2.6

`2026-08-10`

### 📝 Documentation

- **YSS Formily / Formily Foundation / Linkage Effects / Mode Slot Detail / Step Flow / Page Form Module**: 推荐导入与示例统一改为 `YFormily`；`YssFormily` 仅保留兼容说明，不再作为新代码主路径。
- **Formily Step Flow**: 固化分步表单推荐方案为 Ant Design Vue `Steps` + 多 `YFormily`；禁止推荐代码直接导入 `@formily/antdv FormStep`。
- **Formily Mode Slot Detail**: 移除已删除的 `detail-as` 推荐写法，明确查看态 `mode=2` 直接进入 Descriptions。
- **YTable Usage / YTree Usage / Business Page Generation / Component Selection Imports / Theme Token Usage / Page List / Page Skeleton**: 对齐当前公开组件契约与具名导出，修正过期 Props、Slots 与组件映射说明。
- **LLM Artifacts**: `llms.txt` / `llms-full.txt` 纳入 Skills 索引与全文，生成链路与 `validate:docs` 新鲜度校验打通。

### 🔧 Build

- **Docs Validation**: `validate:skills` 叠加组件契约校验（具名导入、自有 Props/Events/Slots/Expose、禁用模式）；`prebuild` 接入 `validate:docs`，防止文档/Skill 再次漂移。
- **Skills Package**: 版本升级为 `@yss/skills@1.2.6`，确保终端同步到本轮契约对齐后的 Skill 内容。

---

## v1.2.5

`2026-07-31`

### 🐞 Bug Fixes

- **API Integration / Page Modules**: 对齐当前 Orval 工厂导出与 mutator 响应契约，移除 `if (res?.success)` 和业务 `else/catch` 中重复的错误 Toast，并补充 HTTP 200 Blob 业务错误边界。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)
- **YTable / YEditTable / YTree**: 修正 `refresh()`、`addable`、`disabled`、可创建下拉与树节点操作的过期示例，删除不存在的 YTree 确认字段。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)
- **YssFormily**: 删除 `show-button-group`、`detail-as` 和虚构实例方法，修正 `submit()` reject、YMonaco Props、分步数据聚合及 `onFormSubmitFailed` 重复提示问题。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)
- **YSS Create Microapp**: 将生成脚本改为可稳定直接执行的 `create.mjs`，移除 shell 参数拼接，增加参数、目标目录、临时缓存和 Git remote 安全校验。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)

### 📝 Documentation

- **All Skills**: 完成 29 个 Skill 的 frontmatter、触发边界、失败兜底、真实 API 与跨 Skill 规则一致性审计，统一小写短横线 `name` 及六段标准结构。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)
- **Skills Navigation**: 补齐微应用创建、主题 Token、YEditTable、原型验收与文件导出的 Dumi 侧边栏入口。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)

### 🔧 Build

- **Skills Validation**: 新增 frontmatter/目录同名、必填章节、分类、Markdown 断链、mutator 错误处理契约、agents 元数据、Dumi 导航和 `docs/skills` 精确同步校验。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)
- **Skills Package**: 版本升级为 `@yss/skills@1.2.5`，避免内容已修正但发布版本未变导致终端继续获取旧 Skill。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)
- **Skills CLI**: 版本升级为 `@yss/skills-cli@1.0.8`；正式读取 `defaultSync` 分类，并同步最新 YTable、YssFormily、Orval 错误处理与 API 导出常驻规则。 [`15eea31`](https://github.com/yss-ui/yss-ui/commit/15eea31b85d59f80e0d124b1f0f563b8616284fa)

---

## v1.2.4
`2026-07-30`

### ✨ Features

- **File Export Download**: 新增文件导出下载 Skill，覆盖 Blob 导出、`responseType` 兜底与 `handleBlobResponse`。
- **Theme Token Usage**: 新增主题 Token 使用 Skill，规范主色/交互态/换肤与禁止硬编码色值。

### 📝 Documentation

- **API Integration / Business Page Generation / Component Development**: 路由导出与主题场景至上述新 Skill，并补充相关硬约束。

### 🔧 Build

- **Skills CLI**: `theme-token-usage`、`file-export-download` 纳入同步配置。

---

## v1.2.3
`2026-07-28`

### 📝 Documentation

- **API Integration**: 补充响应与错误处理硬约束——禁止在 `else`/`catch` 中重复 `message.error`，禁止 `if (res?.success)` 冗余嵌套；新增「自定义请求配置」章节，说明 Orval 第二参数 `options` 及 `skipBusinessError` / `skipErrorHandler` / `responseType` / `signal` 等常见场景。 [`66bba26`](https://github.com/yss-ui/yss-ui/commit/66bba263ae937ae3e187aaac9fe69901972e5894)
- **Page List Module**: 同步强化接口响应处理约束，明确直接使用 `res?.data ?? []` / `res?.data ?? {}` 做数据兜底，避免重复错误提示。 [`66bba26`](https://github.com/yss-ui/yss-ui/commit/66bba263ae937ae3e187aaac9fe69901972e5894)

---

## v1.2.2
`2026-07-07`

### 📝 Documentation

- **Page Form Module**: 补充并强化「表单放在 `a-modal` / `a-drawer` 等初始隐藏容器」场景的硬约束：`YssFormily` 必须通过 `v-if` 条件渲染，确保弹层完全展开后再挂载以拿到真实容器宽度，避免 `FormGrid` 首次测量宽度为 0 导致布局退化；关闭时销毁表单以回收状态，防止脏数据/错误提示残留闪现。 [`03fb246`](https://github.com/yss-ui/yss-ui/commit/03fb246)

---

## v1.2.1
`2026-07-06`

### ✨ Features

- **YSS Create Microapp**: 新增 `yss-create-microapp` 专项 Skill，支持在本地一键生成基于 Vue 3 + TypeScript + qiankun 的微前端子应用项目骨架。AI 会主动收集应用英文名、中文名、激活路由前缀等配置，并通过内置 `create.js` 脚本完成项目初始化。

### 📝 Documentation

- **API Integration**: 补充「标准代码骨架」章节，推荐将 API 请求与加载状态封装在 Composable hook 中，提供 `useUserDetail` 参考示例。
- **Skills Index**: 索引页新增 `YSS Create Microapp` 入口说明。

### 🔧 Build

- **Skills CLI**: `skills.config.json` 将 `yss-create-microapp` 纳入 `library` 分类与 `validSkills` 列表，支持 `sync:skills` 同步至 `.agent/skills`、`.cursor/skills` 等目标目录。

---

## v1.1.13
`2026-06-30`

### 📝 Documentation

- **YEdit Table Usage**: 新增「表头列筛选（与 YTable 对齐）」专项规范，明确表头筛选（`filterable`）与编辑态下拉候选过滤（`filterOptions`）是两回事，禁止混用。
  - 优先使用内置渲染器 `filterRender: { name: 'VxeInput', props: {...} }`，不必再手搓 `slots: { filter }` 面板；仅当需要高度定制时才用 `#<field>-filter` 插槽。
  - 补充文本/多选筛选示例、`filterMethod` 写法，以及远程筛选监听 `@filter-change`、切换数据后 `getTableInstance().clearFilter()` 清空的要点。

---

## v1.1.12
`2026-06-26`

### 📝 Documentation

- **API Integration**: 新增「大数字与精度（json-bigint）」专项规范，明确接口返回的 `number` 字段（id/主键/金额/数量等）一律按字符串透传，禁止 `Number()`/`parseInt`/`parseFloat`/`+x`/`*1`/`~~` 等任何数字转换；补充禁止/推荐写法、类型断言兜底与高精度计算指引；更新 `description` 以提升 AI 匹配率。
- **Page List / Form / Vue3 Best Practices**: 在 `page-list-module`、`page-form-module`、`vue3-best-practices` 硬约束与交付检查清单中交叉引用上述规则，覆盖列表行操作、表单回填/提交、hook 业务逻辑等易漏场景。
- **Page Skeleton**: 修复 `StandardListPage` 示例中 `useRuleActions` 对 `row.id` 使用 `Number()` 的反例写法。
- **Project Rules**: `.cursorrules` 新增常驻 reminder，提醒接口 number 字段禁止数字转换。

---

## v1.1.11
`2026-05-21`

### 📝 Documentation

- **API Integration**: 深度优化 Orval API 接入规范：
  - **具名导入约束**：明确规范要求在业务层按需使用扁平化的具名 API 请求函数进行导入，禁止在 Hook 内部调用 `getApi()` 再进行解构，规避高频组装闭包带来的运行时内存及性能开销。
  - **更新标准骨架**：使用扁平化具名 API 与全新的 Schemas 规范，重构了推荐的业务 Composable 示例，提升了类型安全性。
  - **完善检查清单**：新增具名 API 导入与 `getApi()` 禁用相关的交付验收校验项。

---

## v1.1.10
`2026-05-13`

### 📝 Documentation

- **Page Module & Formily Skills**: 统一与规范了业务页面中“列表查询区”的布局与组件嵌套标准：
  - 更新 `yss-formily`、`formily-foundation`、`page-list-module`、`prototype-page-acceptance` 及 `yss-ui-business-page-generation` 等相关 Skill。
  - **查询区布局规范**：废弃在 schema 内部通过 `AutoButtonGroup` 定义查询/重置按钮的方式。改为标准纵向布局：将 `YssFormily` 搜索表单区与原生的 `YButton` 按钮操作区分离，按钮行统一下置并右对齐。
  - **响应式适配优化**：明确要求查询区配置 `FormGrid { maxColumns: 3 或 4, minColumns: 1, minWidth: 260~360 }`，确保缩放或窄屏下字段换行后，操作按钮仍稳定居于搜索卡片右下角，避免因 flex 布局硬写 gap/padding 导致的不对齐与错位问题。

---

## v1.1.9
`2026-04-30`

### ✨ Features

- **New Skills**: 新增 `prototype-page-acceptance`（原型页面验收）与 `yedit-table-usage`（可编辑表格使用规范）专项 Skill，进一步完善前端页面验收与复杂表格的 AI 生成能力。
- **Skills CLI**: 优化 `sync:skills` 同步脚本，提升文档同步与元数据处理的稳定性。

---

## v1.1.8
`2026-04-30`

### 📝 Documentation

- **YTree Usage & Height Hook**: 协同完善了 `use-tree-height` 与 `ytree-usage` 的内容规范：
  - 明确 `YTree` 的标准高度写法为 `:height="treeHeight"`，不再建议默认强制追加 `:virtual="true"`。
  - 补充虚拟滚动行为说明：仅在展开后的可见扁平节点总高度超过容器高度时（`itemCount * itemHeight > height`）才会触发 DOM 裁剪，节点较少时不裁剪属于正常行为。
  - 新增故障排查步骤：针对“设置了 height 但未裁剪”的情况，优先确认展开后的节点数量是否足够，针对旧版本组件库提供了临时补充 `:virtual="true"` 的排障验证手段。

---

## v1.1.7
`2026-04-30`

### ✨ Features

- **Business Page Generation**: 新增 `yss-ui-business-page-generation` Skill，作为 Vue3 YSS UI 业务页面开发的主干架构入口，统合组件、Hooks 和 Utils 的标准复用。
- **YTable / YTree Usage**: 新增 `ytable-usage` 与 `ytree-usage` 细分组件级 Skill，提供详尽的 API 标准、分页与树表关联配置指南。
- **YssFormily**: 重新整合 `yss-formily` 作为表单开发入口 Skill，统筹管理 Schema 编写、模式控制以及相关分步表单场景。
- **Page Module Development**: 恢复 `page-module-development` 入口，用作旧版模块生成的兼容并自动路由至新版工作流。

### 📝 Documentation

- **Config**: 同步更新 `skills.config.json` 将新增细粒度模块注册至应用级 (app) 类别。
- **Hooks & List Module**: 协同完善了 `use-table-height`、`use-tree-height` 及 `page-list-module` 的内容表述和引用规范。

---

## v1.1.5
`2026-04-02`

### ✨ Features

- **Skill 架构重构**: 持续践行「分层解耦与职责单一」原则，将包含多场景的宏大技能拆分为多个明确的重构技能，从而提升 AI 代码生成和上下文理解的准确率：
  - **页面开发系列 (`Page Module`)**: 废弃原本的 `page-module-development`，拆分为 `component-selection-imports` (组件选取与引入说明)、`page-skeleton` (模块基础骨架)、`page-list-module` (表格搜索列表模块) 和 `page-form-module` (表单录入模块)。
  - **表单系列 (`YFormily`)**: 废弃 `yss-formily` 及过往关联分支，重组为细粒度的 `formily-foundation` (表单基础与 Schema)、`formily-linkage-effects` (联动与反应机制)、`formily-mode-detail` (模式渲染与排版插槽)、`formily-step-flow` (面向步骤分发流程表单)。
- **Scripts**: 新增 `validate:skills` npm script，以便对 Skills 定义规范实现前置验证。
- **Scripts**: 新增 `sync:skills` 原生命令入口，规范本地构建和协同触发链路。

### 📝 Documentation

- 同步相关 `examples` 以及多组件的配置依赖至全新的细分技能中进行重新归档。

---

## v1.1.4
`2026-03-20`

### ✨ Features

- **yss-formily**: 拆分并增强 YFormily 专项技能，提升针对复杂业务表单的代码生成质量：
    - `yss-formily-linkage-effects`: 新增联动逻辑专项，包含表达式显隐、`x-reactions`、`scope` 事件及 `effects` 统一处理规范。
    - `yss-formily-mode-slot-detail`: 新增模式与插槽专项，规范 `mode` 语义、插槽命名法则及 查看态/编辑态 的渲染差异。
    - `yss-formily (Core)`: 重构基础技能，强化导入源约束、Schema 三层结构标准及 `Submit` 提交逻辑。
- **sync-skills-docs**: 优化同步机制，支持从 `SKILL.md` 的 YAML header 中提取 `description` 并自动注入文档顶部，提升 Dumi 文档页的信息丰富度。

---

## v1.1.2

`2026-03-03`

### 📝 Documentation

- **Commit Linting**: 优化 Skill description，添加触发条件和中文关键词示例，提升 AI 自动识别率
- **Changelog Generation**: 优化 Skill description，添加触发条件和中文关键词示例
- **Component Development**: 优化 Skill description，添加触发条件和中文关键词示例
- **Documentation**: 优化 Skill description，添加触发条件和中文关键词示例
- **Release Management**: 优化 Skill description，添加触发条件和中文关键词示例
- **Release Workflow**: 优化 Skill description，添加触发条件和中文关键词示例
- **Microapp Commit**: 优化 Skill description，明确与 Commit Linting 的职责区分

---

## v1.2.0

`2026-02-27`

### ✨ Features

- **yss-formily**: 新增 YFormily 表单开发 Skill，涵盖 Schema 结构规范、动态表单渲染、事件联动机制及查看模式选项配置指南

---

## v1.0.13

`2026-02-06`

### ✨ Features

- **skills-cli**: 新增多 IDE 符号链接支持，运行 `sync:skills` 后自动创建 `.trae/skills` 和 `.cursor/skills` 符号链接，指向 `.agent/skills`
- **skills.config.json**: 新增 `primaryTarget` 和 `symbolicLinks` 配置项，支持配置多 IDE 目标目录
- **yss-skills.js**: 新增 `--no-links` 选项，可跳过符号链接创建
- **use-table-height**: 新增表格高度计算 Hook 专属 Skill，解决 AI 生成代码时解构语法和 `withPagination` 配置遗漏问题
- **use-tree-height**: 新增树组件高度计算 Hook 专属 Skill，包含 `YTREE_SEARCH_HEIGHT` 常量使用规范

### 📝 Documentation

- 符号链接支持跨平台：macOS/Linux 使用符号链接，Windows 自动降级为硬拷贝
- 采用「分层 Skill 架构」，为高频 Hooks 创建独立 Skill，提升业务层 AI 代码生成准确率
- 更新 `skills.config.json`，新增 `hooks` 分类

---

## v1.0.12

`2026-02-04`

### 📝 Documentation

- **Commit Linting**: 新增"验证 Changelog 完整性"检查表，强制逐个 Scope 核对 changelog 条目
- **Changelog Generation**: 补充 `docs/changelog/skills.md` 维护步骤说明


---

## v1.0.11

`2026-02-04`

### 📝 Documentation

- **Commit Linting**: 强化前置 Changelog 检查的强制性措辞，使用 CRITICAL 警告框，明确路径与 changelog 文件的映射关系
- **Microapp Commit**: 更新 Skill，强化中文提交信息要求和详细描述格式

---

## v1.0.10

`2026-02-04`

### ✨ Features

- **Commit Linting**: 新增前置 Changelog 检查步骤，feat/fix 类型变更需确认 changelog 已更新后再生成提交信息

---

## v1.0.9

`2026-02-03`

### ✨ Features

- **Release Workflow**: 新增发版工作流 Skill，整合 changelog-generation 和 commit-linting 流程，定义完整的发版工作流

---

## v1.0.8

`2026-02-03`

### ✨ Features

- **Microapp Commit**: 新增微应用项目提交信息生成 Skill，支持多模块 scope 推断和 Conventional Commits 格式

---

## v1.0.7

`2026-01-30`

### ✨ Features

- **Page Module Development**: 更新 Skill，禁止导入 `@formily/antd*` 等 UI 适配包，强制使用 `YFormily`

---

## v1.0.6

`2026-01-29`

### 📝 Documentation

- **Component Development**: 更新组件开发规范，新增 API 文档同步检查项

---

## v1.0.5

`2026-01-28`

### ✨ Features

- **Changelog Generation**: 新增 commit link 回填验证步骤

---

## v1.0.4

`2026-01-27`

### 🐛 Bug Fixes

- **Page Module Development**: 修复 StandardListPage 示例中布局样式遗漏问题

---

## v1.0.3

`2026-01-26`

### ✨ Features

- **Documentation**: 新增文档编写 Skill，支持组件/Hooks/工具函数文档生成

---

## v1.0.2

`2026-01-25`

### ✨ Features

- **Release Management**: 新增发版管理 Skill

---

## v1.0.1

`2026-01-24`

### 🐛 Bug Fixes

- **Commit Linting**: 修复多文件变更时 scope 推断错误

---

## v1.0.0

`2026-01-23`

### 🎉 Initial Release

- **API Integration**: Orval 生成的 API 客户端使用指南
- **Changelog Generation**: 基于 git 提交记录生成 CHANGELOG
- **Commit Linting**: Conventional Commits 规范提交信息生成
- **Component Development**: Vue 3 组件开发规范
- **Page Module Development**: 业务页面模块开发规范
