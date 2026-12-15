<p align="center">
  <img src="https://gw.alipayobjects.com/zos/bmw-prod/d3e3eb39-1cd7-4aa5-827c-877deced6b7e/lalxt4g3_w256_h256.png" width="100" alt="YSS UI Logo" />
</p>

<h1 align="center">YSS UI</h1>

<p align="center">
  <b>AI-Native Frontend Infrastructure for Vue 3</b>
</p>

<p align="center">
  Enterprise UI Components, MCP Server, Agent Skills<br />
  and Developer Tooling for AI-Assisted Development.
</p>

<p align="center">
  <b>English</b> | <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/iamyancong/yss-ui/actions/workflows/ci.yml">
    <img src="https://github.com/iamyancong/yss-ui/actions/workflows/ci.yml/badge.svg" alt="CI / CD Pipeline" />
  </a>
  <a href="https://iamyancong.github.io/yss-ui">
    <img src="https://img.shields.io/badge/docs-GitHub%20Pages-blue.svg" alt="GitHub Pages Docs" />
  </a>
  <a href="https://github.com/iamyancong/yss-ui/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/iamyancong/yss-ui" alt="MIT License" />
  </a>
  <a href="https://www.npmjs.com/package/@yss-ui/components">
    <img src="https://img.shields.io/npm/v/@yss-ui/components?label=%40yss-ui%2Fcomponents" alt="npm Version" />
  </a>
  <a href="https://www.npmjs.com/package/@yss-ui/components">
    <img src="https://img.shields.io/npm/dm/@yss-ui/components?label=components%20downloads" alt="Components Downloads" />
  </a>
  <a href="https://www.npmjs.com/package/@yss-ui/mcp">
    <img src="https://img.shields.io/npm/v/@yss-ui/mcp?label=%40yss-ui%2Fmcp" alt="MCP Version" />
  </a>
  <a href="https://www.npmjs.com/package/@yss-ui/mcp">
    <img src="https://img.shields.io/npm/dm/@yss-ui/mcp?label=MCP%20downloads" alt="MCP Downloads" />
  </a>
  <a href="https://nodejs.org">
    <img src="https://img.shields.io/badge/node-%3E%3D22.10.0-brightgreen.svg" alt="Node.js Requirement" />
  </a>
  <a href="https://pnpm.io">
    <img src="https://img.shields.io/badge/pnpm-%3E%3D8.6.0-orange.svg" alt="pnpm Requirement" />
  </a>
  <a href="https://github.com/iamyancong/yss-ui/pulls">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs Welcome" />
  </a>
</p>

<p align="center">
  <a href="https://iamyancong.github.io/yss-ui">📖 Documentation</a> •
  <a href="#2-why-yss-ui">✨ Why YSS UI</a> •
  <a href="#4-architecture">📦 Architecture</a> •
  <a href="#5-quick-start">🚀 Quick Start</a> •
  <a href="#7-mcp-server">🤖 MCP Server</a> •
  <a href="#9-openai-codex-integration">🧩 Codex</a> •
  <a href="#11-open-source-impact">🌍 Impact</a> •
  <a href="#14-roadmap">🗺️ Roadmap</a>
</p>

---

## 1. Project Overview

YSS UI is a Vue 3 component library and developer toolchain for enterprise admin / mid-office applications, built on top of **Ant Design Vue 4** and **VXE-Table 4.19+**. It is maintained as a pnpm monorepo and published as independently versioned npm packages under the `@yss-ui` scope.

What makes it different is that the library ships its **own documentation index as machine-readable data**. Alongside the components, the project publishes:

- `@yss-ui/mcp` — a local, read-only [Model Context Protocol](https://modelcontextprotocol.io) server that lets a coding agent query real component APIs, official Demo source, code-generation rules and Skills;
- `@yss-ui/skills` + `@yss-ui/skills-cli` — development conventions ("Agent Skills") that can be synced into a project or an AI IDE;
- `llms.txt` / `llms-full.txt` — a static full-document context export for tools without MCP support.

The project positioning is **"AI-Native Frontend Infrastructure for Vue 3"** (Chinese: 面向 AI Agent 的 Vue 3 企业级前端研发基础设施). In practice this means: the same source of truth that renders the documentation site is indexed and shipped to AI agents, so an agent can check a prop name instead of guessing it.

- Repository: <https://github.com/iamyancong/yss-ui>
- Documentation site: <https://iamyancong.github.io/yss-ui/>
- License: MIT
- Maintainer: [@iamyancong](https://github.com/iamyancong) (see [MAINTAINERS.md](MAINTAINERS.md))

## 2. Why YSS UI

Enterprise Vue 3 admin work has a few recurring, concrete problems:

| Problem | How YSS UI addresses it |
| --- | --- |
| Large tables need virtual scrolling, server-side pagination, row drag, inline editing and column persistence | `YTable` / `YEditTable` wrap `vxe-table 4.19+` with `virtualXConfig` / `virtualYConfig`, `cellConfig.height` and standardized action columns |
| Complex forms need JSON-Schema-driven fields, async linkage and add / edit / view modes | `YFormily` integrates `@formily/vue 2.x` + `@formily/antdv` with `x-reactions`, mode 0/1/2 and responsive grid layout |
| Nested admin layouts produce double scrollbars, height collapse and viewport jitter | `@yss-ui/hooks` provides `useTableHeight`, `useTreeHeight`, `useFullscreen`, `useLoading`, `usePollingTask`, `useUrlState` |
| AI coding agents invent prop names, slots and components that do not exist | The MCP server exposes 11 read-only tools backed by an offline index; `get_component_schema`, `get_component_docs`, `get_demo` and `get_codegen_rules` give the agent verifiable data |
| Team conventions are scattered across wikis and IDE configs | `@yss-ui/skills-cli` syncs 40+ `SKILL.md` convention files into `.agents/skills/` and IDE-compatible directories |
| Heavy engines (Monaco, ECharts, Univer) inflate the initial bundle | Official optional subpaths (`./table`, `./formily`, `./monaco`, `./echarts`, `./sheet`, …) plus an official Vite plugin that loads styles per component |

We do **not** claim that any tool eliminates model hallucination. The MCP index reduces guesswork by making the real API, Demo source and hard rules available at generation time; correctness still depends on the agent actually calling the tools and on the project's own tests.

## 3. Core Features

- **Table & inline editing** — `YTable`, `YEditTable`, virtual scrolling, server-side paging, row drag sorting, cell validation, linked dropdown options, persisted column settings.
- **Schema forms** — `YFormily`, `YssFormily` (legacy alias), JSON Schema, field-level async reactions, add / edit / view tri-state, adaptive grid.
- **Layout hooks** — six composables in `@yss-ui/hooks`.
- **Design tokens** — `@yss-ui/theme` exports static `colors`, `spacing` and `typography` tokens. Dark-mode switching relies on Ant Design Vue `ConfigProvider` on the application side; the library does not ship an independent dark theme or CSS-variable mapping.
- **AI integration surface** — MCP server (11 tools), Agent Skills, `llms.txt` / `llms-full.txt`, and an official Vite plugin with a machine-readable `consumption.json` contract.
- **Engineering baseline** — TypeScript strict mode, pnpm workspaces, Vitest unit/component tests, API snapshot gate, automated multi-package releases and GitHub Actions CI.

## 4. Architecture

```
Developer / AI Agent
   │
   ├── yss-ui MCP Server (stdio, offline index) ── 11 read-only tools
   │        data/index.json ← docs/**/*.md + official Demos + packages/skills/*/SKILL.md + rules/
   │
   ├── Agent Skills (synced into project / IDE) ── .agents/skills/, .cursor/skills/, ...
   │
   └── llms.txt / llms-full.txt (static context fallback)
                │
                ▼
   @yss-ui/components (Vue 3 SFC + official Vite plugin)
        ├── @yss-ui/hooks      ├── @yss-ui/utils      ├── @yss-ui/theme
        └── optional subpaths: /table /formily /monaco /echarts /sheet /file-preview
```

The monorepo is defined by `pnpm-workspace.yaml` (`packages/*` and `playground`). Each package has its own version and changelog under `docs/changelog/`. The MCP index is rebuilt from the documentation site sources at release time (`pnpm mcp:index`), and the release pipeline forces `@yss-ui/mcp` to ship whenever `@yss-ui/components` is published so the shipped index matches that release batch.

**Skills single source of truth:** `packages/skills/*` is the only source; `docs/skills/*` and IDE directories are derived copies or links. Changes there require `pnpm sync:skills-docs` and `pnpm validate:skills`.

## 5. Quick Start

### Requirements

- Node.js `>= 22.10.0`
- pnpm `>= 8.6.0` (repo pins `pnpm@8.10.0`)

### Use in a Vue 3 project

```bash
pnpm add @yss-ui/components
# Only if you directly use these APIs:
pnpm add @yss-ui/hooks @yss-ui/utils @yss-ui/theme
```

Default consumption is a single package, named imports from the root entry and local component registration (no global `app.use(YSSUI)`):

```vue
<script setup lang="ts">
import { YButton, YTable, YFormily } from '@yss-ui/components';
</script>

<template>
  <YButton>Confirm</YButton>
</template>
```

Since `1.7.0`, the official Vite plugin ships in the same package (fully validated on **Vite 6**; Vite 5 is only verified at package-manager resolution level):

```ts
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { yssUi } from '@yss-ui/components/vite';

export default defineConfig({ plugins: [vue(), yssUi()] });
```

The plugin selects component entry points by syntax node and loads styles per component. Legacy projects can keep their existing full-CSS import and compatibility config. The authoritative machine-readable contract is `@yss-ui/components/consumption.json`, queryable through MCP `get_consumption_contract({ componentsVersion: "1.13.1" })`.

Optional public subpaths: `@yss-ui/components/table`, `/formily`, `/monaco`, `/echarts`, `/sheet`, `/file-preview`, `/lite`, `/locale`, `/vite`. These are entry points of the same package, not separate installs; `optionalDependencies` are still installed by default.

### Work on the repository

```bash
git clone https://github.com/iamyancong/yss-ui.git
cd yss-ui
pnpm install
pnpm dev          # Dumi docs dev server on http://localhost:8000
pnpm quality      # full local quality gate
```

## 6. Package Ecosystem

All packages below are publicly published on npm (verified 2026-12-14). Versions are the current `latest` dist-tags.

| Package | Version | Purpose |
| --- | --- | --- |
| `@yss-ui/components` | 1.13.1 | Core components: YTable, YFormily, YEditTable, YTree, YButton, YCard, YMonaco, YSheet, YEcharts, YFilePreview, YConditionBuilder, YFileImport, YCron, YMonthCalendar, YSplitPane, YConfigProvider |
| `@yss-ui/hooks` | 1.3.0 | Composition API hooks |
| `@yss-ui/utils` | 1.0.7 | Formatting, date, tree, Blob download (`handleBlobResponse`, `downloadBlob`) |
| `@yss-ui/theme` | 1.0.4 | Static design tokens (`colors`, `spacing`, `typography`) |
| `@yss-ui/mcp` | 0.16.2 | Offline documentation MCP server + one-command installer |
| `@yss-ui/skills` | 1.15.0 | Agent Skills convention sources |
| `@yss-ui/skills-cli` | 1.2.2 | `yss-skills sync` CLI |
| `@yss-ui/create` / `create-yss-app` | 1.4.2 | Micro-frontend app scaffolding CLI |

The published `./vite`, `/table`, `/formily` etc. entries are declared in `exports`; `consumption.json` describes the verified consumption contract for agents and tooling.

## 7. MCP Server

`@yss-ui/mcp` is a **read-only, zero-network, deterministic** stdio MCP server. Its index is bundled in the npm package, so a business project queries an offline snapshot rather than the repository working tree.

```bash
npx -y @yss-ui/mcp install                 # interactive target picker
npx -y @yss-ui/mcp install cursor codex    # direct targets
npx -y @yss-ui/mcp install cursor --global # global scope (where supported)
```

The installer supports 12 targets (Cursor, Codex, Claude Code, Antigravity, Trae, Qoder, Kiro, Windsurf, VS Code Copilot, Cline, Gemini CLI, GitHub Copilot CLI). It only adds or updates the `yss-ui` entry and is safe to re-run; if a target config is corrupt it skips the file and prints a manual snippet. Codex uses TOML (`~/.codex/config.toml`), while the JSON targets use `mcpServers` (VS Code uses `servers`).

Manual JSON configuration for most IDEs:

```json
{
  "mcpServers": {
    "yss-ui": { "command": "npx", "args": ["-y", "@yss-ui/mcp"] }
  }
}
```

**11 tools** (names and parameters are the shipped implementation, not illustrative):

| Tool | Parameters |
| --- | --- |
| `list_components` | `format?: "markdown" \| "toon"` |
| `get_component_docs` | `name` (required), `section?: "api" \| "full"` |
| `get_component_schema` | `name` (required), `detail?: "core" \| "all"`, `format?` |
| `get_demo` | `component` (required), `demo?` |
| `get_codegen_rules` | — |
| `get_consumption_contract` | `componentsVersion?` |
| `search_docs` | `query` (required), `limit?` (default 5, max 20) |
| `list_skills` | `format?` |
| `get_skill` | `name` (required), `include?: ("references" \| "scripts")[]`, `file?` |
| `get_test_coverage` | `component?`, `format?` |
| `preview_yss_schema` | `type?`, `title?`, `mode?`, `schema?`, `initialValues?`, `columns?`, `actionConfig?`, `pagination?`, `dataSource?` |

The shipped index (`@yss-ui/mcp@0.16.2`, generated 2026-12-08) contains 27 component/hook/util entries, 179 official Demos, 17 component Schemas and 43 Skills; its `componentsVersion` is `1.13.0`. The index is tied to a **release batch**, not to the exact patch version of `@yss-ui/components` — use `get_consumption_contract({ componentsVersion })` to verify the version actually installed in the target project rather than assuming capabilities.

Verification: ask the agent to call `list_components` on the `yss-ui` server. A real tool call returns a component inventory and index version; a prose-only answer means the model answered from memory.

Full guide: [MCP Server 查询](docs/guide/mcp.md) (Chinese), [Codex Integration](docs/guide/codex-integration.md).

## 8. Agent Skills

`@yss-ui/skills` contains 40+ `SKILL.md` convention files, each with trigger conditions, hard constraints, standard code skeletons, delivery checklists and fallbacks. `@yss-ui/skills-cli` installs them:

```bash
npx -y @yss-ui/skills-cli sync
```

The sync writes the primary directory `.agents/skills/` (the Agent Skills standard location), updates `.cursorrules` and `.agents/rules/yss-ai-skills.md` with the routing rules, and creates per-skill symlinks into `.agent/skills`, `.cursor/skills`, `.trae/skills`, `.claude/skills` for compatibility (copy fallback on Windows). It does not delete third-party skills. Options: `--force`, `--all`, `--local`, `--global`, `--global-only`, `--no-links`.

Skills with local execution scripts (for example `yss-create-microapp`) require a local install; the MCP `get_skill` tool explicitly warns about this and forbids writing replacement scripts. The full hard rules are hosted by MCP `get_codegen_rules`, generated from `packages/skills/rules/`.

Repository maintenance commands: `pnpm sync:skills` (from local source), `pnpm sync:skills:ides` (user-level IDE dirs), `pnpm validate:skills` (structure, trigger evaluation, security scan), `pnpm build:ai-rules` (regenerates `.cursorrules` and the protected `AGENTS.md` block).

## 9. OpenAI Codex Integration

Codex CLI, the Codex IDE extension and the ChatGPT desktop app support MCP servers and share `config.toml` configuration. By default this is `~/.codex/config.toml`; project-scoped `.codex/config.toml` is loaded **only for trusted projects**. Codex uses TOML `[mcp_servers.<name>]` tables — **not** the `mcpServers` JSON format used by other IDEs.

```bash
npx -y @yss-ui/mcp install codex
codex mcp list
```

```toml
# ~/.codex/config.toml
[mcp_servers.yss-ui]
command = "npx"
args = ["-y", "@yss-ui/mcp"]
```

Equivalent CLI form: `codex mcp add yss-ui -- npx -y @yss-ui/mcp`. Inside a Codex session, `/mcp` lists connected servers and tools. For skills and rules, run `npx -y @yss-ui/skills-cli sync` and keep `AGENTS.md` in the project root. The installer only replaces the `yss-ui` key lines and preserves other servers, comments and blank lines.

See the dedicated [Codex Integration Guide](docs/guide/codex-integration.md) for scope, verification, troubleshooting, version compatibility and a reproducible component-generation workflow. A fully reproducible minimal project is in [examples/codex-quickstart/](examples/codex-quickstart/).

## 10. Testing and Quality

The local gate is `pnpm quality`, which runs lint, Stylelint, `vue-tsc --noEmit`, Vitest coverage, Node test suites, package-consumer integration tests, consumption matrix, API snapshot check, Skills validation, docs validation, docs build check and the AGENTS.md size check.

Other useful commands:

```bash
pnpm test:unit            # Vitest unit/component tests
pnpm test:coverage        # coverage report
pnpm test:mcp             # MCP tool + installer tests
pnpm test:package-consumer# built-tarball consumer simulation
pnpm check:api-snapshot   # Props/Emits/Slots/Exposed baseline in api-snapshot/
pnpm validate:docs        # documentation contract validation
pnpm build:docs:check     # documentation site build check
node scripts/release-changed.js patch --dry   # pre-submit release dry run
```

The published [test coverage matrix](docs/guide/test-coverage.md) reports a repository-wide **81.56% lines / 76.17% branches / 72.51% functions / 81.56% statements** at the time of its last generation, and also lists low-coverage modules honestly (e.g. `theme/colors` 0%, `utils/getUrlData` 10%). CI runs the same checks on every push and PR to `main` and deploys the documentation site to GitHub Pages on success.

`api-snapshot/` holds baseline JSON for all exported component Props / Emits / Slots / Exposed and hook type signatures; deliberate API changes require regenerating the snapshot with `pnpm check:api-snapshot -- --update` plus a PR explanation.

## 11. Open Source Impact

All impact figures are verifiable public data. See [Open Source Impact](docs/guide/open-source-impact.md) for sources, time ranges and collection timestamps.

npm download counts (official `api.npmjs.org`, period `2026-11-14` → `2026-12-13`, collected `2026-12-14`):

| Package | Last 30 days | Last 7 days |
| --- | --- | --- |
| `@yss-ui/components` | 1,765 | 467 |
| `@yss-ui/hooks` | 603 | 87 |
| `@yss-ui/utils` | 412 | 70 |
| `@yss-ui/theme` | 393 | 63 |
| `@yss-ui/mcp` | 3,375 | 943 |
| `@yss-ui/skills` | 1,840 | 140 |
| `@yss-ui/skills-cli` | 819 | 74 |

**Download counts are not unique users**: they include CI installs, repeated installs and mirror traffic, and must not be summed into a "user count". At collection time the GitHub repository had 2 stars, 0 forks, 18 open issues (including PRs), 17 published GitHub Releases, and 431 recorded Actions runs. Contributor records are dominated by the maintainer plus `github-actions[bot]` and `dependabot[bot]`; bot commits are not community contributions. No user counts, enterprise adoption figures or independent-contributor numbers are claimed.

Dynamic badges and verifiable links are preferred over a bespoke statistics platform.

## 12. Real-world Integrations

- **Yuyan** (<https://github.com/iamyancong/yuyan>) — an open-source cross-platform desktop application developed by the **same maintainer** as YSS UI (not an independent third-party adopter). Its default branch `feat/github-actions-build` declares `@yss-ui/components ^1.13.1`, `@yss-ui/hooks ^1.2.1`, `@yss-ui/utils ^1.0.6` in `package.json`, and `vite.config.ts` splits `@yss-ui/components` into a `vendor-yss-ui` chunk with a dedicated Monaco isolation plugin. See [Ecosystem](docs/guide/ecosystem.md).
- **Public npm consumers** — all seven `@yss-ui` packages are published on the public npm registry; download statistics and release tags above are the verifiable evidence of public consumption.
- **AI tooling ecosystem** — the MCP installer targets 12 AI tools, Skills are additionally distributed via `skills.sh` (`iamyancong/yss-ui-skills`), and `llms.txt` is served from the documentation site.

We do not publish customer names, internal project screenshots, private service addresses or enterprise adoption claims. Community usage reports are welcome via a voluntary [community showcase](docs/guide/ecosystem.md) entry.

## 13. Maintainer Workflows

Real, verifiable maintenance work includes issue triage, PR review, regression testing, API compatibility, dependency maintenance, security maintenance, release automation, documentation synchronization, MCP index synchronization and Agent Skills evaluation. See [MAINTAINERS.md](MAINTAINERS.md) for the traceable `Issue → fix commit / PR → regression test → Release` chains built from closed issues and published release tags.

Representative example: Issue [#60](https://github.com/iamyancong/yss-ui/issues/60) (skills-cli `ensureGitIgnore` ignored entire `.cursor/` / `.claude/` directories) was fixed in `@yss-ui/skills-cli@1.2.2`, with a regression test in `packages/skills-cli/lib/sync.test.js`, and released as tag `skills-cli@1.2.2`. Currently open issues include [#97](https://github.com/iamyancong/yss-ui/issues/97) (YCron expression echo) and [#99](https://github.com/iamyancong/yss-ui/issues/99) (YTable `selectedRowKeys` fallback key behaviour) — both are **open**, not resolved.

Automated releases are driven by `.github/workflows/release.yml`: `pnpm quality` → `scripts/release-changed.js` detects changed packages → version bump and per-package changelog → npm publish → Git tag and commit → post-release registry/tarball verification and npmmirror sync.

## 14. Roadmap

[ROADMAP.md](ROADMAP.md) classifies work into **Released / In Progress / Planned / Research**, each item linked to a real GitHub Issue, PR or Release. Highlights from the tracking issues:

- [#89](https://github.com/iamyancong/yss-ui/issues/89) — Agentic frontend architecture evolution master plan (open)
- [#93](https://github.com/iamyancong/yss-ui/issues/93) — enterprise AI component family (open)
- [#94](https://github.com/iamyancong/yss-ui/issues/94) — SkillForge evaluation sandbox (open)
- [#95](https://github.com/iamyancong/yss-ui/issues/95) — MCP App SDK & AG-UI Vue (open)

Completed M0 items [#90](https://github.com/iamyancong/yss-ui/issues/90), [#91](https://github.com/iamyancong/yss-ui/issues/91), [#92](https://github.com/iamyancong/yss-ui/issues/92) were closed on 2026-12-01. Features still in the roadmap are not listed as shipped features above.

## 15. Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese core rules) and the [English quick guide](CONTRIBUTING.md#english-quick-guide).

```bash
git clone https://github.com/iamyancong/yss-ui.git
cd yss-ui && pnpm install
pnpm dev            # docs dev server
pnpm quality        # must pass before submitting
```

- Branch from `main`: `feature/*`, `fix/*`, `docs/*`.
- Commit messages follow Conventional Commits with an enumerated scope: `<type>(<scope>): <subject>` (husky + commitlint enforced).
- PRs should link an issue, pass `pnpm quality`, and complete the [PR checklist](.github/pull_request_template.md) (behaviour changes, follow-up tracking, API snapshot, Skills consistency).
- Issue templates: [Bug report](.github/ISSUE_TEMPLATE/bug_report.yml), [Feature request](.github/ISSUE_TEMPLATE/feature_request.yml), [Documentation improvement](.github/ISSUE_TEMPLATE/documentation.yml).
- Before release: `node scripts/release-changed.js patch --dry` and per-package changelog entries under `docs/changelog/`.
- `good first issue` / `help wanted` labels are only suggested for tasks genuinely suited to external contributors; see [CONTRIBUTING.md](CONTRIBUTING.md#good-first-issues).

## 16. Security

Please **do not** report vulnerabilities through public issues, PRs or discussions. Use GitHub private vulnerability reporting: <https://github.com/iamyancong/yss-ui/security/advisories/new>. Include the affected package/version, vulnerability type, minimal reproduction and any known mitigations. Do not include real internal addresses, credentials or business data.

Maintainers acknowledge reports within 3 working days, assess impact, publish a fix and update the package changelog, and credit the reporter in the GitHub Security Advisory (with consent). Supported versions are the latest minor of each package; dependency updates are tracked by Dependabot. Full policy: [SECURITY.md](SECURITY.md). Community behaviour: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## 17. License

[MIT License](LICENSE) © YSS UI maintainers and contributors.

---

<p align="center">
  Made with ❤️ by <b>YSS UI Team</b> & Contributors
</p>
