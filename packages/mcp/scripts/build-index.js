#!/usr/bin/env node

/**
 * 构建 @yss/mcp 的文档索引快照（data/index.json）。
 *
 * 数据源与 scripts/generate-llms.js 同源：.dumirc.ts sidebar 枚举
 * 组件 / Hooks / 工具函数文档，packages/skills 提供技能内容，
 * packages/skills/rules/core.md + codegen.md 提供代码生成硬规则。
 * 索引随包发布，版本与组件库对齐，业务项目安装后 MCP Server 零网络、零仓库依赖即可回答查询。
 *
 * 只能在 yss-ui 仓库内运行（依赖仓库 devDependencies 的 esbuild-register）。
 */

const fs = require('fs');
const path = require('path');
const { render } = require('../../../packages/skills-cli/lib/ai-rules');

/** 仓库根目录。 */
const ROOT_DIR = path.join(__dirname, '../../..');

/** 文档目录。 */
const DOCS_DIR = path.join(ROOT_DIR, 'docs');

/** 公开在线文档站基址（与 scripts/docs/generate-llms.js 保持一致）。 */
const DOCS_BASE_URL = (process.env.DOCS_BASE_URL || 'https://iamyancong.github.io/yss-ui').replace(/\/+$/, '');

/** YSS 体系官网与开源仓库地址。 */
const ECOSYSTEM_URL = 'https://iamyancong.github.io/';
const REPOSITORY_URL = 'https://github.com/iamyancong/yss-ui';

/** 每个更新日志文件纳入 MCP 索引的最近版本数上限（控制 index.json 体积）。 */
const MAX_CHANGELOG_RELEASES = 8;

/** Skill 源码目录。 */
const SKILLS_DIR = path.join(ROOT_DIR, 'packages/skills');

/** 索引输出路径。 */
const OUTPUT_PATH = path.join(__dirname, '../data/index.json');

let cachedDumiConfig = null;

/**
 * 惰性加载 Dumi 配置，避免纯模块引用（如单测 buildCodegenRules）时触发 esbuild-register。
 *
 * @returns {object} Dumi 默认导出配置
 */
function getDumiConfig() {
  if (!cachedDumiConfig) {
    const { register } = require('esbuild-register/dist/node');
    register({ target: 'node16' });
    // eslint-disable-next-line import/no-unresolved
    cachedDumiConfig = require(path.join(ROOT_DIR, '.dumirc.ts')).default;
  }
  return cachedDumiConfig;
}

/**
 * 移除 markdown frontmatter。
 *
 * @param {string} content markdown 内容
 * @returns {string} 正文
 */
function stripFrontmatter(content) {
  return content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
}

/**
 * Dumi link 转文档文件路径（与 generate-llms.js 保持一致）。
 *
 * @param {string} link Dumi link（如 /components/edit-table）
 * @returns {string} markdown 绝对路径
 */
function linkToFilePath(link) {
  const [category, ...rest] = link.replace(/^\//, '').split('/');
  const fileName = rest.join('/');

  const directPath = path.join(DOCS_DIR, category, `${fileName}.md`);
  if (fs.existsSync(directPath)) return directPath;

  if (category === 'hooks') {
    const camelCaseName = fileName
      .split('-')
      .map((word, i) => (i === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
      .join('');
    return path.join(DOCS_DIR, category, `${camelCaseName}.md`);
  }

  const camelCaseFileName = fileName
    .split('/')
    .map(segment => segment.replace(/-([a-z])/g, (_, char) => char.toUpperCase()))
    .join('/');
  return path.join(DOCS_DIR, category, `${camelCaseFileName}.md`);
}

/**
 * 递归读取目录下全部文本文件。
 *
 * @param {string} dirPath 目录绝对路径
 * @param {string} baseDir 相对化基准目录
 * @returns {Array<{path: string, content: string}>} 文件列表
 */
const ALLOWED_DEMO_EXTS = /\.(?:vue|ts|tsx|js|jsx|md|json)$/i;
const MAX_INDEX_FILE_SIZE = 100 * 1024; // 100KB 限制

/**
 * 递归读取目录下符合类型的文件（排除样式文件，限制 100KB 以内）。
 *
 * @param {string} dirPath 目录绝对路径
 * @param {string} baseDir 相对化基准目录
 * @returns {Array<{path: string, content: string}>} 文件列表
 */
function readDirFiles(dirPath, baseDir) {
  const files = [];
  if (!fs.existsSync(dirPath)) return files;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...readDirFiles(fullPath, baseDir));
      continue;
    }
    if (!ALLOWED_DEMO_EXTS.test(entry.name)) continue;
    const stat = fs.statSync(fullPath);
    if (stat.size > MAX_INDEX_FILE_SIZE) continue;
    files.push({ path: path.relative(baseDir, fullPath), content: fs.readFileSync(fullPath, 'utf8') });
  }
  return files;
}

/**
 * 从文档 markdown 中提取 demo 引用（<code src="./demos/..."> 标签）。
 *
 * @param {string} content markdown 内容
 * @param {string} mdPath markdown 文件绝对路径
 * @returns {Array<{id: string, title: string, files: Array<{path: string, content: string}>}>} demo 列表
 */
function extractDemos(content, mdPath) {
  const demos = [];
  const seen = new Set();
  const codeTag = /<code\b([^>]*)>/g;
  let match = codeTag.exec(content);
  while (match) {
    const attrs = match[1];
    const src = attrs.match(/src="([^"]+)"/)?.[1];
    const title = attrs.match(/title="([^"]+)"/)?.[1] || '';
    if (src) {
      const entryPath = path.resolve(path.dirname(mdPath), src);
      const demosRoot = path.join(path.dirname(mdPath), 'demos');
      // 目录式 demo（basic/index.vue）收录整个目录；平铺单文件 demo（basic.vue）只收录该文件
      const isDirDemo = path.basename(entryPath) === 'index.vue';
      const id = path
        .relative(demosRoot, isDirDemo ? path.dirname(entryPath) : entryPath)
        .replace(/\.vue$/, '')
        .split(path.sep)
        .join('/');
      if (!seen.has(id)) {
        seen.add(id);
        const files = isDirDemo
          ? readDirFiles(path.dirname(entryPath), path.dirname(entryPath))
          : [
              {
                path: path.basename(entryPath),
                content: fs.existsSync(entryPath) ? fs.readFileSync(entryPath, 'utf8') : '',
              },
            ];
        demos.push({ id, title, files });
      }
    }
    match = codeTag.exec(content);
  }
  return demos;
}

/**
 * 从 sidebar 分类配置构建文档条目。
 *
 * @param {Array} sidebarConfig sidebar 配置数组
 * @param {string} type 条目类型（component/hook/util）
 * @returns {Array<object>} 文档条目
 */
function buildEntries(sidebarConfig, type) {
  const entries = [];
  for (const category of sidebarConfig || []) {
    for (const item of category.children || []) {
      if (item.link.endsWith('/hooks')) continue; // 跳过介绍页
      const mdPath = linkToFilePath(item.link);
      if (!fs.existsSync(mdPath)) {
        console.warn(`WARN 文档缺失: ${item.link} -> ${path.relative(ROOT_DIR, mdPath)}`);
        continue;
      }
      const raw = fs.readFileSync(mdPath, 'utf8');
      const doc = stripFrontmatter(raw);
      entries.push({
        type,
        id: item.link.split('/').pop(),
        link: item.link,
        title: item.title,
        category: category.title,
        doc,
        demos: extractDemos(doc, mdPath),
      });
    }
  }
  return entries;
}

const ALLOWED_SKILL_EXTS = /\.(?:md|mjs|js|ts|json)$/i;

/**
 * 递归收集目录下的文件（只收录 md、mjs、js、ts、json，单个文件限制 100KB 以内）。
 *
 * @param {string} dirPath 目录路径
 * @param {string} baseDir 基准目录
 * @returns {Array<{path: string, content: string, size: number}>}
 */
function readSkillDirFiles(dirPath, baseDir) {
  const files = [];
  if (!fs.existsSync(dirPath)) return files;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...readSkillDirFiles(fullPath, baseDir));
      continue;
    }
    if (!ALLOWED_SKILL_EXTS.test(entry.name)) {
      continue;
    }
    const stat = fs.statSync(fullPath);
    if (stat.size > MAX_INDEX_FILE_SIZE) {
      console.warn(`WARN 跳过超过 100KB 的文件: ${path.relative(baseDir, fullPath)} (${stat.size} bytes)`);
      continue;
    }
    files.push({
      path: path.relative(baseDir, fullPath).split(path.sep).join('/'),
      content: fs.readFileSync(fullPath, 'utf8'),
      size: stat.size,
    });
  }
  return files;
}

/**
 * 提取文件首行有效注释。
 *
 * @param {string} content 文件内容
 * @returns {string} 注释文本
 */
function extractFirstLineComment(content) {
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#!')) continue;
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('#')) {
      return trimmed
        .replace(/^(\/\/|\/\*|\*|#)\s*/, '')
        .replace(/\*\/$/, '')
        .trim();
    }
  }
  return '';
}

/**
 * 读取全部 skill（按 skills.config.json 分类，含 references 和 scripts 索引）。
 *
 * @returns {Array<{name: string, category: string, description: string, content: string, references: Array<object>, scripts: Array<object>, hasReferences: boolean, hasScripts: boolean}>} skill 列表
 */
function buildSkills() {
  const config = JSON.parse(fs.readFileSync(path.join(SKILLS_DIR, 'skills.config.json'), 'utf8'));
  const categoryOf = {};
  for (const [category, skills] of Object.entries(config.categories || {})) {
    for (const skill of skills || []) {
      if (!categoryOf[skill]) categoryOf[skill] = category;
    }
  }

  const skills = [];
  for (const entry of fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(SKILLS_DIR, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillPath)) continue;
    const content = fs.readFileSync(skillPath, 'utf8');

    const refDir = path.join(SKILLS_DIR, entry.name, 'references');
    const references = fs.existsSync(refDir)
      ? readSkillDirFiles(refDir, refDir)
          .filter(f => f.path.endsWith('.md'))
          .map(f => ({ path: f.path, content: f.content }))
      : [];

    const scriptDir = path.join(SKILLS_DIR, entry.name, 'scripts');
    const scripts = fs.existsSync(scriptDir)
      ? readSkillDirFiles(scriptDir, scriptDir).map(f => ({
          path: f.path,
          size: f.size,
          firstLineComment: extractFirstLineComment(f.content),
          content: f.content,
        }))
      : [];

    const hasScripts = scripts.length > 0;

    skills.push({
      name: entry.name,
      category: categoryOf[entry.name] || 'other',
      description: content.match(/^description:\s*(.+)$/m)?.[1]?.trim() || '',
      content: stripFrontmatter(content),
      references,
      scripts,
      hasReferences: references.length > 0,
      hasScripts,
      requiresLocalInstall: hasScripts,
    });
  }
  return skills;
}

/**
 * 从 Markdown 原文提取标题（优先 frontmatter title，其次一级标题）。
 *
 * @param {string} raw markdown 原文
 * @param {string} fallback 兜底标题
 * @returns {string} 标题文本
 */
function extractTitleFromMarkdown(raw, fallback) {
  const fmTitle = raw.match(/^---\r?\n[\s\S]*?^title:\s*['"]?([^\r\n'"]+)['"]?$/m)?.[1]?.trim();
  if (fmTitle) return fmTitle;
  const h1 = stripFrontmatter(raw)
    .match(/^#\s+(.+)$/m)?.[1]
    ?.trim();
  return h1 || fallback;
}

/**
 * 截取更新日志前 N 个版本记录，避免历史全量日志过度膨胀索引体积。
 *
 * @param {string} raw changelog markdown 原文
 * @param {number} [maxReleases=MAX_CHANGELOG_RELEASES] 保留版本数
 * @returns {string} 精简后的正文
 */
function extractRecentChangelog(raw, maxReleases = MAX_CHANGELOG_RELEASES) {
  const body = stripFrontmatter(raw);
  const lines = body.split(/\r?\n/);
  const releaseIndices = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^##\s+(?:v?\d+\.\d+\.\d+|\[v?\d+\.\d+\.\d+\])/.test(lines[i])) {
      releaseIndices.push(i);
    }
  }
  if (releaseIndices.length <= maxReleases) {
    return body;
  }
  const cutoff = releaseIndices[maxReleases];
  const kept = lines.slice(0, cutoff).join('\n').trim();
  return `${kept}\n\n> 以上为最近 ${maxReleases} 个版本记录，完整历史请访问在线更新日志。`;
}

/**
 * 组装公开文档站元信息。
 *
 * @param {string} componentsVersion 组件库当前版本
 * @param {string} mcpVersion MCP 当前版本
 * @param {string} skillsVersion Skills 当前版本
 * @returns {object} 站点与包元信息
 */
function buildSiteInfo(componentsVersion, mcpVersion, skillsVersion) {
  return {
    docsBaseUrl: DOCS_BASE_URL,
    ecosystemUrl: ECOSYSTEM_URL,
    repositoryUrl: REPOSITORY_URL,
    llmsUrl: `${DOCS_BASE_URL}/llms.txt`,
    llmsFullUrl: `${DOCS_BASE_URL}/llms-full.txt`,
    npmScope: '@yss-ui',
    localDevCommand: 'pnpm dev',
    versions: {
      components: componentsVersion,
      mcp: mcpVersion,
      skills: skillsVersion,
    },
  };
}

/**
 * 构建指南、在线地址入口、生态资源与近期更新日志索引。
 *
 * @param {object} sidebar Dumi sidebar 配置
 * @param {object} siteInfo 站点元信息
 * @returns {Array<{id: string, type: string, link: string, url: string, title: string, category: string, keywords: string, doc: string}>} 指南条目列表
 */
function buildGuides(sidebar, siteInfo) {
  const guides = [];
  const seenFiles = new Set();

  // 1. 内置在线文档地址与常用入口速查页，确保提问网址/仓库/CLI 时稳定命中
  const siteLinksDoc = [
    '# YSS UI 在线文档地址与常用入口',
    '',
    '## 在线文档与站点地址',
    '',
    `- **YSS UI 在线文档站首页**：${siteInfo.docsBaseUrl}/`,
    `- **快速开始与指南**：${siteInfo.docsBaseUrl}/guide`,
    `- **安装指南**：${siteInfo.docsBaseUrl}/guide/installation`,
    `- **组件文档总览**：${siteInfo.docsBaseUrl}/components`,
    `- **Hooks 文档**：${siteInfo.docsBaseUrl}/hooks`,
    `- **Utils 工具文档**：${siteInfo.docsBaseUrl}/utils`,
    `- **AI Skills 技能文档**：${siteInfo.docsBaseUrl}/skills`,
    `- **MCP Server 集成指南**：${siteInfo.docsBaseUrl}/guide/mcp`,
    `- **版本更新日志**：${siteInfo.docsBaseUrl}/changelog`,
    `- **YSS 体系官网**：${siteInfo.ecosystemUrl}`,
    `- **GitHub 开源仓库**：${siteInfo.repositoryUrl}`,
    `- **LLMs 索引文件**：${siteInfo.llmsUrl}`,
    `- **LLMs 全量文档**：${siteInfo.llmsFullUrl}`,
    '',
    '## 核心 npm 包与常用命令',
    '',
    `- **核心组件库**：\`@yss-ui/components\`（当前索引版本 v${siteInfo.versions.components}）`,
    `- **配套包**：\`@yss-ui/hooks\`、\`@yss-ui/utils\`、\`@yss-ui/theme\`、\`@yss-ui/create\`、\`@yss-ui/mcp\`（v${siteInfo.versions.mcp}）、\`@yss-ui/skills\`（v${siteInfo.versions.skills}）、\`@yss-ui/skills-cli\``,
    '- **新建微应用工程**：`pnpm create yss-app` 或 `npx @yss-ui/create`',
    '- **一键安装 MCP 到 IDE**：`npx -y @yss-ui/mcp install`',
    '- **同步官方开发 Skills**：`npx -y @yss-ui/skills-cli sync`',
    `- **组件库源码仓库本地启动文档站**：\`${siteInfo.localDevCommand}\`（非 \`pnpm docs:dev\`）`,
    '',
    '## 反馈与社区',
    '',
    `- **GitHub Issues**：${siteInfo.repositoryUrl}/issues`,
    `- **源码仓库**：${siteInfo.repositoryUrl}`,
  ].join('\n');

  guides.push({
    id: 'site-links',
    type: 'guide',
    link: '/',
    url: `${siteInfo.docsBaseUrl}/`,
    title: 'YSS UI 在线文档地址与常用入口',
    category: '在线地址与入口',
    keywords:
      '文档地址 在线地址 在线文档 官网 网站 网址 链接 URL github 仓库 npm llms llms.txt 本地启动 pnpm dev 安装 命令 入口',
    doc: siteLinksDoc,
  });

  // 2. 按 Dumi /guide sidebar 顺序收录全部指南
  for (const group of sidebar['/guide'] || []) {
    for (const item of group.children || []) {
      const link = item.link;
      const mdPath = link === '/guide' ? path.join(DOCS_DIR, 'guide', 'index.md') : linkToFilePath(link);
      if (!fs.existsSync(mdPath)) continue;
      seenFiles.add(path.resolve(mdPath));
      const raw = fs.readFileSync(mdPath, 'utf8');
      const id = link === '/guide' ? 'guide-index' : link.replace(/^\/guide\//, '');
      guides.push({
        id,
        type: 'guide',
        link,
        url: `${siteInfo.docsBaseUrl}${link}`,
        title: item.title || extractTitleFromMarkdown(raw, id),
        category: group.title || '指南',
        keywords: `${id} ${item.title || ''} 指南`,
        doc: stripFrontmatter(raw),
      });
    }
  }

  // 3. 补录 docs/guide 目录下未挂入侧边栏但实用的专题指南（大表性能、JSP、故障排查、CI、发版等）
  const guideDir = path.join(DOCS_DIR, 'guide');
  if (fs.existsSync(guideDir)) {
    const extraFiles = fs
      .readdirSync(guideDir, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.md'))
      .map(entry => entry.name)
      .sort();

    for (const fileName of extraFiles) {
      const fullPath = path.resolve(guideDir, fileName);
      if (seenFiles.has(fullPath)) continue;
      seenFiles.add(fullPath);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const slug = fileName.replace(/\.md$/, '');
      const id = slug === 'index' ? 'guide-index' : slug;
      const link = slug === 'index' ? '/guide' : `/guide/${slug}`;
      const title = extractTitleFromMarkdown(raw, slug);
      guides.push({
        id,
        type: 'guide',
        link,
        url: `${siteInfo.docsBaseUrl}${link}`,
        title,
        category: '专题与排查指南',
        keywords: `${slug} ${title} 指南 排查`,
        doc: stripFrontmatter(raw),
      });
    }
  }

  // 4. 收录 docs/resources.md（Formily 生态与常用平台入口）
  const resourcesPath = path.join(DOCS_DIR, 'resources.md');
  if (fs.existsSync(resourcesPath)) {
    const raw = fs.readFileSync(resourcesPath, 'utf8');
    guides.push({
      id: 'resources',
      type: 'guide',
      link: '/resources',
      url: `${siteInfo.docsBaseUrl}/resources`,
      title: extractTitleFromMarkdown(raw, '生态资源与常用入口'),
      category: '在线地址与入口',
      keywords: '资源 入口 formily 文档 雨燕 官网 链接',
      doc: stripFrontmatter(raw),
    });
  }

  // 5. 收录各包近期更新日志摘要（每包最近 8 个版本）
  const changelogSpecs = [
    {
      file: 'components.md',
      id: 'changelog-components',
      link: '/changelog/components',
      title: 'Components 组件库更新日志',
    },
    { file: 'hooks.md', id: 'changelog-hooks', link: '/changelog/hooks', title: 'Hooks 更新日志' },
    { file: 'utils.md', id: 'changelog-utils', link: '/changelog/utils', title: 'Utils 工具库更新日志' },
    { file: 'create.md', id: 'changelog-create', link: '/changelog/create', title: 'Create 脚手架更新日志' },
    { file: 'skills.md', id: 'changelog-skills', link: '/changelog/skills', title: 'Skills 技能更新日志' },
    { file: 'mcp.md', id: 'changelog-mcp', link: '/changelog/mcp', title: 'MCP 文档服务更新日志' },
  ];

  for (const spec of changelogSpecs) {
    const fullPath = path.join(DOCS_DIR, 'changelog', spec.file);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath, 'utf8');
    guides.push({
      id: spec.id,
      type: 'changelog',
      link: spec.link,
      url: `${siteInfo.docsBaseUrl}${spec.link}`,
      title: spec.title,
      category: '更新日志',
      keywords: `${spec.id} ${spec.title} changelog 更新日志 版本 发布 变更`,
      doc: extractRecentChangelog(raw, MAX_CHANGELOG_RELEASES),
    });
  }

  return guides;
}

/**
 * 从 packages/skills/rules/ 生成 MCP 使用的 codegenRules 规则文本。
 *
 * @param {string} [rulesDir] 规则源目录绝对路径
 * @returns {string} 渲染后的代码生成规则 Markdown
 */
function buildCodegenRules(rulesDir = path.join(ROOT_DIR, 'packages/skills/rules')) {
  return render('mcp-codegen', { rulesDir });
}

/** 构建索引并写入 data/index.json。 */
function main() {
  const sidebar = getDumiConfig().themeConfig.sidebar || {};
  const componentsPackage = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'packages/components/package.json'), 'utf8')
  );
  const mcpPackage = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  const skillsPackage = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'packages/skills/package.json'), 'utf8'));
  const consumptionPolicy = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'packages/components/consumption-policy.json'), 'utf8')
  );
  const vitePeer = componentsPackage.peerDependencies?.vite;
  if (!vitePeer || consumptionPolicy.plugin?.vitePeer !== vitePeer) {
    throw new Error(
      `消费契约中的 plugin.vitePeer 必须与 package.json peerDependencies.vite 一致：${consumptionPolicy.plugin?.vitePeer} !== ${vitePeer}`
    );
  }

  // 1. 提取组件 Schema 字典
  let schemas = {};
  try {
    const { generateSchemas } = require('./generate-schemas');
    schemas = generateSchemas();
  } catch (err) {
    console.warn('⚠️ 生成组件 schemas 失败，尝试读取已有 schemas.json:', err.message);
    const schemasPath = path.join(__dirname, '../data/schemas.json');
    if (fs.existsSync(schemasPath)) {
      schemas = JSON.parse(fs.readFileSync(schemasPath, 'utf8'));
    }
  }

  // 2. 读取 coverage 矩阵快照
  let coverage = null;
  const coveragePath = path.join(__dirname, '../data/coverage-summary.json');
  if (fs.existsSync(coveragePath)) {
    try {
      coverage = JSON.parse(fs.readFileSync(coveragePath, 'utf8'));
    } catch (e) {
      console.warn('⚠️ 读取 coverage-summary.json 快照失败:', e.message);
    }
  }

  const siteInfo = buildSiteInfo(componentsPackage.version, mcpPackage.version, skillsPackage.version);
  const guides = buildGuides(sidebar, siteInfo);

  const index = {
    generatedAt: new Date().toISOString(),
    componentsVersion: componentsPackage.version,
    siteInfo,
    entries: [
      ...buildEntries(sidebar['/components'], 'component'),
      ...buildEntries(sidebar['/hooks'], 'hook'),
      ...buildEntries(sidebar['/utils'], 'util'),
    ],
    guides,
    skills: buildSkills(),
    codegenRules: buildCodegenRules(),
    consumptionContract: {
      ...consumptionPolicy,
      componentsVersion: componentsPackage.version,
      peerDependencies: { vite: vitePeer },
      plugin: { ...consumptionPolicy.plugin, vitePeer },
      subpaths: Object.keys(componentsPackage.exports),
    },
    schemas,
    coverage,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(index), 'utf8');

  const size = (fs.statSync(OUTPUT_PATH).size / 1024).toFixed(0);
  const demoCount = index.entries.reduce((sum, entry) => sum + entry.demos.length, 0);
  const schemaCount = Object.keys(index.schemas || {}).length;
  console.log(
    `✅ 已生成索引: ${index.entries.length} 个组件/Hook/工具条目（${demoCount} 个 demo、${schemaCount} 个 Schema）、${index.guides.length} 个指南/日志条目、${index.skills.length} 个 skill，共 ${size} KB`
  );
  console.log(`   -> ${path.relative(ROOT_DIR, OUTPUT_PATH)}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildCodegenRules,
  buildGuides,
  buildSiteInfo,
  extractRecentChangelog,
};
