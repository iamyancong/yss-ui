/**
 * MCP 工具定义与处理器：全部基于本地索引，零网络、确定性。
 */

const { DocStore, needsLocalInstall } = require('./store');
const { encodeToon } = require('./toon');
const { normalizePreviewPayload } = require('./preview-validator');

/** 通用可选格式参数定义（默认 markdown，传 toon 返回紧凑表格式）。 */
const FORMAT_PROP = {
  type: 'string',
  enum: ['markdown', 'toon'],
  description: '返回格式：markdown（默认）或 toon（紧凑表格式，可节省约 45%~60% Context Token）',
};

/** 工具定义（tools/list 返回的 JSON Schema）。 */
const TOOL_DEFINITIONS = [
  {
    name: 'get_consumption_contract',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      '查询单包安装、根入口导入、样式与官方 Vite 插件契约。传 componentsVersion 核对目标版本；未知版本不推断新能力。',
    inputSchema: {
      type: 'object',
      properties: { componentsVersion: { type: 'string', description: '目标项目实际安装的 components 精确版本' } },
      additionalProperties: false,
    },
  },
  {
    name: 'list_components',
    description:
      '列出 YSS UI 全部组件、Hooks 与工具函数（名称、说明、文档路径）。生成业务代码前先用它确认组件真实存在，禁止虚构 Y 前缀组件。',
    inputSchema: { type: 'object', properties: { format: FORMAT_PROP }, additionalProperties: false },
  },
  {
    name: 'get_component_docs',
    description:
      '获取指定组件/Hook/工具函数或专题指南的文档。组件默认返回 API 章节（props/events/slots/methods）；section=full 返回完整文档；也支持传入指南 id（如 site-links、installation、table-perf-handbook、troubleshooting、changelog-components）读取全文。写任何 YSS UI 组件配置前必查，不要凭记忆猜配置项。',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description:
            '组件名或指南标识，支持 YTable / y-table / table / 表格 / useTableHeight / site-links / installation 等写法',
        },
        section: {
          type: 'string',
          enum: ['api', 'full'],
          description: '返回范围：api（默认，仅 API 章节）或 full（完整文档）',
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_demo',
    description:
      '获取组件官方 Demo 的完整源码（index.vue、hooks、样式）。不传 demo 参数时列出该组件全部可用 Demo。实现表单三态、回显、可编辑表格等场景前，先对照官方 Demo 的标准写法。',
    inputSchema: {
      type: 'object',
      properties: {
        component: { type: 'string', description: '组件名（同 get_component_docs 的 name）' },
        demo: { type: 'string', description: 'Demo 标识（由不传该参数时返回的列表获得）' },
      },
      required: ['component'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_docs',
    description:
      '按关键词在全部组件文档、官方指南（含在线文档地址、安装与 npm 源、微应用脚手架、大表性能优化、JSP 接入、常见问题排查）、近期版本更新日志与 Skills 中做全文搜索（支持中文），返回最相关章节片段。查文档地址、安装配置、排查问题或不确定归属时优先调用。',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '查询语句，如 "文档在线地址" / "安装" / "表单编辑回显" / "大表性能" / "editConfig"',
        },
        limit: { type: 'number', description: '返回条数，默认 5' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_skills',
    description: '列出全部 YSS UI 开发 Skills（技能规范）及其触发场景描述。',
    inputSchema: { type: 'object', properties: { format: FORMAT_PROP }, additionalProperties: false },
  },
  {
    name: 'get_skill',
    description:
      '获取指定 Skill 的完整内容（触发条件、硬约束、标准代码骨架、失败兜底）。支持通过 include 包含 references 参考文档与 scripts 辅助脚本，或通过 file 直接读取指定附属文件内容。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Skill 名称，如 page-form-module、ytable-usage' },
        include: {
          type: 'array',
          items: { type: 'string', enum: ['references', 'scripts'] },
          description: '可选附带内容：references（参考文档全文）、scripts（辅助脚本清单与内容）',
        },
        file: {
          type: 'string',
          description:
            '可选：指定读取 references/ 或 scripts/ 下的具体文件相对路径（如 "references/hooks-map.md" 或 "scripts/create.mjs"）',
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_codegen_rules',
    description:
      '获取 YSS UI 业务代码生成硬规则（样式导入、SFC 结构、主题 Token、大数精度等强制约定）。生成任何业务代码前必读一次。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_component_schema',
    description:
      '获取组件的精确结构化 JSON Schema 元数据（Props 约束、枚举值、默认值、Emits、Slots）。生成业务配置前先查此工具，杜绝属性名幻觉。',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: '组件名，支持 YTable / y-table / table / Button / edit-table 等写法',
        },
        detail: {
          type: 'string',
          enum: ['core', 'all'],
          description: '返回深度：core（默认，仅组件自有核心配置）或 all（含底层第三方库透传配置）',
        },
        format: FORMAT_PROP,
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_test_coverage',
    description:
      '获取组件库自动化测试覆盖率矩阵与模块健康度。支持按组件查询覆盖率指标与单测文件清单，不传组件名时返回全库概览与待补测试清单。',
    inputSchema: {
      type: 'object',
      properties: {
        component: {
          type: 'string',
          description: '组件或模块名，如 table / button / useUrlState，不传则返回总体大盘',
        },
        format: FORMAT_PROP,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'preview_yss_schema',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      '在支持 MCP Apps（ui://）的宿主（Antigravity / Cursor / Claude 等）内打开交互式 YSS 实时预览卡片，实时渲染并体检 YFormily 三态表单与 YTable 列表配置，支持修改字段后同步回对话上下文；空参调用展示官方交互模板。',
    _meta: {
      ui: {
        resourceUri: 'ui://yss-ui/preview.html',
      },
      'ui/resourceUri': 'ui://yss-ui/preview.html',
      'com.google.antigravity/ui': {
        entrypoints: [{ type: 'aux_pane', title: 'YSS Preview' }],
      },
    },
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['auto', 'formily', 'table'],
          description: '预览视图模式：auto（默认自动识别）、formily 或 table',
        },
        title: { type: 'string', description: '预览卡片标题' },
        mode: {
          type: 'number',
          enum: [0, 1, 2],
          description: 'YFormily 表单模式：0 新增、1 编辑、2 查看',
        },
        schema: { type: 'object', description: 'YFormily JSON Schema 配置对象' },
        initialValues: { type: 'object', description: 'YFormily 表单初始值/回显数据' },
        columns: { type: 'array', description: 'YTable 列定义数组（YTableColumn[]）' },
        actionConfig: { type: 'object', description: 'YTable 操作列配置（createActionConfig 结构）' },
        pagination: { description: 'YTable 分页配置对象，或传 false 关闭分页' },
        dataSource: { type: 'array', description: 'YTable 示例数据行数组' },
      },
      additionalProperties: true,
    },
  },
];

/**
 * 渲染 Demo 源码为带文件头的 markdown。
 *
 * @param {object} demo demo 条目
 * @returns {string} markdown 文本
 */
function renderDemo(demo) {
  const parts = [`# Demo: ${demo.id}${demo.title ? ` — ${demo.title}` : ''}`];
  for (const file of demo.files) {
    const lang = file.path.split('.').pop();
    parts.push(`\n## ${file.path}\n\n\`\`\`${lang}\n${file.content}\n\`\`\``);
  }
  return parts.join('\n');
}

/** 返回索引版本和业务消费说明，避免把文档站 Demo 当作业务构建配置。 */
const consumptionNotice = store =>
  `> 索引组件版本：${store.index.componentsVersion || '未知'}。业务默认单包、根入口具名导入与局部注册；子路径可选。文档站 Demo 样式不等于业务配置。新插件能力请用 get_consumption_contract 核对目标安装版本及 exports。\n\n`;

/**
 * 组件相关的可选（opt-in）能力说明，来自消费契约 optionalFeatures。
 * 例如 FilePreview 的实验性 pptx：默认不启用，需要业务项目安装可选 peer 并显式注册。
 *
 * @param {DocStore} store 文档索引仓库
 * @param {string[]} ids 组件 id / schema 名
 * @returns {string} markdown 段落，没有相关能力时为空字符串
 */
const optionalFeatureNotes = (store, ids) => {
  const features = (store.index.consumptionContract?.optionalFeatures || []).filter(feature =>
    (feature.components || []).some(id => ids.includes(id))
  );
  if (features.length === 0) return '';
  const blocks = features.map(feature =>
    [
      `### ${feature.id}（${feature.status === 'experimental' ? '实验性，' : ''}默认不启用，自 ${feature.introducedIn} 起）`,
      '',
      `- 何时启用：${feature.when}`,
      `- 子路径：\`${feature.subpath}\`，导出 ${feature.exports.map(name => `\`${name}\``).join('、')}`,
      ...feature.steps.map((step, i) => `- 第 ${i + 1} 步：${step}`),
      ...feature.doNot.map(rule => `- 禁止：${rule}`),
      `- 表现：${feature.behavior}`,
      `- 注意：${feature.caveats}`,
    ].join('\n')
  );
  return `\n\n---\n## 可选能力（opt-in）\n\n${blocks.join('\n\n')}`;
};

/**
 * 执行工具调用，返回文本与可选的 structuredContent（供 MCP Apps 渲染）。
 *
 * @param {DocStore} store 文档索引仓库
 * @param {string} name 工具名
 * @param {object} args 工具入参
 * @returns {{ text: string, structuredContent?: object }} 结构化调用结果
 */
function handleToolCallResult(store, name, args = {}) {
  if (name === 'preview_yss_schema') {
    const payload = normalizePreviewPayload(args);
    const errCount = payload.diagnostics.filter(d => d.level === 'error').length;
    const warnCount = payload.diagnostics.filter(d => d.level === 'warn').length;
    const summaryLines = [
      `# YSS UI 交互预览：${payload.title}`,
      '',
      `- 当前视图：\`${payload.activeTab}\`（支持在预览卡片中自由切换 Formily 三态 / Table / 代码骨架）`,
      `- 静态反模式体检：${errCount} 个错误，${warnCount} 个警告`,
    ];
    if (payload.diagnostics.length > 0) {
      summaryLines.push('', '## 体检发现');
      for (const item of payload.diagnostics) {
        summaryLines.push(
          `- [${item.level.toUpperCase()}][${item.code}] ${item.message}${item.fix ? ` 建议：${item.fix}` : ''}`
        );
      }
    }
    return { text: summaryLines.join('\n'), structuredContent: payload };
  }
  return { text: handleToolCall(store, name, args) };
}

/**
 * 执行工具调用。
 *
 * @param {DocStore} store 文档索引仓库
 * @param {string} name 工具名
 * @param {object} args 工具入参
 * @returns {string} 文本结果
 */
function handleToolCall(store, name, args = {}) {
  switch (name) {
    case 'list_components': {
      if (args.format === 'toon') {
        const items = store.index.entries.map(entry => ({
          id: entry.id,
          type: entry.type,
          title: entry.title,
          category: entry.category || '-',
          demos: entry.demos.length,
          coverage: store.getComponentCoveragePct(entry.id) || '-',
        }));
        return encodeToon({
          componentsVersion: store.index.componentsVersion || 'unknown',
          total: items.length,
          items,
        });
      }
      const groups = {
        component: '## 组件（@yss-ui/components）',
        hook: '## Hooks（@yss-ui/hooks）',
        util: '## 工具函数（@yss-ui/utils）',
      };
      const docsUrlPart = store.index.siteInfo?.docsBaseUrl ? `，在线文档：${store.index.siteInfo.docsBaseUrl}/` : '';
      const lines = [`YSS UI v${store.index.componentsVersion}（索引生成于 ${store.index.generatedAt}${docsUrlPart}）`];
      for (const [type, title] of Object.entries(groups)) {
        const entries = store.index.entries.filter(entry => entry.type === type);
        if (entries.length === 0) continue;
        lines.push('', title, '');
        for (const entry of entries) {
          const covPct = store.getComponentCoveragePct(entry.id);
          const covTag = covPct ? `，测试覆盖: ${covPct}` : '';
          lines.push(
            `- ${entry.title}（id: ${entry.id}，分类: ${entry.category}，demos: ${entry.demos.length}${covTag}）`
          );
        }
      }
      return lines.join('\n');
    }

    case 'get_consumption_contract': {
      const contract = store.index.consumptionContract;
      if (!contract) return '当前索引未包含消费契约，请升级 MCP 并核对已安装组件库 exports；不要推断新插件可用。';
      const version = args.componentsVersion;
      if (!version) return consumptionNotice(store) + JSON.stringify(contract, null, 2);
      const legacy = contract.verifiedLegacyVersions?.[version];
      if (legacy)
        return JSON.stringify(
          {
            componentsVersion: version,
            defaultImport: contract.defaultImport,
            subpaths: legacy,
            pluginAvailable: false,
            guidance: contract.legacy,
            agentRules: contract.agentRules,
          },
          null,
          2
        );
      if (version === contract.componentsVersion && contract.subpaths?.includes('./vite'))
        return JSON.stringify(contract, null, 2);
      return `版本 ${version} 未经当前索引验证；请读取目标 package.json 的 exports 与 consumption.json，不自动迁移或推荐新插件。`;
    }

    case 'get_component_docs': {
      const entry = store.resolveEntry(args.name);
      if (!entry) {
        const guide = store.resolveGuide(args.name);
        if (guide) {
          const guideLink = guide.url ? `> 在线文档：${guide.url}\n\n` : '';
          return `${guideLink}# ${guide.title}\n\n${guide.doc}`;
        }
        return `未找到 "${args.name}"。请先用 list_components 查看真实存在的组件——不要使用虚构组件。`;
      }
      const docsBaseUrl = store.index.siteInfo?.docsBaseUrl;
      const entryUrlLine = docsBaseUrl && entry.link ? `> 在线文档：${docsBaseUrl}${entry.link}\n\n` : '';
      const demoList = entry.demos.length
        ? `\n\n---\n可用 Demo（用 get_demo 获取源码）:\n${entry.demos.map(demo => `- ${demo.id}${demo.title ? `: ${demo.title}` : ''}`).join('\n')}`
        : '';
      const optional = optionalFeatureNotes(store, [entry.id]);
      if ((args.section || 'api') === 'full') {
        return consumptionNotice(store) + `# ${entry.title}\n\n${entryUrlLine}${entry.doc}${optional}${demoList}`;
      }
      const api = DocStore.extractSection(entry.doc, 'API');
      if (!api) {
        return (
          consumptionNotice(store) +
          `# ${entry.title}\n\n${entryUrlLine}（该文档没有独立 API 章节，返回完整文档）\n\n${entry.doc}${optional}${demoList}`
        );
      }
      return consumptionNotice(store) + `# ${entry.title}\n\n${entryUrlLine}${api}${optional}${demoList}`;
    }

    case 'get_demo': {
      const entry = store.resolveEntry(args.component);
      if (!entry) {
        return `未找到组件 "${args.component}"。请先用 list_components 确认组件名。`;
      }
      if (!args.demo) {
        if (entry.demos.length === 0) return `${entry.title} 没有独立 Demo，请用 get_component_docs 查看文档内示例。`;
        return (
          consumptionNotice(store) +
          `${entry.title} 的可用 Demo:\n${entry.demos.map(demo => `- ${demo.id}${demo.title ? `: ${demo.title}` : ''}`).join('\n')}`
        );
      }
      const wanted = String(args.demo).toLowerCase();
      const demo =
        entry.demos.find(item => item.id.toLowerCase() === wanted) ||
        entry.demos.find(item => item.id.toLowerCase().includes(wanted));
      if (!demo) {
        return `未找到 Demo "${args.demo}"。可用: ${entry.demos.map(item => item.id).join(', ') || '（无）'}`;
      }
      return consumptionNotice(store) + renderDemo(demo);
    }

    case 'search_docs': {
      const hits = store.search(args.query, Math.min(Math.max(Number(args.limit) || 5, 1), 20));
      if (hits.length === 0) {
        return `没有找到与 "${args.query}" 相关的内容。请换用组件名或配置项关键词，或用 list_components 浏览。`;
      }
      return hits
        .map((hit, i) => {
          const isTruncated = hit.truncated !== undefined ? hit.truncated : hit.snippet.length >= 400;
          return `## ${i + 1}. ${hit.source} > ${hit.heading}（相关度 ${hit.score.toFixed(2)}）\n\n${hit.snippet}${isTruncated ? '\n…（截断，用 get_component_docs / get_skill 看全文）' : ''}`;
        })
        .join('\n\n');
    }

    case 'list_skills': {
      if (args.format === 'toon') {
        const skills = store.index.skills.map(skill => ({
          name: skill.name,
          category: skill.category,
          refs: skill.references?.length || 0,
          scripts: skill.scripts?.length || 0,
          localInstall: needsLocalInstall(skill),
          description: skill.description,
        }));
        return encodeToon({ total: skills.length, skills });
      }
      const byCategory = new Map();
      for (const skill of store.index.skills) {
        if (!byCategory.has(skill.category)) byCategory.set(skill.category, []);
        byCategory.get(skill.category).push(skill);
      }
      const lines = [];
      for (const [category, skills] of byCategory) {
        lines.push(`## ${category}`, '');
        for (const skill of skills) {
          const tags = [];
          if (skill.hasReferences || (skill.references && skill.references.length > 0)) {
            tags.push(`references: ${skill.references?.length || 1}`);
          }
          if (skill.hasScripts || (skill.scripts && skill.scripts.length > 0)) {
            tags.push(`scripts: ${skill.scripts?.length || 1}`);
          }
          if (needsLocalInstall(skill)) {
            tags.push('需本地安装 Skills');
          }
          const tagSuffix = tags.length > 0 ? ` [${tags.join(', ')}]` : '';
          lines.push(`- ${skill.name}${tagSuffix}: ${skill.description}`);
        }
        lines.push('');
      }
      return lines.join('\n').trim();
    }

    case 'get_skill': {
      const wanted = String(args.name || '')
        .toLowerCase()
        .trim();
      const skill =
        store.index.skills.find(item => item.name === wanted) ||
        store.index.skills.find(item => item.name.includes(wanted));
      if (!skill) {
        return `未找到 Skill "${args.name}"。用 list_skills 查看全部可用 Skill。`;
      }

      if (args.file) {
        const cleanFile = String(args.file)
          .replace(/^\.?\/+/, '')
          .replace(/\\/g, '/');
        const refTarget = cleanFile.replace(/^references\//, '');
        const refFile = (skill.references || []).find(r => r.path === cleanFile || r.path === refTarget);
        if (refFile) {
          return `# Skill: ${skill.name} > references/${refFile.path}\n\n${refFile.content}`;
        }
        const scriptTarget = cleanFile.replace(/^scripts\//, '');
        const scriptFile = (skill.scripts || []).find(s => s.path === cleanFile || s.path === scriptTarget);
        if (scriptFile) {
          const lang = scriptFile.path.split('.').pop() || '';
          return `# Skill: ${skill.name} > scripts/${scriptFile.path} (${scriptFile.size} bytes)\n\n\`\`\`${lang}\n${scriptFile.content}\n\`\`\``;
        }
        const available = [
          ...(skill.references || []).map(r => `references/${r.path}`),
          ...(skill.scripts || []).map(s => `scripts/${s.path}`),
        ];
        return `未找到 Skill "${skill.name}" 下的文件 "${args.file}"。可用附属文件:\n${available.map(f => `- ${f}`).join('\n') || '（无附属文件）'}`;
      }

      let banner = '';
      if (needsLocalInstall(skill)) {
        const entryScript =
          skill.scripts?.find(s => s.path === 'create.mjs' || !s.path.includes('/')) || skill.scripts?.[0];
        const mainScript = entryScript ? `scripts/${entryScript.path}` : '内置脚本';
        if (skill.name === 'yss-create-microapp') {
          banner =
            `> ⚠️ **前置提示**：本 Skill 依赖脚手架 CLI 或本地脚本 \`${mainScript}\`，MCP 仅提供规范说明，无法直接执行命令或生成文件。\n` +
            `> - **推荐方式（免装 Skills）**：优先使用官方 CLI 创建项目，例如：\`npx @yss-ui/create "<appName>" --name-zh "<中文名>" --target-dir "<目录>" --yes --json\`；\n` +
            `> - **脚本方式（需本地文件）**：若需使用内置脚本 \`${mainScript}\`，执行前先确认本地项目（如 \`.agents/skills/${skill.name}/\`、\`.agent/skills/${skill.name}/\`、\`.cursor/skills/${skill.name}/\`）或全局目录中对应文件存在；不存在时再运行 \`npx -y @yss-ui/skills-cli sync\` 安装，**禁止自行编写替代脚本**。\n\n`;
        } else {
          banner =
            `> ⚠️ **前置提示**：本 Skill 依赖本地脚本 \`${mainScript}\`，MCP 仅提供规范说明，无法直接执行命令或生成文件。\n` +
            `> 执行前先确认本地项目（如 \`.agents/skills/${skill.name}/\`、\`.agent/skills/${skill.name}/\`、\`.cursor/skills/${skill.name}/\`）或全局目录中对应文件存在；不存在时请先运行 \`npx -y @yss-ui/skills-cli sync\` 安装 Skills，**禁止自行编写替代脚本**。\n\n`;
        }
      }

      let output = `${banner}# Skill: ${skill.name}\n\n> ${skill.description}\n\n${skill.content}`;
      const includes = Array.isArray(args.include) ? args.include : [];

      if (includes.includes('references') && skill.references && skill.references.length > 0) {
        output += '\n\n---\n## 📚 参考文档（References）\n';
        for (const ref of skill.references) {
          output += `\n### ${ref.path}\n\n${ref.content}\n`;
        }
      }

      if (includes.includes('scripts') && skill.scripts && skill.scripts.length > 0) {
        output += '\n\n---\n## 🛠️ 辅助脚本（Scripts）\n';
        for (const s of skill.scripts) {
          const desc = s.firstLineComment ? ` - ${s.firstLineComment}` : '';
          const lang = s.path.split('.').pop() || '';
          output += `\n### ${s.path} (${s.size} bytes)${desc}\n\n\`\`\`${lang}\n${s.content}\n\`\`\`\n`;
        }
      }

      const metaParts = [];
      if (!includes.includes('references') && skill.references && skill.references.length > 0) {
        metaParts.push(
          `参考文档: ${skill.references.map(r => r.path).join(', ')}（传 include: ["references"] 或 file: "..." 查看）`
        );
      }
      if (!includes.includes('scripts') && skill.scripts && skill.scripts.length > 0) {
        metaParts.push(
          `辅助脚本: ${skill.scripts.map(s => `${s.path} (${s.size}B)`).join(', ')}（传 include: ["scripts"] 或 file: "..." 查看）`
        );
      }
      if (metaParts.length > 0) {
        output += `\n\n---\n> 💡 附属资源:\n> - ${metaParts.join('\n> - ')}`;
      }

      return output;
    }

    case 'get_codegen_rules': {
      return consumptionNotice(store) + `# YSS UI 业务代码生成硬规则\n\n${store.index.codegenRules}`;
    }

    case 'get_component_schema': {
      const schema = store.getComponentSchema(args.name);
      if (!schema) {
        return `未找到组件 "${args.name}" 的 Schema 定义。请先使用 list_components 确认真实存在的组件名称（支持 YTable、Button、edit-table 等）。`;
      }
      const isDetailAll = args.detail === 'all';
      const props = Object.values(schema.props || {}).filter(p => isDetailAll || p.isCore);

      if (args.format === 'toon') {
        const compact = {
          name: schema.name,
          file: schema.file,
          propsCount: schema.propsCount,
          shownProps: props.length,
          props: props.map(p => ({
            name: p.name,
            tsType: p.tsType || '-',
            type: p.type || '-',
            default: p.default || '-',
            required: Boolean(p.required),
            desc: p.description || '-',
          })),
          emits: (schema.emits || []).map(e => ({ name: e.name, type: e.type || '-', desc: e.description || '-' })),
          slots: (schema.slots || []).map(s => ({ name: s.name, type: s.type || '-', desc: s.description || '-' })),
        };
        return encodeToon(compact) + optionalFeatureNotes(store, [schema.name]);
      }

      const lines = [
        `# ${schema.name} 组件 Schema`,
        '',
        `> 源码文件: \`${schema.file}\` | 总属性数: ${schema.propsCount} | 当前展示: ${props.length} 项（${isDetailAll ? '包含底层透传属性' : '仅核心自有属性，传 detail="all" 查看底层透传'}）`,
        '',
        '## Props 配置项',
        '',
        '| 属性名 | TS 类型 | 基础类型 | 默认值 | 必填 | 说明 |',
        '| :--- | :--- | :--- | :--- | :--- | :--- |',
      ];

      for (const prop of props) {
        const def = prop.default ? `\`${prop.default}\`` : '-';
        const req = prop.required ? '✅ 必填' : '可选';
        const ts = `\`${prop.tsType}\``;
        lines.push(`| **${prop.name}** | ${ts} | \`${prop.type}\` | ${def} | ${req} | ${prop.description || '-'} |`);
      }

      if (schema.emits && schema.emits.length > 0) {
        lines.push('', '## Emits 事件', '', '| 事件名 | 参数签名 | 说明 |', '| :--- | :--- | :--- |');
        for (const ev of schema.emits) {
          lines.push(`| **${ev.name}** | \`${ev.type}\` | ${ev.description || '-'} |`);
        }
      }

      if (schema.slots && schema.slots.length > 0) {
        lines.push('', '## Slots 插槽', '', '| 插槽名 | 参数签名 | 说明 |', '| :--- | :--- | :--- |');
        for (const sl of schema.slots) {
          lines.push(`| **${sl.name}** | \`${sl.type}\` | ${sl.description || '-'} |`);
        }
      }

      return lines.join('\n') + optionalFeatureNotes(store, [schema.name]);
    }

    case 'get_test_coverage': {
      const cov = store.getCoverage(args.component);
      if (!cov) {
        return args.component
          ? `未找到模块 "${args.component}" 的测试覆盖率信息。请使用 list_components 确认名称。`
          : '暂无测试覆盖率数据。请在仓库执行 pnpm test:coverage 后重新构建索引。';
      }

      if (args.format === 'toon') {
        if (cov.module) {
          const mod = cov.module;
          return encodeToon({
            package: cov.package,
            name: mod.name,
            linesPct: mod.lines.pct,
            branchesPct: mod.branches.pct,
            functionsPct: mod.functions.pct,
            testCount: mod.testCount,
            testFiles: mod.testFiles || [],
          });
        }
        const modules = [];
        for (const pkg of cov.packages || []) {
          for (const mod of pkg.modules || []) {
            modules.push({
              package: pkg.title,
              name: mod.name,
              hasTest: Boolean(mod.hasTest),
              linesPct: mod.lines.pct,
              testCount: mod.testCount,
            });
          }
        }
        return encodeToon({ totalMetrics: cov.totalMetrics || {}, modules });
      }

      if (cov.module) {
        const mod = cov.module;
        const lines = [
          `# ${mod.name} 测试覆盖率（归属：${cov.package}）`,
          '',
          `- **行覆盖率 (Lines)**: ${mod.lines.pct}% (${mod.lines.covered}/${mod.lines.total})`,
          `- **分支覆盖率 (Branches)**: ${mod.branches.pct}% (${mod.branches.covered}/${mod.branches.total})`,
          `- **函数覆盖率 (Functions)**: ${mod.functions.pct}% (${mod.functions.covered}/${mod.functions.total})`,
          `- **单测文件数**: ${mod.testCount} 个`,
        ];
        if (mod.testFiles && mod.testFiles.length > 0) {
          lines.push('', '## 测试文件列表', ...mod.testFiles.map(f => `- \`${f}\``));
        } else {
          lines.push('', '> ⚠️ 当前模块暂无独立单测文件，建议优先补充测试。');
        }
        return lines.join('\n');
      }

      const lines = ['# YSS UI 自动化测试覆盖率概览', ''];
      if (cov.totalMetrics) {
        lines.push(
          `- 全库行覆盖率: **${cov.totalMetrics.lines}%**`,
          `- 全库分支覆盖率: **${cov.totalMetrics.branches}%**`,
          `- 全库函数覆盖率: **${cov.totalMetrics.functions}%**`,
          `- 全库语句覆盖率: **${cov.totalMetrics.statements}%**`,
          ''
        );
      }
      lines.push('## 待补充测试或低覆盖率清单 (Backlog)', '');
      const backlogs = [];
      for (const pkg of cov.packages || []) {
        for (const mod of pkg.modules || []) {
          if (!mod.hasTest || mod.lines.pct < 50) {
            const reason = !mod.hasTest ? '缺失单测' : `行覆盖率偏低 (${mod.lines.pct}%)`;
            backlogs.push(`- **${mod.name}**（${pkg.title}）：${reason}`);
          }
        }
      }
      if (backlogs.length === 0) {
        lines.push('🎉 全量组件与模块测试状态良好！');
      } else {
        lines.push(...backlogs);
      }
      lines.push(
        '',
        '> 提示：传入 component 参数（如 `get_test_coverage({ component: "table" })`）可查看具体组件的单测文件与明细指标。'
      );
      return lines.join('\n');
    }

    case 'preview_yss_schema': {
      return handleToolCallResult(store, 'preview_yss_schema', args).text;
    }

    default:
      throw new Error(`未知工具: ${name}`);
  }
}

module.exports = { TOOL_DEFINITIONS, handleToolCall, handleToolCallResult };
