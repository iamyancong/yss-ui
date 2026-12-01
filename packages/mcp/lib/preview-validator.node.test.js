const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { validatePreviewPayload, normalizePreviewPayload } = require('./preview-validator');
const { APP_ONLY_TOOL_DEFINITIONS, handleAppToolCall } = require('./app-tools');
const {
  PREVIEW_RESOURCE_URI,
  MCP_APP_MIME_TYPE,
  DEFAULT_PREVIEW_APP_HTML_PATH,
  readPreviewAppHtml,
  createYssMcpServer,
} = require('./create-server');
const { DocStore } = require('./store');
const { TOOL_DEFINITIONS, handleToolCall, handleToolCallResult } = require('./tools');

const MINIMAL_INDEX = {
  componentsVersion: '1.8.0',
  generatedAt: '2026-11-30T00:00:00.000Z',
  entries: [
    { id: 'table', type: 'component', title: 'YTable 表格', category: '数据展示', doc: '', demos: [] },
    { id: 'formily', type: 'component', title: 'YFormily 表单', category: '数据录入', doc: '', demos: [] },
  ],
  skills: [
    { name: 'ytable-usage', category: 'app', description: '指导使用 YTable', content: '', references: [], scripts: [] },
  ],
  codegenRules: '',
  schemas: {
    table: {
      name: 'table',
      file: 'packages/components/src/table/table.vue',
      propsCount: 2,
      props: {
        columns: { name: 'columns', tsType: 'YTableColumn[]', type: 'Array', isCore: true, description: '列配置' },
        actionConfig: {
          name: 'actionConfig',
          tsType: 'YTableActionConfig',
          type: 'Object',
          isCore: true,
          description: '操作列',
        },
      },
      emits: [],
      slots: [],
    },
  },
  coverage: {
    totalMetrics: { lines: 88, branches: 80, functions: 85, statements: 87 },
    packages: [
      {
        title: '@yss-ui/components',
        modules: [
          {
            name: 'table',
            hasTest: true,
            testCount: 2,
            lines: { pct: 90, covered: 90, total: 100 },
            branches: { pct: 80 },
            functions: { pct: 85 },
            testFiles: ['a.test.ts'],
          },
        ],
      },
    ],
  },
};

test('validatePreviewPayload 能精准检出 YTable / YFormily 常见 AI 幻觉与大数风险', () => {
  const diags = validatePreviewPayload({
    request: '/api/list',
    'search-params': {},
    actionConfig: { actions: [{ label: '编辑' }] },
    mode: 9,
    schema: {
      type: 'object',
      properties: {
        orderId: { type: 'number', 'x-component': 'InputNumber' },
        userName: { type: 'string', 'x-component': 'YInput' },
      },
    },
  });

  const codes = diags.map(d => d.code);
  assert.ok(codes.includes('YTABLE_FORBIDDEN_REQUEST'));
  assert.ok(codes.includes('YTABLE_FORBIDDEN_SEARCH_PARAMS'));
  assert.ok(codes.includes('YTABLE_FORBIDDEN_ACTION_ACTIONS'));
  assert.ok(codes.includes('YFORMILY_INVALID_MODE'));
  assert.ok(codes.includes('YSS_HALLUCINATED_COMPONENT'));
  assert.ok(codes.includes('YSS_BIGINT_PRECISION_RISK'));
});

test('normalizePreviewPayload 空参启动返回完整双模式默认预设（满足 aux_pane 入口约定）', () => {
  const payload = normalizePreviewPayload({});
  assert.equal(payload.activeTab, 'formily');
  assert.equal(payload.showTabs, true);
  assert.equal(payload.formily.mode, 1);
  assert.ok(payload.table.columns.length > 0);
  assert.equal(payload.diagnostics.length, 0);
});

test('preview_yss_schema 声明了符合 SEP-1865 与 Antigravity 的 UI 元数据', () => {
  const def = TOOL_DEFINITIONS.find(t => t.name === 'preview_yss_schema');
  assert.ok(def);
  assert.equal(def._meta.ui.resourceUri, PREVIEW_RESOURCE_URI);
  assert.equal(def._meta['ui/resourceUri'], PREVIEW_RESOURCE_URI);
  assert.equal(def._meta['com.google.antigravity/ui'].entrypoints[0].type, 'aux_pane');

  const store = new DocStore(MINIMAL_INDEX);
  const res = handleToolCallResult(store, 'preview_yss_schema', { type: 'table' });
  assert.match(res.text, /YSS UI 交互预览/);
  assert.equal(res.structuredContent.activeTab, 'table');
});

test('app-only 预设工具具备 visibility=["app"] 并返回预设与组件核心 Props', () => {
  assert.deepEqual(APP_ONLY_TOOL_DEFINITIONS[0]._meta.ui.visibility, ['app']);
  const store = new DocStore(MINIMAL_INDEX);
  const res = handleAppToolCall(store, 'yss_preview_get_preset', {
    presetId: 'table-order-list',
    component: 'YTable',
  });
  assert.ok(res);
  assert.equal(res.structuredContent.activeTab, 'table');
  assert.equal(res.structuredContent.componentMeta.name, 'table');
});

test('list_components / get_component_schema / list_skills / get_test_coverage 均支持 format=toon', () => {
  const store = new DocStore(MINIMAL_INDEX);
  const compToon = handleToolCall(store, 'list_components', { format: 'toon' });
  assert.match(compToon, /items\[2\]\{id,type,title,category,demos,coverage\}:/);

  const schemaToon = handleToolCall(store, 'get_component_schema', { name: 'YTable', format: 'toon' });
  assert.match(schemaToon, /props\[2\]\{name,tsType,type,default,required,desc\}:/);

  const skillsToon = handleToolCall(store, 'list_skills', { format: 'toon' });
  assert.match(skillsToon, /skills\[1\]\{name,category,refs,scripts,localInstall,description\}:/);

  const covToon = handleToolCall(store, 'get_test_coverage', { format: 'toon' });
  assert.match(covToon, /modules\[1\]\{package,name,hasTest,linesPct,testCount\}:/);
});

test('createYssMcpServer 与预构建离线 MCP App HTML 满足无外链 CSP 规范', () => {
  const store = new DocStore(MINIMAL_INDEX);
  const server = createYssMcpServer(store);
  assert.ok(server);
  assert.equal(MCP_APP_MIME_TYPE, 'text/html;profile=mcp-app');

  if (fs.existsSync(DEFAULT_PREVIEW_APP_HTML_PATH)) {
    const html = readPreviewAppHtml();
    assert.match(html, /^<!doctype html>/i);
    assert.ok(!/<script[^>]+src=/i.test(html), '单文件产物禁止外链 script');
    assert.ok(!/<link[^>]+href=/i.test(html), '单文件产物禁止外链 link');
    assert.ok(Buffer.byteLength(html, 'utf8') < 1024 * 1024, '单文件产物应小于 1 MiB');
  }
});

test('stdio 端到端协议测试：支持 resources/list、resources/read 与 preview_yss_schema structuredContent', async () => {
  const realIndexPath = path.join(__dirname, '../data/index.json');
  let tmpDir = null;
  let indexPath = realIndexPath;
  if (!fs.existsSync(realIndexPath)) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-mcp-e2e-'));
    indexPath = path.join(tmpDir, 'index.json');
    fs.writeFileSync(indexPath, JSON.stringify(MINIMAL_INDEX), 'utf8');
  }

  const binPath = path.join(__dirname, '../bin/yss-mcp.js');
  const child = spawn(process.execPath, [binPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, YSS_MCP_INDEX: indexPath },
  });

  const responses = new Map();
  let buffer = '';

  child.stdout.on('data', chunk => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const msg = JSON.parse(trimmed);
      if (msg.id !== undefined) {
        const resolver = responses.get(msg.id);
        if (resolver) {
          responses.delete(msg.id);
          resolver(msg);
        }
      }
    }
  });

  function sendReq(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`stdio 请求超时: ${method}`)), 5000);
      responses.set(id, msg => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  try {
    const init = await sendReq(1, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'yss-test-client', version: '1.0.0' },
    });
    assert.ok(init.result?.capabilities?.resources, '服务端应声明 resources 能力');

    const resList = await sendReq(2, 'resources/list');
    const previewRes = resList.result?.resources?.find(r => r.uri === PREVIEW_RESOURCE_URI);
    assert.ok(previewRes, 'resources/list 应包含 ui://yss-ui/preview.html');
    assert.equal(previewRes.mimeType, MCP_APP_MIME_TYPE);

    const resRead = await sendReq(3, 'resources/read', { uri: PREVIEW_RESOURCE_URI });
    assert.equal(resRead.result?.contents?.[0]?.mimeType, MCP_APP_MIME_TYPE);
    assert.match(resRead.result?.contents?.[0]?.text || '', /^<!doctype html>/i);

    const callRes = await sendReq(4, 'tools/call', { name: 'preview_yss_schema', arguments: {} });
    assert.equal(callRes.result?.structuredContent?.activeTab, 'formily');
    assert.ok(Array.isArray(callRes.result?.structuredContent?.table?.columns));
  } finally {
    child.kill();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});
