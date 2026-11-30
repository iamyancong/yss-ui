---
title: Monorepo 版本管理与发版流程
description: YSS UI 多包独立版本管理、增量变更检测与自动化发版流程说明
toc: content
---

# Monorepo 版本管理与发版流程

YSS UI 采用 **多包独立版本（Independent Versioning）** 与 **增量变更检测** 机制，不再使用 `standard-version` 对所有子包进行统一同步 bump。各可发布包在各自 `packages/<dir>/package.json` 中独立维护语义化版本号，仅在检测到实质变更（或派生联动）时才升级版本并发布。

## 发版包注册表与独立版本

可发布包及发布顺序统一定义在 `scripts/release/release-packages.js`（`PACKAGES` 与 `RELEASE_ORDER`）：

| 包 Key | npm 包名 | 目录 | 独立 Changelog |
| --- | --- | --- | --- |
| `components` | `@yss-ui/components` | `packages/components` | `docs/changelog/components.md` |
| `hooks` | `@yss-ui/hooks` | `packages/hooks` | `docs/changelog/hooks.md` |
| `theme` | `@yss-ui/theme` | `packages/theme` | — |
| `utils` | `@yss-ui/utils` | `packages/utils` | `docs/changelog/utils.md` |
| `create` | `@yss-ui/create` | `packages/create` | `docs/changelog/create.md` |
| `create-yss-app` | `create-yss-app` | `packages/create-yss-app` | `docs/changelog/create.md` |
| `skills-cli` | `@yss-ui/skills-cli` | `packages/skills-cli` | — |
| `skills` | `@yss-ui/skills` | `packages/skills` | `docs/changelog/skills.md` |
| `mcp` | `@yss-ui/mcp` | `packages/mcp` | `docs/changelog/mcp.md` |

联动与首发规则（均在 `scripts/release/release-packages.js` 与 `scripts/release/release-changed.js` 中实现）：

- **别名包版本对齐**：`@yss-ui/create` 变更发版时，`ensureDerivedCreatePublish` 强制跟发 `create-yss-app`，并通过 `syncCreateAliasReleasePlan` / `syncCreateAliasPackage` 将其版本与 `@yss-ui/create` 保持一致。
- **MCP 派生索引跟随**：`@yss-ui/components` 变更发版时，`ensureDerivedMcpPublish` 强制跟发 `@yss-ui/mcp` 以对齐索引版本；其余情况由 `refineMcpPublish` 重建索引并与 `packages/mcp/index.hash` 比对内容哈希，仅在运行时文件或索引内容发生变化时才发布。
- **新包首发**：若包在 npm registry 尚不存在，按当前 `package.json` 版本直接首发（不 bump）；若仅当前版本已发布且对应 changelog 最新版本与之一致，则本批跳过（`resolveFirstReleaseAction`）。

## 增量变更检测与单一 Bump 步长

核心发版脚本为 `scripts/release/release-changed.js`（根目录提供兼容入口 `scripts/release-changed.js`；根 `package.json` 中的 `release:patch` / `release:minor` / `release:major` 均指向该脚本）：

1. **确定对比基线（`resolveBaseRef`）**：优先使用 `--base=<git-ref>`（或 `--since=` / `--base-ref=`）；未传入时通过 `findLastReleaseCommit` 自动定位最近一次 `chore(release):` 发版提交（优先匹配含 `package(s)` 或 `[skip ci]` 且非当前 `HEAD` 的提交），若无历史发版提交则退化为仓库初始提交。
2. **检测变更包（`detectChangedFiles` + `detectChangedPackages`）**：通过 `git diff --name-only <baseRef>...HEAD` 收集变更文件，过滤掉发版提交中仅修改 `package.json` 产生的噪声，仅将命中包目录 `dir` 或额外输入 `extraInputs`（如 `docs/components/`、`packages/skills/`、`scripts/skills/export-skills-sh.mjs` 等）的包纳入本次发版计划。
3. **单一 Bump 步长**：每次运行命令或触发工作流时，只选择一个统一的升级步长（`patch` / `minor` / `major`），应用到本次所有待发布（且非首发）的变更包；未命中变更的包保持原版本不变。

## 发版门禁与 Changelog 要求

### 1. G1 Bump 门禁（`scripts/release/release-bump-gate.js`）

在生成版本计划前，`release-changed.js` 会针对每个待发包分别调用 `checkReleaseBumpGate` 计算最低要求的 Semver 级别：

- **Conventional Commits 检查**：
  - 提交标题含 `feat`（如 `feat(components): ...`）→ 至少要求 `minor`。
  - 提交标题含 `!:` 或正文含 `BREAKING CHANGE:` → 要求 `major`（`0.x` 版本按 `minor` 宽松处理）。
- **敏感行为文件白名单**：若变更命中 `scripts/release/release-behavior-allowlist.json` 中列出的敏感文件（如 `ActionButton.vue`、`ActionColumn.vue`、`useSafeData.ts`、`actionRetry.ts`、`packages/hooks/src/*/index.ts`），或命中任意 `*contract.test.[jt]sx?` 行为契约测试文件 → 至少要求 `minor`。
- **API 契约快照变化**：若 `api-snapshot/` 发生变动（`components` 对应除 `api-snapshot/hooks.json` 外的快照文件，`hooks` 对应 `api-snapshot/hooks.json`）→ 至少要求 `minor`。

当传入的 `bump` 低于门禁计算出的 `requiredBump` 时，脚本会拦截并退出；如确需以更低步长发布，必须显式提供 `--override-reason="说明原因"` 或设置 `RELEASE_OVERRIDE_REASON` 环境变量（在 GitHub Actions 中对应 `override_reason` 表单输入）。

### 2. Changelog 与运行时制品校验

- **目标版本 Changelog 校验（`validateReleaseChangelogs`）**：所有在 `PACKAGES` 中配置了 `changelog` 字段的待发包，必须在对应的 `docs/changelog/<pkg>.md` 中提前补齐 `## v<targetVersion>` 标题块，否则校验失败并终止发版。若涉及敏感行为调整或非向前兼容改动，需按 `CONTRIBUTING.md` 补充 `### ⚠️ 行为变化与升级说明` 小节。
  - 特例：当 `@yss-ui/mcp` 仅因索引同步而无运行时改动时，`ensureMcpIndexChangelog` 会自动在 `docs/changelog/mcp.md` 插入目标版本的索引同步记录。
- **组件包第三方制品校验（`validateComponentRegistryArtifacts`）**：当 `@yss-ui/components` 进入发版计划时，自动运行 `pnpm check:registry-artifacts`（`scripts/quality/check-registry-artifacts.mjs`），确保精确锁定的依赖及 tarball 可正常访问。

## Dry-Run 预览与实际发版流程

### 本地 Dry-Run 预览

提交前或发版前，可通过 `--dry`（或 `--dry-run`）只做变更检测、门禁评估与版本预览，不写入文件、不构建也不发布：

```bash
# 预览 patch 级别发版（与根 package.json / AGENTS.md 推荐命令一致）
node scripts/release-changed.js patch --dry

# 或直接调用 scripts/release/ 下的实现脚本，支持 minor / major、--base 与 --override-reason
node scripts/release/release-changed.js minor --dry --base=<git-ref>
```

（注：仓库亦保留了 `pnpm release:smart:patch|minor|major` 指向 `scripts/release/release-smart.js` 作为本地辅助脚本，基于最近 git tag 检测变更并调用 `standard-version`；正式 CI 发版以 `scripts/release/release-changed.js` 为准。）

### GitHub Actions 自动化发版（`.github/workflows/release.yml`）

正式发版通过 GitHub Actions 工作流 **Release Packages to npm**（`workflow_dispatch`）手动触发，参数包括 `bump`（`patch` / `minor` / `major`）、`dry_run`（预览开关）与 `override_reason`：

1. **前置 CI 状态校验（`scripts/release/verify-ci-status.mjs`）**：轮询等待并确认当前 commit 的 `CI / CD Pipeline` 已成功完成；若 commit 含 `[skip ci]` 或 CI 未通过则直接拦截。
2. **快速预检**：运行 `node scripts/quality/check-registry-artifacts.mjs` 与 `node scripts/release/release-changed.js "<bump>" --dry`。
3. **版本更新、构建与 npm 发布（`scripts/release/release-changed.js`）**：
   - 将新版本号写入各变更包的 `package.json`（先统一写入版本号，避免派生包读取旧版本）；
   - 按 `RELEASE_ORDER` 依次构建（`pnpm --filter <name> run build`，发布 `@yss-ui/mcp` 前会重建并校验 `packages/mcp/data/index.json`）并执行 `pnpm --filter <name> publish --no-git-checks --registry=https://registry.npmjs.org/`；
   - 发布 `@yss-ui/mcp` 后将内容哈希写入 `packages/mcp/index.hash`，并生成 `scripts/.release-summary.json` 及首页发版数据（`scripts/docs/generate-home-releases.js`）。
4. **提交、推送、打 Tag 与创建 GitHub Release（`scripts/release/ci-post-release.js`）**：
   - 暂存 `packages/*/package.json`、`packages/mcp/index.hash`、`docs/changelog/mcp.md` 与 `.dumi/theme/slots/Features/generated-releases.json`；
   - 生成发版提交并推送到目标分支，提交信息格式为：
     ```text
     chore(release): <level> N package(s) [skip ci]

     - <pkgName>: <oldVersion> -> <newVersion>
     ```
   - 为本次发布的每个包创建并推送 `<shortName>@<newVersion>` Git Tag（`shortName` 为去掉 `@yss-ui/` 前缀后的包名）。（`scripts/release/ci-release.sh` 也遵循相同的 `chore(release): <level> N package(s) [skip ci]` 提交格式。）
   - Tag 推送成功后自动为对应包创建 GitHub Release，内容截取自对应包更新日志的当期版本小节并附带 npm 链接（无 changelog 或未匹配到小节时回退为「详见 npm 页面」加链接）；可用 `YSS_RELEASE_SKIP_GH_RELEASE=1` 跳过。
5. **发布后验证与镜像同步**：
   - `scripts/release/verify-published-release.mjs` 从 npm registry 拉取并校验已发布的 `@yss-ui/mcp` tarball；
   - `scripts/release/sync-npmmirror.mjs` 读取 `scripts/.release-summary.json`，逐包向 `https://registry-direct.npmmirror.com/-/package/<name>/syncs` 发起 `PUT` 请求触发 npmmirror 同步（该步骤允许失败不阻断流程；本地也可运行 `pnpm sync:npmmirror`）；
   - 如配置 `WECOM_WEBHOOK_KEY` 则调用 `scripts/release/wecom-notify.js` 发送通知；若本批包含 `@yss-ui/skills`，自动触发 `.github/workflows/export-skills-sh.yml`。
