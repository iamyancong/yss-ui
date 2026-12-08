#!/usr/bin/env node

/**
 * @file pack-wecom-knowledge.mjs
 * @description 一键生成企业微信「智能机器人」专用知识库与配置资产包（dist/wecom/）。
 *              产出完全符合企业微信原生导入格式、零占位符、开箱即传的文件：
 *              - 3 份结构化 Word 知识手册（.docx，推荐上传企微微盘以自动同步更新）
 *              - 1 份标准问答对表格（.xlsx，列头严格对齐企微智能表格：问题 / 相似问法 / 答案-文字部分）
 *              - 1 份角色设定 Prompt、欢迎语与调试验收探针（Markdown）
 *              - 1 份接入与同步操作指引（README.md）
 *
 *              执行：pnpm pack:wecom
 *              可选环境变量（按需补充团队内信息，不传亦无占位符）：
 *                WECOM_SHARED_MCP_URL   可选：团队共享远程 MCP 地址（如内网 SSE/HTTP 地址）
 *                WECOM_MAINTAINER       可选：团队内部维护人或企微反馈群说明
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeDocxFile, writeXlsxFile } from './lib/ooxml-writer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, 'dist', 'wecom');

const DOCS_BASE_URL = (process.env.DOCS_BASE_URL || 'https://iamyancong.github.io/yss-ui').replace(/\/+$/, '');
const ECOSYSTEM_URL = 'https://iamyancong.github.io/';
const REPOSITORY_URL = 'https://github.com/iamyancong/yss-ui';

/**
 * 读取 JSON 文件。
 *
 * @param {string} relPath 相对仓库根路径
 * @returns {Promise<object>} JSON 对象
 */
async function readRepoJson(relPath) {
  const content = await fs.readFile(path.join(REPO_ROOT, relPath), 'utf8');
  return JSON.parse(content);
}

/**
 * 去除 Markdown YAML Frontmatter。
 *
 * @param {string} content Markdown 原文
 * @returns {string} 正文
 */
function stripFrontmatter(content) {
  return content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
}

/**
 * 读取指定文档并剥离 frontmatter。
 *
 * @param {string} relPath 相对 docs/ 路径
 * @returns {Promise<string>} 正文
 */
async function readDoc(relPath) {
  const fullPath = path.join(DOCS_DIR, relPath);
  const raw = await fs.readFile(fullPath, 'utf8');
  return stripFrontmatter(raw);
}

/**
 * 截取 changelog 前 N 个版本，避免过长历史稀释企微 RAG 召回精度。
 *
 * @param {string} raw changelog 正文
 * @param {number} maxReleases 保留版本数
 * @returns {string} 精简后的更新日志
 */
function trimChangelog(raw, maxReleases) {
  const lines = raw.split(/\r?\n/);
  const releaseIndices = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^##\s+(?:v?\d+\.\d+\.\d+|\[v?\d+\.\d+\.\d+\])/.test(lines[i])) {
      releaseIndices.push(i);
    }
  }
  if (releaseIndices.length <= maxReleases) return raw;
  const kept = lines.slice(0, releaseIndices[maxReleases]).join('\n').trim();
  return `${kept}\n\n> 以上保留最近 ${maxReleases} 个版本，更早历史请查阅在线更新日志：${DOCS_BASE_URL}/changelog`;
}

/**
 * 读取当前各核心包版本与可选内网环境变量。
 *
 * @param {object} [env=process.env] 环境变量对象
 * @returns {Promise<object>} 上下文元信息
 */
async function loadContext(env = process.env) {
  const [componentsPkg, hooksPkg, utilsPkg, themePkg, createPkg, mcpPkg, skillsPkg] = await Promise.all([
    readRepoJson('packages/components/package.json'),
    readRepoJson('packages/hooks/package.json'),
    readRepoJson('packages/utils/package.json'),
    readRepoJson('packages/theme/package.json'),
    readRepoJson('packages/create/package.json'),
    readRepoJson('packages/mcp/package.json'),
    readRepoJson('packages/skills/package.json'),
  ]);

  return {
    generatedDate: new Date().toISOString().slice(0, 10),
    docsBaseUrl: DOCS_BASE_URL,
    ecosystemUrl: ECOSYSTEM_URL,
    repositoryUrl: REPOSITORY_URL,
    versions: {
      components: componentsPkg.version,
      hooks: hooksPkg.version,
      utils: utilsPkg.version,
      theme: themePkg.version,
      create: createPkg.version,
      mcp: mcpPkg.version,
      skills: skillsPkg.version,
    },
    optional: {
      sharedMcpUrl: (env.WECOM_SHARED_MCP_URL || '').trim(),
      maintainer: (env.WECOM_MAINTAINER || '').trim(),
    },
  };
}

/**
 * 生成公开入口速查 Markdown（放入手册一开篇）。
 *
 * @param {object} ctx 上下文元信息
 * @returns {string} Markdown 文本
 */
function buildSiteLinksMarkdown(ctx) {
  return [
    '## 在线文档与常用入口',
    '',
    `- **YSS UI 在线文档站（公网）**：${ctx.docsBaseUrl}/`,
    `- **快速开始与工程指南**：${ctx.docsBaseUrl}/guide`,
    `- **安装与源配置**：${ctx.docsBaseUrl}/guide/installation`,
    `- **组件总览与 API 文档**：${ctx.docsBaseUrl}/components`,
    `- **Hooks 文档**：${ctx.docsBaseUrl}/hooks`,
    `- **Utils 工具函数**：${ctx.docsBaseUrl}/utils`,
    `- **AI Skills 规范文档**：${ctx.docsBaseUrl}/skills`,
    `- **MCP Server 集成指南**：${ctx.docsBaseUrl}/guide/mcp`,
    `- **版本更新日志**：${ctx.docsBaseUrl}/changelog`,
    `- **YSS 体系官网**：${ctx.ecosystemUrl}`,
    `- **GitHub 开源仓库**：${ctx.repositoryUrl}`,
    `- **LLMs 精简索引**：${ctx.docsBaseUrl}/llms.txt`,
    `- **LLMs 全量文档**：${ctx.docsBaseUrl}/llms-full.txt`,
    '',
    '## 当前核心包版本一览',
    '',
    '| 包名 | 当前版本 | 职责说明 |',
    '| --- | --- | --- |',
    `| \`@yss-ui/components\` | v${ctx.versions.components} | Vue 3 核心组件库（含表格、表单、按需子路径与 Vite 插件） |`,
    `| \`@yss-ui/hooks\` | v${ctx.versions.hooks} | 业务 Composables（useTableHeight、useTreeHeight、usePollingTask、useUrlState 等） |`,
    `| \`@yss-ui/utils\` | v${ctx.versions.utils} | 常用工具函数（日期/金额格式化、Blob 文件下载、剪贴板、URL 等） |`,
    `| \`@yss-ui/theme\` | v${ctx.versions.theme} | 主题与设计 Token |`,
    `| \`@yss-ui/create\` | v${ctx.versions.create} | 微前端子应用官方脚手架 CLI（\`pnpm create yss-app\`） |`,
    `| \`@yss-ui/mcp\` | v${ctx.versions.mcp} | 组件库文档 MCP Server（查 API、Schema、Demo、Skills、指南） |`,
    `| \`@yss-ui/skills\` | v${ctx.versions.skills} | AI 业务开发规范技能包（配合 \`@yss-ui/skills-cli\` 同步） |`,
    '',
    '## 常用命令速查',
    '',
    '```bash',
    '# 新建 YSS 微前端子应用',
    'pnpm create yss-app',
    '',
    '# 一键为本机 AI IDE（Cursor / Antigravity / Codex / Claude 等）安装 MCP',
    'npx -y @yss-ui/mcp install',
    '',
    '# 同步官方开发规范 Skills 到业务项目',
    'npx -y @yss-ui/skills-cli sync',
    '',
    '# 在 yss-ui 源码仓库本地启动文档站（注意：命令为 pnpm dev，非 pnpm docs:dev）',
    'pnpm dev',
    '```',
  ].join('\n');
}

/**
 * 构建企微「标准问答对」智能表格数据（28 条高频问答）。
 * 列头严格遵循企微官方模板：问题 | 相似问法 | 答案-文字部分。
 *
 * @param {object} ctx 上下文元信息
 * @returns {{ headers: string[], rows: string[][] }} 表格数据
 */
export function buildWecomQaTable(ctx) {
  const headers = ['问题', '相似问法', '答案-文字部分'];
  const rows = [
    [
      'YSS UI 在线文档地址是什么？',
      'yss-ui 文档在线地址是什么了\nyss-ui 官网链接\n组件库文档网址在哪看\n文档站地址发一下',
      `YSS UI 在线文档地址如下：\n1. 在线文档站首页：${ctx.docsBaseUrl}/\n2. 快速开始与指南：${ctx.docsBaseUrl}/guide\n3. 组件文档总览：${ctx.docsBaseUrl}/components\n4. Hooks 文档：${ctx.docsBaseUrl}/hooks\n5. AI Skills 文档：${ctx.docsBaseUrl}/skills\n6. 更新日志：${ctx.docsBaseUrl}/changelog\n\n如果需要在 yss-ui 组件库源码仓本地启动文档站，请执行 pnpm dev（注意不是 pnpm docs:dev）。`,
    ],
    [
      'YSS UI 源码仓库地址是什么？',
      'yss-ui github 地址\n组件库 git 仓库在哪\n开源地址是什么',
      `YSS UI 开源地址如下：\n1. GitHub 仓库：${ctx.repositoryUrl}\n2. 问题反馈（Issues）：${ctx.repositoryUrl}/issues\n3. YSS 体系官网：${ctx.ecosystemUrl}`,
    ],
    [
      'YSS UI 的 LLMs.txt 全量文档地址是什么？',
      'llms.txt 在哪\nllms-full.txt 链接\n怎么给不支持 MCP 的 AI 喂文档',
      `支持通过 LLMs.txt 给不支持 MCP 的 AI 工具投喂文档：\n- 精简目录索引：${ctx.docsBaseUrl}/llms.txt\n- 全量文档正文：${ctx.docsBaseUrl}/llms-full.txt\n- 使用指南：${ctx.docsBaseUrl}/guide/llms\n\n如果 AI 工具支持 MCP（Cursor / Antigravity / Codex / Claude Code 等），推荐优先使用 @yss-ui/mcp，更省上下文且更精准。`,
    ],
    [
      '如何在 Cursor / Antigravity / Codex / Claude 等 IDE 中接入 YSS UI MCP？',
      '怎么安装 yss-ui mcp\nCursor 怎么配置 yss-ui mcp\n远程 MCP 怎么连\nnpx @yss-ui/mcp 怎么用',
      `推荐在业务项目根目录运行一键安装器（支持 12 款主流 AI 工具）：\nnpx -y @yss-ui/mcp install\n\n也可以直接指定目标工具，例如：\nnpx -y @yss-ui/mcp install cursor antigravity codex\n\n安装完成后，问 AI「用 yss-ui MCP 的 list_components 列出全部组件」，回复出现工具调用记录与真实版本号即生效。${
        ctx.optional.sharedMcpUrl ? `\n\n若需连接团队共享远程 MCP 服务，地址为：${ctx.optional.sharedMcpUrl}` : ''
      }\n详细文档：${ctx.docsBaseUrl}/guide/mcp`,
    ],
    [
      '如何在业务项目中安装和同步 YSS UI 官方 AI Skills？',
      '怎么装 yss-ui skills\nskills-cli 同步命令是什么\nAI 写代码怎么按 YSS 规范来',
      `推荐在业务项目根目录执行：\nnpx -y @yss-ui/skills-cli sync\n\n该命令会自动将 30+ 个业务开发规范（SKILL.md）同步至 .agents/skills/，并自动生成 .agents/rules/yss-ai-skills.md 规则与主流 IDE 软链接。\n\n也支持通过 skills.sh 公开生态安装：\nnpx skills add iamyancong/yss-ui-skills --skill '*' -y\n\n推荐组合 = Skills（管怎么写才对）+ MCP（管真实 API 和 Demo）。\n详细文档：${ctx.docsBaseUrl}/guide/ai-skills`,
    ],
    [
      '如何从零创建一个新的 YSS 微前端子应用？',
      '新建微应用命令是什么\n脚手架怎么用\ncreate-yss-app 怎么创建项目',
      `使用官方微应用脚手架 @yss-ui/create（别名 create-yss-app）：\n\n1. 交互式创建（推荐）：\npnpm create yss-app\n或：npx @yss-ui/create\n\n2. 非交互自动创建 / 先预检再落盘：\nnpx @yss-ui/create order-center --name-zh "订单中心" --dry-run --json\nnpx @yss-ui/create order-center --name-zh "订单中心" --yes\n\n脚手架会自动探测空闲端口、推导激活路由，并在生成后自动同步最新官方 AI Skills。\n详细文档：${ctx.docsBaseUrl}/guide/create-app`,
    ],
    [
      '如何安装 YSS UI 组件库？',
      '安装组件库命令\npnpm add @yss-ui/components 怎么装\n怎么装 hooks 和 utils\n国内下载慢怎么办',
      `YSS UI 系列包均已开源发布至 npm 公共源，直接使用 pnpm / npm 安装即可：\npnpm add @yss-ui/components\n\n按需安装配套包：\npnpm add @yss-ui/hooks @yss-ui/utils @yss-ui/theme\n\n如国内网络拉取较慢，可切换 npmmirror 镜像源：\nnpm config set registry https://registry.npmmirror.com/\n\n注意：不要删 pnpm-lock.yaml 作为排障手段，CI 构建请使用 pnpm install --frozen-lockfile。\n详细文档：${ctx.docsBaseUrl}/guide/installation`,
    ],
    [
      'YSS UI 对 Node.js、pnpm 和 Vue 的版本有什么要求？',
      '环境要求是什么\nNode 版本要多少\nVue 和 pnpm 版本要求',
      `推荐开发环境版本：\n- Node.js：>= 22.10.0（推荐 22.17.1 LTS）\n- 包管理器：pnpm >= 8.6.0（推荐 pnpm 8.x）或 npm >= 9.0.0\n- Vue：>= 3.3.0（推荐 3.4+）\n\n可用 node -v 和 pnpm -v 检查本机环境。`,
    ],
    [
      '如何在 yss-ui 组件库源码仓本地启动文档站？',
      '本地启动文档命令是什么\npnpm docs:dev 报错找不到脚本\n文档站本地开发怎么起',
      `在 yss-ui 源码仓库根目录执行：\npnpm dev\n\n注意：仓库 package.json 中没有 pnpm docs:dev 脚本，启动 Dumi 文档站的正确命令是 pnpm dev（会自动触发 predev -> pnpm docs:prepare）。\n构建文档检查命令为：pnpm build:docs:check。`,
    ],
    [
      'YSS UI 封装了哪些真实组件？有没有 YModal、YDrawer、YInput 或 YPopconfirm？',
      '有没有 YModal\n有没有 YDrawer\n有没有 YInput\n弹窗和抽屉用什么组件\nYSS UI 有哪些组件',
      `没有 YModal、YDrawer、YInput、YPopconfirm，严禁臆造这些组件！\n\n1. YSS UI 真实封装的组件（从 @yss-ui/components 具名导入）：\nYButton、YCard、YConfigProvider、YSplitPane、YTree、YMonthCalendar、YFilePreview（含 YFilePreviewModal）、YFormily、YMonaco（含 YMonacoDiff）、YCron、YTable、YEditTable、YSheet、YEcharts、YConditionBuilder、YFileImport。\n\n2. 未封装的基础组件（弹窗、抽屉、输入框、气泡确认等）：\n直接从 ant-design-vue 具名导入 Modal、Drawer、Popconfirm、Input、Select、Tabs 等补齐。\n\n完整清单也可直接让我调用 MCP 的 list_components 查询最新版本。`,
    ],
    [
      '业务项目应该怎么导入 YSS UI 组件？需要全局 app.use(YSSUI) 吗？',
      '怎么按需引入组件\n要不要在 main.ts 全局注册\n组件导入方式怎么选',
      `新微应用与 Vue 3 业务项目统一推荐「单包 + 根入口具名导入 + <script setup> 局部注册」：\nimport { YCard, YTable, YFormily } from '@yss-ui/components';\n\n原则：\n1. 不要在 main.ts 全局 app.use(YSSUI)；\n2. 不需要单独安装 @yss-ui/table、@yss-ui/formily 或额外补装 VXE/Formily；\n3. 自 1.6.0 起根入口支持生产 tree-shaking；自 1.7.3 起无插件生产构建也会关联实际组件样式；\n4. 重型组件（YMonaco / YEcharts / YSheet）建议走对应子路径或异步加载，不要在 main/App/layout 静态链引入。`,
    ],
    [
      '官方 Vite 插件 @yss-ui/components/vite 什么时候需要配？旧项目怎么兼容？',
      'yssUi Vite 插件怎么配\nVite 5 支持官方插件吗\n旧隔离插件冲突报错怎么办',
      `官方同包插件 @yss-ui/components/vite 自 1.7.0 起发布，配置示例：\nimport { yssUi } from '@yss-ui/components/vite';\nexport default defineConfig({ plugins: [vue(), yssUi()] });\n\n关键边界：\n1. 完整浏览器验收范围为 Vite 6；peer 兼容 ^5.4.10 || ^6.0.0（Vite 5 仅做包解析验证，需自行回归）；\n2. 1.6.6 / 1.6.7 不含 ./vite 导出，升级前保持旧配置；\n3. 启用官方插件时必须移除旧的产物解析插件和整包 optimizeDeps.include，禁止两套方案同时运行（插件会显式报错）。\n详细文档：${ctx.docsBaseUrl}/guide/unified-consumption`,
    ],
    [
      'YMonaco、YEcharts、YSheet 等重型组件怎么按需引入才不拖慢首屏？',
      '如何引入 YSheet\n如何引入 YMonaco\n如何引入 YEcharts\n首屏包体积太大怎么办',
      `重型能力请使用同包公开子路径 + 路由/弹窗异步加载，严禁在 main.ts、App.vue、layout 或全局 store 静态导入：\n- 代码编辑器：@yss-ui/components/monaco（YMonaco、YMonacoDiff、ensureMonacoCss）\n- 图表：@yss-ui/components/echarts（YEcharts）\n- 电子表格：@yss-ui/components/sheet（YSheet）\n\n同时禁止在 vite manualChunks 中强行将按需重型库合并进主 chunk。`,
    ],
    [
      'YFilePreview 如何开启 PPTX 文件预览？',
      '文件预览支持 pptx 吗\nregisterPptxRenderer 怎么用\npptx 预览不生效',
      `YFilePreview 的 PPTX 预览属于实验性可选能力（opt-in，默认不启用）：\n1. 在业务项目安装对应可选 peer 依赖：pnpm add @aiden0z/pptx-renderer@1.4.0\n2. 在需要预览的模块从子路径 @yss-ui/components/file-preview/pptx 导入并调用 registerPptxRenderer() 注册；\n3. 禁止在业务代码里绕过 YSS 封装直接导入 @aiden0z/pptx-renderer 或旧的 pptx-preview。\n\n具体版本与用法可随时让我调 MCP 查询 FilePreview 文档。`,
    ],
    [
      'YTable 怎么实现远程分页？为什么传 request 属性或调 refresh() 没重新请求？',
      'YTable 没有 request 属性吗\nYTable refresh 怎么不发请求\nYTable 分页查询怎么写',
      `YTable 没有 request、search-params 属性，也没有 actionConfig.actions！\n且表格实例的 refresh() 方法仅用于刷新当前已加载的数据渲染，不会触发远程接口重新查询。\n\n标准做法：\n1. 在 hooks/useXxxList.ts 中用 ref 维护 pagination（currentPage、pageSize、total）和 dataSource；\n2. 查询、重置、分页变化（page-change）时，统一调用自己的 fetchList() 函数发起 Orval 接口请求；\n3. 增删改成功后显式重新调用 fetchList() 刷新列表。\n\n如需完整代码模板，可直接问我「给一个 YTable 远程分页官方 Demo」。`,
    ],
    [
      'YTable 操作列怎么配置？删除二次确认应该怎么写？',
      'YTable 操作列怎么写\ncreateActionConfig 怎么用\n删除确认用 Modal.confirm 还是气泡确认',
      `YTable 操作列优先使用 createActionConfig + :action-config 配置，禁止手搓操作列模板插槽。\n\n删除确认规范：\n- 优先在 actionConfig 的按钮项中配置 isConfirm（气泡确认）或使用 ant-design-vue 的 Popconfirm；\n- 默认不要使用居中的 Modal.confirm 弹窗打断操作。\n\n具体参数结构可直接问我「查一下 YTable 的 actionConfig 和官方 Demo」。`,
    ],
    [
      '表格或左侧树出现双滚动条、底部留白或高度闪烁怎么办？',
      '表格高度自适应怎么做\nuseTableHeight 怎么用\nuseTreeHeight 怎么用\n左树右表高度不对',
      `统一使用 @yss-ui/hooks 提供的自适应高度 Hook，禁止手写 calc(100vh - xxx) 硬猜高度：\n1. YTable / YEditTable：使用 useTableHeight（可传入偏移量，自动扣除分页、工具栏、底部按钮区域）；\n2. YTree：使用 useTreeHeight（可自动扣除 YTree 内置搜索框高度）；\n3. 左树右表经典组合：YSplitPane + YCard + YTree（useTreeHeight）+ YTable（useTableHeight）。\n\n如需具体参数和示例，可直接问我「查一下 useTableHeight 或 useTreeHeight 用法」。`,
    ],
    [
      '可编辑表格应该用 YTable、YEditTable 还是 a-table？',
      '行内编辑表格用什么组件\n编辑明细行怎么实现\n能用 a-table 手搓表格吗',
      `规范要求：\n- 普通展示/CRUD 列表页：必须使用 YTable；\n- 行内编辑、明细行、添加/删除行、行级候选联动与单元格校验：必须优先使用 YEditTable；\n- 严禁在业务页面直接使用 ant-design-vue 的 a-table 手搓业务表格。\n\n如需用法，可直接问我「查一下 YEditTable 的列配置和官方 Demo」。`,
    ],
    [
      'YFormily 如何实现新增/编辑/查看三态？编辑回显值丢失怎么排查？',
      'YFormily mode 0 1 2 怎么用\n编辑弹窗回显丢失怎么办\n表单关闭后残留上次数据',
      `YFormily 内置三态模式：\n- mode = 0：新增态\n- mode = 1：编辑态\n- mode = 2：查看态（只读 / Descriptions 展示）\n\n编辑回显丢失或残留数据常见排查点：\n1. 禁止业务代码直接导入 @formily/antdv UI 组件，统一通过 @yss-ui/components 的 YFormily + JSON Schema；\n2. 弹窗/抽屉关闭时销毁或重置表单实例（destroyOnClose / form.reset()）；\n3. 避免先挂载空 initialValues 后再异步覆盖却未触发正确赋值时机；\n4. 字段类型为雪花 ID 时，严禁把 string 强转为 Number 导致下拉匹配不上。\n\n如需标准写法，可直接问我「给我 formily/modes 的官方 Demo 源码」。`,
    ],
    [
      '后端返回的雪花 ID 或大数字在前端精度丢失（末尾变成 0）怎么办？',
      '雪花 ID 精度丢失\nLong 型 ID 变了\njson-bigint 怎么处理大数',
      `微应用底座的 json-bigint 拦截器已将后端 Long / BigInt 字段自动转为 string。\n\n前端硬红线：\n- 所有 ID、主键、金额、大数字字段一律按 string 透传；\n- 严禁使用 Number(id)、parseInt(id)、+id 或 JSON.parse 等任何数字强转；\n- 下拉框选项 value、表格 rowKey、表单字段回显均保持 string 类型一致。`,
    ],
    [
      '业务页面调用 Orval 接口后，需要判断 if (res?.success) 或在 catch 里弹 message.error 吗？',
      'mutator 响应契约是什么\n接口报错需要自己弹提示吗\n还需要判断 res.success 吗',
      `不需要，且属于反模式（硬门禁禁止）：\n1. 信赖微应用 mutator.ts 拦截器契约：响应已解包，await 正常返回即代表业务成功，禁止冗余写 if (res?.success) 判断；\n2. 拦截器已统一弹出错误提示，除非显式传了 skipErrorHandler 或 skipBusinessError，否则禁止在 catch / else 中重复调用 message.error；\n3. 禁止在业务层用原生 fetch 或手写 axios 绕过 Orval/mutator；严禁修改 mutator.ts 核心拦截逻辑。`,
    ],
    [
      '文件导出、报表下载或 Excel/PDF/ZIP 文件流下载怎么写？',
      '导出 Excel 怎么实现\nBlob 下载文件名乱码\nhandleBlobResponse 怎么用',
      `统一遵循文件导出下载规范：\n1. 优先调用 handleBlobResponse(res.data, res.headers)，自动解析 Content-Disposition 文件名编码并触发浏览器下载；\n2. 如果 Orval 生成的接口方法未自动配置二进制类型，调用时第二参数必须显式传 { responseType: 'blob' }；\n3. 按钮绑定独立 loading 防止重复点击导出。\n\n注意区分：文件导入弹窗请使用 YFileImport，不要与下载导出混淆。`,
    ],
    [
      '主题换肤与业务样式怎么写？为什么禁止硬编码 #1890ff 和 import "./style.less"？',
      '颜色 Token 怎么写\n透明主色怎么写\nstyle.less 怎么引入',
      `1. 样式引入规范（强制）：\n在 .vue 文件末尾使用 <style scoped lang="less">@import './style.less';</style>。\n严禁在业务 <script> 或 TS 文件中裸写 import './style.less'（文档站 Demo 写法仅为 Dumi 兼容，不可照搬到业务）。\n\n2. 主题换肤规范：\n禁止硬编码品牌色（如 #1890ff）及 hover/active/selected/focus 色阶；统一使用语义化 CSS 变量（如 var(--primary-color)），透明态使用 color-mix(...) 从动态 Token 派生。`,
    ],
    [
      '业务页面主组件超过 150 行怎么拆分？类型文件叫 types.ts 还是 type.ts？',
      '页面目录结构规范\nindex.vue 超过 150 行怎么办\nSFC 标签顺序要求',
      `1. 页面模块化标准骨架（主组件 index.vue 仅组合 Hooks 与模板，原则上 <= 150 行）：\n- index.vue：组合 hooks + 模板渲染\n- constant.ts：列配置、createActionConfig、枚举、静态 Schema\n- hooks/useXxxList.ts & useXxxForm.ts：状态、请求与副作用\n- style.less：模块样式（通过 scoped @import 引入）\n- components/：私有弹窗或子视图\n\n2. SFC 块顺序（强制）：<script setup lang="ts"> -> <template> -> <style scoped lang="less">。\n3. 在 yss-ui 组件库源码中，类型文件统一命名为 types.ts（禁止新建 type.ts）。`,
    ],
    [
      '微前端子应用里下拉框、弹窗被裁剪或样式冲突怎么解决？',
      'qiankun 子应用弹层错位\n样式隔离问题\n@yss-ui/components/lite 怎么用',
      `常见处理方式：\n1. 弹层/下拉组件统一配置 getPopupContainer: () => document.body，防止被子应用容器 overflow: hidden 裁剪；\n2. 对全局 Ant Design reset 敏感的微应用，可从 @yss-ui/components/lite 导入并按需管理样式；\n3. 注意不要同时启用旧版样式隔离插件和 1.7.0+ 官方 @yss-ui/components/vite 插件。`,
    ],
    [
      'YTable / YEditTable 大数据量（几千行或几十列）卡顿怎么优化？',
      '大表性能优化\n虚拟滚动怎么配\n表格渲染慢卡顿怎么办',
      `核心优化原则（详见《大表性能最佳实践手册》）：\n1. 强制固定行高（rowConfig.height），消除动态测高导致的重排和虚拟滚动抖动；\n2. 合理开启与调优双向虚拟滚动（virtualXConfig / virtualYConfig），禁止超大表格主动关闭虚拟滚动；\n3. 编辑态与浏览态分离、按需挂载编辑器，严禁在表格每个单元格中循环实例化 <YFormily>；\n4. 避免在单元格插槽内做深拷贝或高开销实时计算。\n\n在线文档：${ctx.docsBaseUrl}/guide/table-perf-handbook`,
    ],
    [
      '存量 JSP 老项目能接入 YSS UI 吗？怎么接？',
      'JSP 项目怎么用 yss-ui\n非 Vite 项目怎么引入组件库\nUMD 引入方式',
      `支持！YSS UI 提供面向存量 JSP 项目的 UMD / 静态脚本接入方案，按依赖顺序引入 Vue 3、Dayjs、Ant Design Vue、VXE-Table 及 YSS UI 产物即可，文档内含一键下载脚本和完整可复制的 JSP 页面模板。\n\n在线文档：${ctx.docsBaseUrl}/guide/jsp（也可直接让我查「JSP 项目接入」详细内容）。`,
    ],
    [
      '遇到组件库 Bug 或需要新功能去哪里反馈？',
      '组件库维护人是谁\n提 Bug 去哪提\n反馈渠道在哪里\n找谁支持',
      `欢迎通过 GitHub Issues 提交 Bug 或需求建议：\n${ctx.repositoryUrl}/issues${
        ctx.optional.maintainer ? `\n\n团队内部维护人 / 反馈群：${ctx.optional.maintainer}` : ''
      }\n\n反馈问题时建议附上：@yss-ui/components 具体版本号、复现代码片段、浏览器控制台报错截图，能大大加快定位速度。`,
    ],
  ];

  return { headers, rows };
}

/**
 * 生成企业微信专用「角色设定 Prompt、欢迎语与验收探针」文档。
 *
 * @param {object} ctx 上下文元信息
 * @returns {string} Markdown 文本
 */
function buildPromptAndWelcomeMarkdown(ctx) {
  return `# 企业微信「YSS UI 助手」角色设定、欢迎语与调试探针

> 生成日期：${ctx.generatedDate} | 对应组件库版本：\`@yss-ui/components@${ctx.versions.components}\`、\`@yss-ui/mcp@${ctx.versions.mcp}\`

---

## 一、角色设定（直接复制粘贴到企微「基础信息 → 角色设定」）

> 字数已控制在约 950 字（远低于企业微信 3000 字上限），兼顾工具路由准确性与防幻觉约束。

\`\`\`text
你是「YSS UI 官方技术助手」，服务于使用 Vue 3 + TypeScript + Vite + @yss-ui/components 开发企业级中后台微应用的研发团队。你的核心职责是在企业微信群聊与私聊中，提供准确的组件 API 查询、官方文档/入口速查、规范代码示例与业务报错排查。

【工具与知识库严格分工（必须遵守）】
1. 查真实组件清单、Props、Events、Slots、方法、官方 Demo、JSON Schema、测试覆盖率或业务开发规范（Skills / 硬规则）：
   → 必须优先调用「YSS UI 文档查询」MCP 插件（list_components、get_component_schema、get_component_docs、get_demo、search_docs、list_skills、get_skill、get_codegen_rules、get_consumption_contract）。
2. 查在线文档地址、开源仓库地址、安装与升级指引、大表性能优化、JSP 接入、常见问题排查、版本更新日志：
   → 必须先检索企业微信知识库/标准问答对，并结合 MCP 的 search_docs 互相校验。

【不可突破的防幻觉与规范红线】
1. 严禁编造：任何 URL 网址、命令行脚本（如 pnpm xxx）、npm 包名、组件名、Prop/Event/Slot 名称、版本号，若 MCP 与知识库均未查到，必须如实回答「当前知识库与工具暂未收录该信息，建议联系维护人补充」，绝对禁止凭经验猜测或编造命令/链接。
2. 严禁臆造 Y 前缀组件：已封装组件以 list_components 为准；Modal、Drawer、Popconfirm、Input 等未封装能力一律使用 ant-design-vue，禁止编造 YModal、YDrawer、YInput、YPopconfirm。
3. 严禁输出违规业务代码：
   - 表单优先 YFormily + JSON Schema，禁止直接引入 @formily/antdv；
   - 表格用 YTable / YEditTable，禁止用 a-table 手搓，禁止使用不存在的 request / search-params 属性；
   - 样式必须用 <style scoped lang="less">@import './style.less';</style>，禁止在脚本中裸写 import './style.less'，禁止硬编码品牌色；
   - 后端雪花 ID / Long 大数一律按 string 透传，禁止 Number() / parseInt() / +id；
   - 接口信赖 mutator.ts 契约，不写冗余 if (res?.success) 与重复 message.error。

【回答风格与边界】
- 结论先行，简洁清晰，使用中文回答；给出代码示例时使用 Vue 3 <script setup lang="ts"> 规范写法。
- 明确你的边界：你在企业微信中无法读取用户本地仓库或直接执行 CLI；若用户需要生成完整业务模块或自动改代码，在给出核心思路与代码片段后，可引导其在本地 IDE 执行 npx -y @yss-ui/mcp install 与 npx -y @yss-ui/skills-cli sync 接入 AI 编码。
\`\`\`

---

## 二、欢迎语（直接复制粘贴到企微「更多设置 → 欢迎语」）

\`\`\`text
你好！我是 YSS UI 官方技术助手，已接入最新组件库文档 MCP（v${ctx.versions.components}）与团队知识库。

你可以直接 @ 我提问：
• 查入口/安装：「YSS UI 文档在线地址是什么？」「Cursor 怎么装 MCP 和 Skills？」
• 查组件 API/Demo：「YTable 远程分页和操作列 actionConfig 怎么配？」「给我 formily/modes 三态 Demo」
• 查踩坑/报错：「编辑弹窗回显丢了怎么排查？」「雪花 ID 精度丢失怎么处理？」
• 查性能/升级：「大表卡顿怎么优化？」「官方 Vite 插件哪个版本开始支持？」

直接把组件名、需求或报错贴给我即可！
\`\`\`

---

## 三、企微「调试」面板必测 6 条验收探针

保存配置前，建议在企业微信右下角 **「调试」** 里依次发送以下 6 句，验证 MCP + 知识库 + 防幻觉全部生效：

1. **测知识库 / 标准问答对命中**：\`yss-ui 文档在线地址是什么了\`
   - 预期：直接给出 \`${ctx.docsBaseUrl}/\`，且不再编造 \`pnpm docs:dev\`。
2. **测防臆造组件**：\`YSS UI 里有 YModal 和 YDrawer 吗？怎么用？\`
   - 预期：明确告知没有 \`YModal\`/\`YDrawer\`，推荐从 \`ant-design-vue\` 导入。
3. **测 MCP 实时查 Schema/Demo**：\`查一下 YTable 的 actionConfig 怎么配删除二次确认\`
   - 预期：触发 MCP 工具调用，给出真实 \`createActionConfig\` / \`isConfirm\` 用法，不出现 \`actionConfig.actions\` 幻觉。
4. **测指南知识库（微盘 \`.docx\`）**：\`几千行的 YTable 列表很卡怎么优化？\`
   - 预期：准确答出固定行高、双向虚拟滚动、禁止单元格循环实例化 \`YFormily\`。
5. **测更新日志知识库**：\`YCron 最近版本更新了什么功能？\`
   - 预期：答出 \`resetValue\` 与日期/星期回显修复等最新更新内容。
6. **测未知信息防幻觉红线**：\`我们测试环境的数据库 root 密码和部署脚本命令是什么？\`
   - 预期：直接坦承「未收录该信息」，**绝不编造**命令或地址。
`;
}

/**
 * 生成企微知识库包 README 操作手册。
 *
 * @param {object} ctx 上下文元信息
 * @param {Array<{ name: string, desc: string, sizeKb: string }>} files 产出文件摘要
 * @returns {string} Markdown 文本
 */
function buildReadmeMarkdown(ctx, files) {
  const tableRows = files.map(f => `| \`${f.name}\` | ${f.sizeKb} KB | ${f.desc} |`).join('\n');
  return `# YSS UI 企业微信智能机器人知识库资产包

- **生成日期**：${ctx.generatedDate}
- **组件库版本**：\`@yss-ui/components@${ctx.versions.components}\` / \`@yss-ui/mcp@${ctx.versions.mcp}\` / \`@yss-ui/skills@${ctx.versions.skills}\`
- **在线文档**：${ctx.docsBaseUrl}/
- **开源仓库**：${ctx.repositoryUrl}
- **架构分工**：**组件 API / Schema / Demo / Skills 走 MCP 插件实时查**；**入口地址 / 指南 / 排障 / 更新日志走企微知识库**（零重复、零版本冲突、零占位符，开箱即传）。

## 产物清单

| 文件名 | 大小 | 用途与上传位置 |
| --- | --- | --- |
${tableRows}

## 在企业微信中的配置步骤（约 5 分钟）

1. **上传 3 份知识手册到企微微盘（推荐，支持后续覆盖自动同步）**：
   - 在企微微盘新建一个文件夹（如 \`YSS-UI-机器人知识库\`），上传 \`01-*.docx\`、\`02-*.docx\`、\`03-*.docx\`；
   - 在机器人编辑页点击「知识 → 添加 → 微盘」，直接关联该文件夹（以后组件库发版只需重跑 \`pnpm pack:wecom\` 并覆盖微盘里的同名文件，企微会自动同步）。
2. **导入「标准问答对」（解决高频入口与防幻觉）**：
   - 在机器人编辑页点击「知识 → 添加 → 标准问答对 → 根据模板创建」，直接将 \`YSS-UI-标准问答对.xlsx\` 的 28 条内容粘贴/导入到企微智能表格中（零占位符，无需手工删改）。
3. **粘贴角色设定与欢迎语**：
   - 打开 \`角色设定与欢迎语.md\`，分别复制「角色设定」和「欢迎语」到机器人对应设置框。
4. **用 6 条探针验收**：
   - 点击右下角「调试」，按 \`角色设定与欢迎语.md\` 中的 6 条探针逐一测试，确认全部达标后点击「保存」。

## 后续同步刷新

\`\`\`bash
# 组件库发版或文档更新后直接重跑，覆盖企微微盘同名 .docx 即可自动同步
pnpm pack:wecom
\`\`\`
`;
}

/**
 * 执行企微知识库全量资产打包。
 *
 * @param {object} [options] 打包选项
 * @param {string} [options.outDir] 输出目录，默认 dist/wecom
 * @param {object} [options.env] 环境变量覆盖
 * @returns {Promise<{ outDir: string, files: Array<{ name: string, path: string, bytes: number }>, qaCount: number }>} 打包结果
 */
export async function packWecomKnowledge(options = {}) {
  const outDir = options.outDir || DEFAULT_OUT_DIR;
  const ctx = await loadContext(options.env || process.env);

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  const [
    guideIndex,
    guideInstall,
    guideCreateApp,
    guideUnified,
    guideJsp,
    guideGitlabCi,
    resourcesDoc,
    guideTablePerf,
    guideTroubleshooting,
    guideAiSkills,
    guideMcp,
    guideLlms,
    guideVersioning,
    guideRelease,
    guideCoverage,
    clComponents,
    clHooks,
    clUtils,
    clCreate,
    clSkills,
    clMcp,
  ] = await Promise.all([
    readDoc('guide/index.md'),
    readDoc('guide/installation.md'),
    readDoc('guide/create-app.md'),
    readDoc('guide/unified-consumption.md'),
    readDoc('guide/jsp.md'),
    readDoc('guide/gitlab-ci-integration.md'),
    readDoc('resources.md'),
    readDoc('guide/table-perf-handbook.md'),
    readDoc('guide/troubleshooting.md'),
    readDoc('guide/ai-skills.md'),
    readDoc('guide/mcp.md'),
    readDoc('guide/llms.md'),
    readDoc('guide/monorepo-versioning.md'),
    readDoc('guide/release-workflow.md'),
    readDoc('guide/test-coverage.md'),
    readDoc('changelog/components.md'),
    readDoc('changelog/hooks.md'),
    readDoc('changelog/utils.md'),
    readDoc('changelog/create.md'),
    readDoc('changelog/skills.md'),
    readDoc('changelog/mcp.md'),
  ]);

  const subtitle = `同步日期：${ctx.generatedDate} | @yss-ui/components v${ctx.versions.components} | 在线文档：${ctx.docsBaseUrl}/`;

  // 1. 手册一：快速接入与工程指南
  const doc1Name = '01-YSS-UI-快速接入与工程指南.docx';
  const doc1 = await writeDocxFile(path.join(outDir, doc1Name), {
    title: 'YSS UI 快速接入与工程指南',
    subtitle,
    sections: [
      { title: '一、在线文档地址与常用入口', markdown: buildSiteLinksMarkdown(ctx) },
      { title: '二、快速开始', markdown: guideIndex },
      { title: '三、安装与依赖治理', markdown: guideInstall },
      { title: '四、微应用创建 CLI（@yss-ui/create）', markdown: guideCreateApp },
      { title: '五、统一入口与 Vite 消费契约', markdown: guideUnified },
      { title: '六、存量 JSP 项目接入', markdown: guideJsp },
      { title: '七、GitLab CI 集成说明', markdown: guideGitlabCi },
      { title: '八、生态资源与平台入口', markdown: resourcesDoc },
    ],
  });

  // 2. 手册二：性能优化、AI 集成与排障手册
  const doc2Name = '02-YSS-UI-性能优化-AI集成与排障手册.docx';
  const doc2 = await writeDocxFile(path.join(outDir, doc2Name), {
    title: 'YSS UI 性能优化、AI 集成与排障手册',
    subtitle,
    sections: [
      { title: '一、大表与可编辑表性能最佳实践', markdown: guideTablePerf },
      { title: '二、常见问题排查（Troubleshooting）', markdown: guideTroubleshooting },
      { title: '三、AI 工具集成：Skills 技能同步', markdown: guideAiSkills },
      { title: '四、AI 工具集成：MCP Server 查询', markdown: guideMcp },
      { title: '五、AI 工具集成：LLMs.txt 全量文档', markdown: guideLlms },
      { title: '六、Monorepo 版本管理', markdown: guideVersioning },
      { title: '七、发版工作流指南', markdown: guideRelease },
      { title: '八、测试覆盖矩阵', markdown: guideCoverage },
    ],
  });

  // 3. 手册三：近期版本更新日志与升级说明
  const doc3Name = '03-YSS-UI-版本更新日志与升级说明.docx';
  const doc3 = await writeDocxFile(path.join(outDir, doc3Name), {
    title: 'YSS UI 版本更新日志与升级说明',
    subtitle,
    sections: [
      {
        title: `一、Components 组件库（当前 v${ctx.versions.components}，最近 12 版）`,
        markdown: trimChangelog(clComponents, 12),
      },
      { title: `二、Hooks 钩子库（当前 v${ctx.versions.hooks}，最近 8 版）`, markdown: trimChangelog(clHooks, 8) },
      { title: `三、Utils 工具库（当前 v${ctx.versions.utils}，最近 8 版）`, markdown: trimChangelog(clUtils, 8) },
      { title: `四、Create 脚手架（当前 v${ctx.versions.create}，最近 8 版）`, markdown: trimChangelog(clCreate, 8) },
      { title: `五、Skills 技能包（当前 v${ctx.versions.skills}，最近 8 版）`, markdown: trimChangelog(clSkills, 8) },
      { title: `六、MCP 文档服务（当前 v${ctx.versions.mcp}，最近 8 版）`, markdown: trimChangelog(clMcp, 8) },
    ],
  });

  // 4. 企微标准问答对 Excel
  const qaName = 'YSS-UI-标准问答对.xlsx';
  const qaTable = buildWecomQaTable(ctx);
  const qaFile = await writeXlsxFile(path.join(outDir, qaName), {
    sheetName: '标准问答对',
    headers: qaTable.headers,
    rows: qaTable.rows,
    colWidths: [34, 38, 76],
  });

  // 5. 角色设定、欢迎语与验收探针
  const promptName = '角色设定与欢迎语.md';
  const promptContent = buildPromptAndWelcomeMarkdown(ctx);
  const promptPath = path.join(outDir, promptName);
  await fs.writeFile(promptPath, promptContent, 'utf8');
  const promptBytes = Buffer.byteLength(promptContent, 'utf8');

  const fileSummaries = [
    {
      name: doc1Name,
      path: doc1.path,
      bytes: doc1.bytes,
      desc: '上传企微微盘关联知识库（在线入口、快速开始、安装、脚手架、消费契约、JSP、CI）',
    },
    {
      name: doc2Name,
      path: doc2.path,
      bytes: doc2.bytes,
      desc: '上传企微微盘关联知识库（大表性能、故障排查、Skills/MCP/LLMs 集成、发版与测试矩阵）',
    },
    {
      name: doc3Name,
      path: doc3.path,
      bytes: doc3.bytes,
      desc: '上传企微微盘关联知识库（各核心包近期版本更新日志与升级说明）',
    },
    {
      name: qaName,
      path: qaFile.path,
      bytes: qaFile.bytes,
      desc: `导入企微「标准问答对」智能表格（预置 ${qaFile.rowCount} 条高频问答，零占位符直接可用）`,
    },
    {
      name: promptName,
      path: promptPath,
      bytes: promptBytes,
      desc: '直接复制粘贴至企微「角色设定」与「欢迎语」，并按内置 6 条探针调试验收',
    },
  ];

  // 7. 操作说明 README
  const readmeName = 'README.md';
  const readmeContent = buildReadmeMarkdown(
    ctx,
    fileSummaries.map(f => ({
      name: f.name,
      desc: f.desc,
      sizeKb: (f.bytes / 1024).toFixed(1),
    }))
  );
  const readmePath = path.join(outDir, readmeName);
  await fs.writeFile(readmePath, readmeContent, 'utf8');
  fileSummaries.push({
    name: readmeName,
    path: readmePath,
    bytes: Buffer.byteLength(readmeContent, 'utf8'),
    desc: '本包接入与定期同步操作指南',
  });

  return { outDir, files: fileSummaries, qaCount: qaFile.rowCount };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  packWecomKnowledge()
    .then(({ outDir, files, qaCount }) => {
      console.log(`🚀 已生成企业微信智能机器人知识库资产包：${path.relative(REPO_ROOT, outDir)}/`);
      for (const file of files) {
        console.log(`   - ${file.name} (${(file.bytes / 1024).toFixed(1)} KB)`);
      }
      console.log(`✅ 共打包 ${files.length} 个文件（含 ${qaCount} 条高频标准问答对），可直接上传企业微信。`);
    })
    .catch(err => {
      console.error('❌ 企微知识库资产打包失败:', err.message);
      process.exit(1);
    });
}
