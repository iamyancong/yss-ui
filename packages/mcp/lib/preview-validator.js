/**
 * YSS UI MCP App 实时预览载荷归一化、预设模板与静态反模式体检器。
 *
 * 零外部依赖、确定性运行：在渲染前拦截 YTable / YFormily 常见 AI 幻觉配置，
 * 并在空参 `{}`（如 Antigravity aux_pane 入口）启动时提供可直接交互的官方标准预设。
 */

/** 不存在的虚构 Y 前缀表单/容器组件清单。 */
const HALLUCINATED_Y_COMPONENTS = new Set([
  'YInput',
  'YSelect',
  'YModal',
  'YDrawer',
  'YPopconfirm',
  'YDatePicker',
  'YInputNumber',
  'YSwitch',
  'YCheckbox',
  'YRadio',
  'YTextarea',
  'YForm',
]);

/** 常见雪花 ID / 大数精度敏感字段正则。 */
const BIGINT_FIELD_RE = /(?:^id$|Id$|_id$|No$|Code$)/;

/** 官方内置交互预设（用于空参启动与侧边栏模板切换）。 */
const PREVIEW_PRESETS = {
  'formily-user-modal': {
    id: 'formily-user-modal',
    title: 'YFormily 三态联动表单（新增 / 编辑 / 查看）',
    type: 'formily',
    mode: 1,
    schema: {
      type: 'object',
      properties: {
        grid: {
          type: 'void',
          'x-component': 'FormGrid',
          'x-component-props': { maxColumns: 2, columnGap: 16 },
          properties: {
            customerId: {
              type: 'string',
              title: '客户编号（雪花ID）',
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-component-props': { disabled: true, placeholder: '系统自动生成（字符串透传）' },
            },
            customerName: {
              type: 'string',
              title: '客户名称',
              required: true,
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-component-props': { placeholder: '请输入客户全称' },
            },
            accountType: {
              type: 'string',
              title: '机构类型',
              required: true,
              enum: [
                { label: '公募基金', value: 'public_fund' },
                { label: '私募资管', value: 'private_fund' },
                { label: '银行理财', value: 'bank_wealth' },
              ],
              'x-decorator': 'FormItem',
              'x-component': 'Select',
              'x-component-props': { placeholder: '请选择机构类型' },
            },
            enableRiskLimit: {
              type: 'boolean',
              title: '启用风控限额',
              'x-decorator': 'FormItem',
              'x-component': 'Switch',
            },
            riskLimitAmount: {
              type: 'string',
              title: '单日交易限额（万元）',
              'x-decorator': 'FormItem',
              'x-component': 'Input',
              'x-component-props': { placeholder: '如 5000.00（字符串防精度丢失）' },
              'x-reactions': {
                dependencies: ['enableRiskLimit'],
                fulfill: {
                  state: {
                    visible: '{{$deps[0] === true}}',
                  },
                },
              },
            },
            remark: {
              type: 'string',
              title: '备注说明',
              'x-decorator': 'FormItem',
              'x-decorator-props': { gridSpan: 2 },
              'x-component': 'Input.TextArea',
              'x-component-props': { rows: 3, placeholder: '填写业务审批说明' },
            },
          },
        },
      },
    },
    initialValues: {
      customerId: '1849203847192837465',
      customerName: '华泰柏瑞量化资管计划',
      accountType: 'public_fund',
      enableRiskLimit: true,
      riskLimitAmount: '5000.00',
      remark: '遵循 YSS UI 三态模式与字符串大数透传约定',
    },
  },
  'table-order-list': {
    id: 'table-order-list',
    title: 'YTable 标准业务列表（远程分页 + createActionConfig）',
    type: 'table',
    columns: [
      { field: 'orderId', title: '指令编号', width: 190 },
      { field: 'productName', title: '产品名称', minWidth: 160 },
      {
        field: 'status',
        title: '审批状态',
        width: 110,
        dict: [
          { label: '已通过', value: 'approved', color: 'success' },
          { label: '审批中', value: 'pending', color: 'processing' },
          { label: '已驳回', value: 'rejected', color: 'error' },
        ],
      },
      { field: 'amount', title: '指令金额（元）', width: 140, align: 'right' },
      { field: 'updatedAt', title: '更新时间', width: 165 },
    ],
    actionConfig: {
      width: 170,
      fixed: 'right',
      buttons: [
        { key: 'view', label: '查看', type: 'link' },
        { key: 'edit', label: '编辑', type: 'link' },
        {
          key: 'delete',
          label: '删除',
          type: 'link',
          danger: true,
          isConfirm: true,
          confirmTitle: '确认删除该指令记录？',
        },
      ],
    },
    pagination: { current: 1, pageSize: 10, total: 36 },
    dataSource: [
      {
        orderId: '1849203847192837465',
        productName: '稳健增利债券1号',
        status: 'approved',
        amount: '12,500,000.00',
        updatedAt: '2026-11-30 14:20:00',
      },
      {
        orderId: '1849203847192837466',
        productName: '量化对冲精选A类',
        status: 'pending',
        amount: '8,320,500.50',
        updatedAt: '2026-11-30 15:05:12',
      },
      {
        orderId: '1849203847192837467',
        productName: '沪深300指数增强',
        status: 'rejected',
        amount: '3,000,000.00',
        updatedAt: '2026-11-30 16:10:44',
      },
    ],
  },
};

/**
 * 递归提取 Formily Schema 中的所有叶字段节点（跳过 void 容器）。
 *
 * @param {object} node Schema 节点
 * @param {Array<{ key: string, field: object }>} out 输出数组
 */
function collectFormilyFields(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  const props = node.properties;
  if (!props || typeof props !== 'object') return out;
  for (const [key, field] of Object.entries(props)) {
    if (!field || typeof field !== 'object') continue;
    if (field.type === 'void' || (field.properties && !field['x-decorator'])) {
      collectFormilyFields(field, out);
    } else {
      out.push({ key, field });
      if (field.properties) collectFormilyFields(field, out);
    }
  }
  return out;
}

/**
 * 对 YFormily / YTable 预览载荷执行确定性反模式体检。
 *
 * @param {object} payload 原始或归一化载荷
 * @returns {Array<{ level: 'error' | 'warn' | 'info', code: string, message: string, fix?: string }>}
 */
function validatePreviewPayload(payload = {}) {
  const diagnostics = [];

  if (payload.request !== undefined) {
    diagnostics.push({
      level: 'error',
      code: 'YTABLE_FORBIDDEN_REQUEST',
      message:
        'YTable 不存在 request 属性，远程数据查询应由业务 Hook（如 useXxxList）调用 Orval API 并绑定 dataSource。',
      fix: '移除 request，改为在 hooks/useXxxList.ts 中请求数据并传入 :data-source 与 :loading。',
    });
  }

  if (payload.searchParams !== undefined || payload['search-params'] !== undefined) {
    diagnostics.push({
      level: 'error',
      code: 'YTABLE_FORBIDDEN_SEARCH_PARAMS',
      message: 'YTable 不存在 search-params / searchParams 属性。',
      fix: '查询表单状态请在业务 Hook 中管理，触发搜索时携带参数重新请求列表接口。',
    });
  }

  if (payload.actionConfig && typeof payload.actionConfig === 'object') {
    if (Array.isArray(payload.actionConfig.actions)) {
      diagnostics.push({
        level: 'error',
        code: 'YTABLE_FORBIDDEN_ACTION_ACTIONS',
        message: 'actionConfig 不支持 actions 字段，标准用法为 createActionConfig({ buttons: [...] })。',
        fix: '将 actionConfig.actions 重命名为 buttons 或通过 createActionConfig 生成。',
      });
    }
  }

  if (Array.isArray(payload.columns)) {
    const manualActionCol = payload.columns.find(col => {
      const key = String(col?.field || col?.dataIndex || col?.key || '').toLowerCase();
      return (key === 'action' || key === 'actions' || key === 'operation') && !payload.actionConfig;
    });
    if (manualActionCol) {
      diagnostics.push({
        level: 'warn',
        code: 'YTABLE_MANUAL_ACTION_COLUMN',
        message: `检测到列 "${manualActionCol.title || manualActionCol.field}" 疑似手搓操作列。`,
        fix: '优先使用 createActionConfig + :action-config，避免手写操作列插槽。',
      });
    }
  }

  if (payload.mode !== undefined && ![0, 1, 2].includes(payload.mode)) {
    diagnostics.push({
      level: 'error',
      code: 'YFORMILY_INVALID_MODE',
      message: `YFormily mode 仅支持 0（新增）、1（编辑）、2（查看），当前收到: ${String(payload.mode)}。`,
      fix: '将 mode 修正为 0、1 或 2。',
    });
  }

  if (payload.schema && typeof payload.schema === 'object') {
    const fields = collectFormilyFields(payload.schema);
    for (const { key, field } of fields) {
      const comp = String(field['x-component'] || '');
      if (HALLUCINATED_Y_COMPONENTS.has(comp)) {
        diagnostics.push({
          level: 'error',
          code: 'YSS_HALLUCINATED_COMPONENT',
          message: `字段 "${key}" 使用了不存在的组件 "${comp}"，严禁臆造 Y 前缀基础输入组件。`,
          fix: `改用标准 AntDV Formily 组件名（如 "${comp.replace(/^Y/, '')}"）。`,
        });
      }
      if (BIGINT_FIELD_RE.test(key) && (comp === 'InputNumber' || field.type === 'number')) {
        diagnostics.push({
          level: 'warn',
          code: 'YSS_BIGINT_PRECISION_RISK',
          message: `字段 "${key}" 疑似雪花 ID / 主键编码，却配置为数值类型（${comp || field.type}），存在大数精度丢失风险。`,
          fix: '保持 type: "string" 与 Input 控件，全程按字符串透传。',
        });
      }
    }
  }

  return diagnostics;
}

/**
 * 将工具入参归一化为 MCP App 可直接渲染的完整预览载荷。
 *
 * @param {object} [args] 工具原始参数
 * @returns {object} 归一化预览状态对象
 */
function normalizePreviewPayload(args = {}) {
  const safeArgs = args && typeof args === 'object' ? args : {};
  const hasCustomFormily = Boolean(safeArgs.schema && typeof safeArgs.schema === 'object');
  const hasCustomTable = Array.isArray(safeArgs.columns) && safeArgs.columns.length > 0;

  let activeTab = safeArgs.type || 'auto';
  if (activeTab === 'auto') {
    if (hasCustomFormily && !hasCustomTable) activeTab = 'formily';
    else if (hasCustomTable && !hasCustomFormily) activeTab = 'table';
    else activeTab = 'formily';
  }

  const formPreset = PREVIEW_PRESETS['formily-user-modal'];
  const tablePreset = PREVIEW_PRESETS['table-order-list'];

  const normalized = {
    version: 1,
    title: safeArgs.title || (activeTab === 'table' ? tablePreset.title : formPreset.title),
    activeTab: activeTab === 'table' ? 'table' : 'formily',
    showTabs: !(hasCustomFormily !== hasCustomTable) || safeArgs.type === 'auto' || !safeArgs.type,
    formily: {
      mode: [0, 1, 2].includes(safeArgs.mode) ? safeArgs.mode : formPreset.mode,
      schema: hasCustomFormily ? safeArgs.schema : formPreset.schema,
      initialValues:
        safeArgs.initialValues && typeof safeArgs.initialValues === 'object'
          ? safeArgs.initialValues
          : hasCustomFormily
            ? {}
            : formPreset.initialValues,
    },
    table: {
      columns: hasCustomTable ? safeArgs.columns : tablePreset.columns,
      actionConfig:
        safeArgs.actionConfig && typeof safeArgs.actionConfig === 'object'
          ? safeArgs.actionConfig
          : hasCustomTable
            ? null
            : tablePreset.actionConfig,
      pagination:
        safeArgs.pagination === false
          ? false
          : safeArgs.pagination && typeof safeArgs.pagination === 'object'
            ? safeArgs.pagination
            : tablePreset.pagination,
      dataSource: Array.isArray(safeArgs.dataSource)
        ? safeArgs.dataSource
        : hasCustomTable
          ? []
          : tablePreset.dataSource,
    },
    presets: Object.values(PREVIEW_PRESETS).map(item => ({ id: item.id, title: item.title, type: item.type })),
    diagnostics: validatePreviewPayload(safeArgs),
  };

  return normalized;
}

module.exports = {
  PREVIEW_PRESETS,
  HALLUCINATED_Y_COMPONENTS,
  collectFormilyFields,
  validatePreviewPayload,
  normalizePreviewPayload,
};
