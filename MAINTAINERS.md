# Maintainers — 维护者与项目治理

本文件说明 YSS UI 的**真实**维护者身份、职责与治理方式。内容以可验证的仓库记录（GitHub `iamyancong/yss-ui`、贡献者 API、Issues / PR / Releases、CI 工作流与发版脚本）为依据，不虚构维护团队成员、不夸大社区规模。

## 维护者身份

- **主要维护者**：[@iamyancong](https://github.com/iamyancong)，GitHub 仓库 `iamyancong/yss-ui` 所有者，也是贡献者记录中提交量最高的账户。
- 项目为**个人开发者维护的开源项目**，不设虚构的维护团队、委员会或企业背书。
- GitHub `/contributors` 记录（采集 2026-12-14）：`iamyancong` 168 次、`github-actions[bot]` 51 次、`dependabot[bot]` 6 次、`cursoragent` 2 次。**自动化 Bot 的提交不计为社区贡献者提交**；本文件不宣称独立贡献者数量。
- 行为准则与参与规范见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)、[CONTRIBUTING.md](CONTRIBUTING.md)。

## 治理方式

| 环节 | 实际做法 | 可验证入口 |
| --- | --- | --- |
| 需求与缺陷 | GitHub Issues 分类、模板化收集 | [Issues](https://github.com/iamyancong/yss-ui/issues) · [.github/ISSUE_TEMPLATE/](.github/ISSUE_TEMPLATE/) |
| 代码评审 | PR 模板 + Conventional Commits + Husky/Commitlint | [.github/pull_request_template.md](.github/pull_request_template.md) · [.commitlintrc.js](.commitlintrc.js) |
| 质量门禁 | `pnpm quality` 与 CI 并行门禁 | [.github/workflows/ci.yml](.github/workflows/ci.yml) |
| 发版决策 | 维护者通过 `workflow_dispatch` 触发，支持 `dry_run` | [.github/workflows/release.yml](.github/workflows/release.yml) |
| 安全 | GitHub 私密漏洞报告，3 个工作日内确认 | [SECURITY.md](SECURITY.md) |
| 路线图 | 公开 Issue 跟踪，按 Released / In Progress / Planned / Research 分类 | [ROADMAP.md](ROADMAP.md) |

## 真实维护工作

1. **Issue Triage** — 按包、版本、复现步骤模板分类；`good first issue` / `help wanted` 只用于确实适合外部贡献者的真实任务（见 [CONTRIBUTING.md](CONTRIBUTING.md#good-first-issues)）。
2. **Pull Request Review** — 变更类型、行为变化说明、后续项追踪、API 快照、Skills 一致性、`pnpm quality` 全绿。
3. **Regression Testing** — Vitest 单测/组件测试、消费端 tarball 集成测试、Node 测试套件、浏览器复现；覆盖率矩阵见 [测试覆盖矩阵](docs/guide/test-coverage.md)。
4. **API Compatibility** — `api-snapshot/` 保存 Props / Emits / Slots / Exposed 与 Hooks 签名基准，`pnpm check:api-snapshot` 纳入 CI；有意变更需 `--update` 并在 PR 说明兼容性影响。
5. **Dependency Maintenance** — Dependabot 跟踪依赖更新（[.github/dependabot.yml](.github/dependabot.yml)），pnpm overrides 与 patchedDependencies 在根 `package.json` 中集中管理。
6. **Security Maintenance** — `scripts/skills/verify-no-secrets.py` 敏感信息扫描、Skills 安全扫描、依赖漏洞评估与私密报告流程。
7. **Release Automation** — `scripts/release-changed.js` 检测改动子包、按语义化版本独立升版、更新各包 changelog，发布后 `verify-published-release.mjs` 复核 registry 元数据与 MCP tarball，并触发 npmmirror 同步。
8. **Documentation Synchronization** — `pnpm docs:prepare` / `pnpm validate:docs` / `pnpm build:docs:check`；`packages/skills/*` 为 Skills 单一事实源，修改后必须 `pnpm sync:skills-docs` 与 `pnpm validate:skills`，并补 `docs/changelog/skills.md`。
9. **MCP Index Synchronization** — `pnpm mcp:index` 由文档站同源数据重建 `data/index.json`；凡发布 `@yss-ui/components`，流水线强制跟发 `@yss-ui/mcp`，并从 registry tarball 复核 `componentsVersion` 与当批组件版本一致。
10. **Agent Skills Evaluation** — `pnpm eval:skills` 触发率评测、`pnpm validate:skills` 结构/一致性/安全扫描、`pnpm check:ai-rules` 保证 `AGENTS.md` 自动生成块与源文件对齐。

## 可验证链路：Issue → 修复 → 回归测试 → Release

以下案例均取自**已关闭 Issue** 与真实 commit / 测试 / release tag，可用 `git log`、`git tag` 与 changelog 复核。

### 案例 A：Issue #60 — skills-cli 整目录忽略导致团队配置丢失

| 环节 | 证据 |
| --- | --- |
| Issue | [#60](https://github.com/iamyancong/yss-ui/issues/60) `[bug] skills-cli 1.1.1 ensureGitIgnore 整目录忽略 .cursor/ .claude/ .trae/ .agent/`（2026-10-28 关闭） |
| 修复 Commit | `ecaecd3 fix(skills): 收窄 .gitignore 忽略范围为 IDE skills 软链接 (#60)` |
| 回归测试 | `packages/skills-cli/lib/sync.test.js`：`ensureGitIgnore 覆盖判断`、`ensurePrettierIgnore 自动为项目创建或补齐 .prettierignore 规则且保证幂等`、`normalizeIgnoreEntries 规范化 symbolicLinks 并拒绝越界或通配路径` 等用例；纳入 `pnpm test:skills-sync` / `pnpm test:node` |
| Changelog | `docs/changelog/skills.md` v1.10.4 逐条记录 (#60) 的忽略范围、CRLF 保留、重复标记块与 README 清理命令修正 |
| Release | `skills-cli@1.2.2`（2026-11-30，[Releases](https://github.com/iamyancong/yss-ui/releases)） |

### 案例 B：Issue #38 — 行身份保持与敏感行为契约

| 环节 | 证据 |
| --- | --- |
| Issue | [#38](https://github.com/iamyancong/yss-ui/issues/38) `[bug] useSafeData 在行缺字段时每次刷新都克隆行对象`（2026-10-12 关闭） |
| 修复 Commit | `95234bb fix(components): 缺字段刷新保持行身份与非纯对象副本复用 (#38)` |
| 回归测试 | `packages/components/src/table/` 下 `useSafeData.test.ts`、`safe-data.component.test.ts`、`action-column.component.test.ts` 等；`scripts/release-behavior-allowlist.json` 将 `useSafeData.ts` 列为敏感行为文件，要求行为契约测试 |
| Changelog | `docs/changelog/components.md` v1.7.7 含 `### ⚠️ 行为变化与升级说明` 小节（按仓库规范为非向前兼容/行为调整补录） |
| Release | `components@1.7.7` tag 存在；后续版本持续纳入覆盖率矩阵 |

### 案例 C：Issue #29 — MCP 索引与组件发版同步

| 环节 | 证据 |
| --- | --- |
| Issue | [#29](https://github.com/iamyancong/yss-ui/issues/29) `[docs/mcp] components@1.7.2 独发后 MCP@0.3.2 索引仍停留在 1.7.1`（2026-09-18 关闭） |
| 修复 Commit | `ebeff68 fix(release): components 独发强制派生跟发 mcp 并加固发布后校验门禁 (#29)` |
| 回归测试 | `scripts/release/release-packages.test.js`、`scripts/release/verify-published-release.test.mjs`、`scripts/release/ci-post-release.test.js` |
| Changelog | `docs/changelog/mcp.md` v0.3.3「索引同步与门禁加固」 |
| Release | `mcp@0.3.3`（2026-09-18） |

上述链路复用现有 CI、覆盖率与发版体系，不额外建设维护平台。

## 当前待解决问题（准确状态）

采集 2026-12-14，以下 Issue **均为 open**，不存在为展示成果而提前关闭的情况：

| Issue | 标题 | 状态 |
| --- | --- | --- |
| [#97](https://github.com/iamyancong/yss-ui/issues/97) | `[Bug] YCron 回显 Cron 表达式时丢失指定日期或星期条件` | open，`bug` |
| [#99](https://github.com/iamyancong/yss-ui/issues/99) | `[Bug] YTable 1.13.1 未配置 rowConfig.keyField 时 selectedRowKeys 兜底主键由 id 变为 _X_ROW_KEY（静默行为变更）` | open，`bug` |
| [#89](https://github.com/iamyancong/yss-ui/issues/89) | `[Roadmap] YSS UI × 雨燕 Agentic 前端体系演进总纲（M0~M3）` | open，`enhancement` |
| [#93](https://github.com/iamyancong/yss-ui/issues/93) | `[M1-3] 企业级 AI 物料族` | open，`enhancement` |
| [#94](https://github.com/iamyancong/yss-ui/issues/94) | `[M2-1] YSS SkillForge` | open，`enhancement`,`test` |
| [#95](https://github.com/iamyancong/yss-ui/issues/95) | `[M2-2] 开源 Vue 3 Agentic 生态套件` | open，`enhancement` |

维护者按 Issue Triage → 复现与回归测试 → 修复 → `pnpm quality` → 发版门禁的路径处理；未修复项保持 open 并在 [ROADMAP.md](ROADMAP.md) 中标注真实状态。
