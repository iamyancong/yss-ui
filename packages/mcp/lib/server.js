/**
 * @yss/mcp — YSS UI 文档 MCP Server（stdio）。
 *
 * 基于 @modelcontextprotocol/sdk 低层 API，全部数据来自随包发布的
 * data/index.json 快照与预构建离线 MCP App 资源，零网络、可离线运行。
 */

const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { DocStore } = require('./store');
const { createYssMcpServer } = require('./create-server');
const { version } = require('../package.json');

/** 启动 stdio MCP Server。 */
async function main() {
  const store = new DocStore();
  const server = createYssMcpServer(store);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    `yss-mcp v${version} 已启动（YSS UI v${store.index.componentsVersion}，${store.index.entries.length} 个文档条目，支持 MCP Apps）`
  );
}

module.exports = { main };
