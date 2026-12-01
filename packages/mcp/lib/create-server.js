/**
 * @yss-ui/mcp 统一 MCP Server 工厂（共享给 stdio 与 HTTP/SSE 模式）。
 *
 * 同时注册：
 * - Tools：面向模型的查询/预览工具 + 面向 MCP App 的 app-only 预设工具；
 * - Resources：SEP-1865 交互式单文件预览应用 `ui://yss-ui/preview.html`（MIME: text/html;profile=mcp-app）。
 */

const fs = require('node:fs');
const path = require('node:path');
const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');
const { TOOL_DEFINITIONS, handleToolCallResult } = require('./tools');
const { APP_ONLY_TOOL_DEFINITIONS, handleAppToolCall } = require('./app-tools');
const { version } = require('../package.json');

/** YSS 交互式预览 MCP App 资源 URI。 */
const PREVIEW_RESOURCE_URI = 'ui://yss-ui/preview.html';

/** SEP-1865 / Antigravity MCP App 标准 MIME 类型。 */
const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';

/** 内置预构建单文件 HTML 默认路径。 */
const DEFAULT_PREVIEW_APP_HTML_PATH = path.join(__dirname, '../data/apps/yss-preview.html');

/** 未构建产物时的兜底提示页。 */
const FALLBACK_PREVIEW_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>YSS Preview</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;color:#1f2937;">
  <h3>YSS Preview MCP App 尚未构建</h3>
  <p>请在仓库根目录运行 <code>pnpm --filter @yss-ui/mcp run build:app</code> 生成 <code>data/apps/yss-preview.html</code>。</p>
</body></html>`;

/**
 * 读取预览应用单文件 HTML（支持环境变量 YSS_PREVIEW_APP_HTML 热替换调试）。
 *
 * @returns {string} HTML 字符串
 */
function readPreviewAppHtml() {
  const customPath = process.env.YSS_PREVIEW_APP_HTML;
  const targetPath = customPath || DEFAULT_PREVIEW_APP_HTML_PATH;
  if (fs.existsSync(targetPath)) {
    return fs.readFileSync(targetPath, 'utf8');
  }
  return FALLBACK_PREVIEW_HTML;
}

/**
 * 创建统一配置的 YSS MCP Server 实例。
 *
 * @param {import('./store').DocStore} store 文档索引仓库
 * @returns {Server} MCP Server 实例
 */
function createYssMcpServer(store) {
  const server = new Server({ name: 'yss-mcp', version }, { capabilities: { tools: {}, resources: {} } });

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [...TOOL_DEFINITIONS, ...APP_ONLY_TOOL_DEFINITIONS],
  }));

  server.setRequestHandler(ListResourcesRequestSchema, () => ({
    resources: [
      {
        uri: PREVIEW_RESOURCE_URI,
        name: 'YSS UI Live Preview',
        description: 'YFormily 三态表单与 YTable 列表实时交互预览与反模式体检卡片（单文件离线 Vue 3 MCP App）',
        mimeType: MCP_APP_MIME_TYPE,
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, request => {
    const uri = request.params?.uri;
    if (uri !== PREVIEW_RESOURCE_URI) {
      throw new Error(`未知资源 URI: ${uri}`);
    }
    return {
      contents: [
        {
          uri: PREVIEW_RESOURCE_URI,
          mimeType: MCP_APP_MIME_TYPE,
          text: readPreviewAppHtml(),
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, request => {
    const { name, arguments: args } = request.params;
    try {
      const appResult = handleAppToolCall(store, name, args || {});
      if (appResult) {
        return {
          content: [{ type: 'text', text: appResult.text }],
          structuredContent: appResult.structuredContent,
        };
      }
      const res = handleToolCallResult(store, name, args || {});
      const payload = { content: [{ type: 'text', text: res.text }] };
      if (res.structuredContent !== undefined) {
        payload.structuredContent = res.structuredContent;
      }
      return payload;
    } catch (error) {
      return { content: [{ type: 'text', text: `工具执行失败: ${error.message}` }], isError: true };
    }
  });

  return server;
}

module.exports = {
  PREVIEW_RESOURCE_URI,
  MCP_APP_MIME_TYPE,
  DEFAULT_PREVIEW_APP_HTML_PATH,
  readPreviewAppHtml,
  createYssMcpServer,
};
