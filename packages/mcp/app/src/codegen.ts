/**
 * 将实时预览画布中的 YFormily / YTable 状态编译为符合 YSS UI 规范的标准代码骨架。
 *
 * 强制遵循仓库硬规则：
 * - 仅从 `@yss-ui/components` 具名导入，禁止全局注册；
 * - 样式通过 `<style scoped lang="less">@import './style.less';</style>` 引入；
 * - 表格操作列使用 `createActionConfig` + `:action-config`，禁止 `request` / `search-params`；
 * - 长整型 ID / 金额统一按字符串透传。
 */

export interface PreviewFormilyState {
  mode: 0 | 1 | 2;
  schema: Record<string, unknown>;
  initialValues: Record<string, unknown>;
}

export interface PreviewTableState {
  columns: Array<Record<string, unknown>>;
  actionConfig: Record<string, unknown> | null;
  pagination: Record<string, unknown> | false;
  dataSource: Array<Record<string, unknown>>;
}

/** 生成标准 YFormily 模块代码骨架（constant.ts + index.vue）。 */
export function generateFormilyCode(state: PreviewFormilyState): { constantTs: string; indexVue: string } {
  const schemaJson = JSON.stringify(state.schema, null, 2);
  const constantTs = `import type { ISchema } from '@yss-ui/components';

/** 表单模式映射：0 新增 / 1 编辑 / 2 查看 */
export const DEFAULT_FORM_MODE = ${state.mode} as const;

/** YFormily JSON Schema 配置 */
export const formSchema: ISchema = ${schemaJson};
`;

  const indexVue = `<script setup lang="ts">
import { ref } from 'vue';
import { YCard, YFormily, YButton } from '@yss-ui/components';
import { formSchema, DEFAULT_FORM_MODE } from './constant';

const formRef = ref<InstanceType<typeof YFormily>>();
const mode = ref<0 | 1 | 2>(DEFAULT_FORM_MODE);
const initialValues = ref<Record<string, unknown>>(${JSON.stringify(state.initialValues, null, 2)});

const handleSubmit = async () => {
  const values = await formRef.value?.validate();
  if (!values) return;
  // TODO: 对接 Orval 生成接口（信赖 mutator，无需冗余判断 res.success）
  console.log('submit values', values);
};
</script>

<template>
  <YCard title="业务表单">
    <YFormily
      ref="formRef"
      :schema="formSchema"
      :mode="mode"
      :initial-values="initialValues"
    />
    <div v-if="mode !== 2" class="form-footer">
      <YButton type="primary" @click="handleSubmit">保存</YButton>
    </div>
  </YCard>
</template>

<style scoped lang="less">
@import './style.less';
</style>
`;

  return { constantTs, indexVue };
}

/** 根据列定义推断主键 row-key，未命中则回退 'id'。 */
function inferRowKey(columns: Array<Record<string, unknown>>): string {
  for (const col of columns) {
    const key = String(col?.field || col?.dataIndex || col?.key || '').trim();
    if (key && /(?:^id$|Id$|_id$|Key$)/.test(key)) {
      return key;
    }
  }
  return 'id';
}

/** 生成标准 YTable 列表模块代码骨架（constant.ts + index.vue）。 */
export function generateTableCode(state: PreviewTableState): { constantTs: string; indexVue: string } {
  const colsJson = JSON.stringify(state.columns, null, 2);
  const hasAction = Boolean(state.actionConfig);
  const rowKey = inferRowKey(state.columns);
  const actionBlock = hasAction
    ? `\n/** 表格操作列配置（优先使用 createActionConfig） */\nexport const actionConfig = createActionConfig(${JSON.stringify(state.actionConfig, null, 2)});\n`
    : '';
  const importLine = hasAction
    ? `import { createActionConfig, type YTableColumn } from '@yss-ui/components';`
    : `import type { YTableColumn } from '@yss-ui/components';`;

  const constantTs = `${importLine}

/** 表格列定义 */
export const tableColumns: YTableColumn[] = ${colsJson};
${actionBlock}`;

  const actionBinding = hasAction ? '\n      :action-config="actionConfig"' : '';
  const paginationBinding =
    state.pagination === false ? '\n      :pagination="false"' : '\n      :pagination="pagination"';

  const indexVue = `<script setup lang="ts">
import { ref } from 'vue';
import { YCard, YTable } from '@yss-ui/components';
import { useTableHeight } from '@yss-ui/hooks';
import { tableColumns${hasAction ? ', actionConfig' : ''} } from './constant';

const containerRef = ref<HTMLElement>();
const { tableHeight } = useTableHeight(containerRef, { offset: 88 });
const loading = ref(false);
const dataSource = ref<Record<string, unknown>[]>([]);
const pagination = ref({ current: 1, pageSize: 10, total: 0 });
</script>

<template>
  <div ref="containerRef" class="page-list-wrapper">
    <YCard>
      <YTable
        row-key="${rowKey}"
        :columns="tableColumns"
        :data-source="dataSource"
        :loading="loading"
        :height="tableHeight"${actionBinding}${paginationBinding}
      />
    </YCard>
  </div>
</template>

<style scoped lang="less">
@import './style.less';
</style>
`;

  return { constantTs, indexVue };
}
