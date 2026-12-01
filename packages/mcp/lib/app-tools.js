/**
 * MCP App 专属（app-only）工具定义与处理器。
 *
 * 根据 SEP-1865 / Antigravity MCP Apps 规范：`_meta.ui.visibility = ['app']` 的工具
 * 对对话模型不可见，仅供内嵌 iframe App 通过 `app.callServerTool` 回调服务端获取预设或元数据，
 * 既避免占用模型上下文，又独立于面向模型的 CONNECTOR_TOOLS 清单。
 */

const { PREVIEW_PRESETS, normalizePreviewPayload } = require('./preview-validator');

/** App 专属工具定义清单。 */
const APP_ONLY_TOOL_DEFINITIONS = [
  {
    name: 'yss_preview_get_preset',
    description: '供 YSS Preview MCP App 内部加载官方 YFormily / YTable 预设模板与组件核心 Props 元数据。',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: {
      ui: { visibility: ['app'] },
    },
    inputSchema: {
      type: 'object',
      properties: {
        presetId: {
          type: 'string',
          description: '预设标识：formily-user-modal | table-order-list',
        },
        component: {
          type: 'string',
          description: '可选：同时查询某个组件的精简核心 Props 列表供校验提示',
        },
      },
      additionalProperties: false,
    },
  },
];

/**
 * 执行 App 专属工具调用。
 *
 * @param {import('./store').DocStore} store 文档索引仓库
 * @param {string} name 工具名
 * @param {object} [args] 工具参数
 * @returns {{ text: string, structuredContent: object } | null} 命中返回结果，否则返回 null
 */
function handleAppToolCall(store, name, args = {}) {
  if (name !== 'yss_preview_get_preset') return null;

  const presetId = String(args.presetId || 'formily-user-modal');
  const preset = PREVIEW_PRESETS[presetId] || PREVIEW_PRESETS['formily-user-modal'];
  const payload = normalizePreviewPayload(preset);

  let componentMeta = null;
  if (args.component && store) {
    const schema = store.getComponentSchema(args.component);
    if (schema) {
      componentMeta = {
        name: schema.name,
        coreProps: Object.values(schema.props || {})
          .filter(p => p.isCore)
          .map(p => ({ name: p.name, tsType: p.tsType, required: Boolean(p.required) })),
      };
    }
  }

  return {
    text: `已加载 YSS 预览预设：${preset.title}`,
    structuredContent: {
      ...payload,
      presetId: preset.id,
      componentMeta,
    },
  };
}

module.exports = { APP_ONLY_TOOL_DEFINITIONS, handleAppToolCall };
