<script setup lang="ts">
import { YButton, YFormily, type ISchema } from '@yss-ui/components';
import { Drawer } from 'ant-design-vue';
import { computed, ref, watch } from 'vue';
import type { FormMode, OrderFormValues, OrderRecord } from '../types';
import { statusText } from '../mock/orders';

/** 组件属性（对外 API 必须有明确 TS 类型）。 */
const props = defineProps<{
  open: boolean;
  mode: FormMode;
  record: OrderRecord | null;
}>();

/** 组件事件。 */
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'save', values: OrderFormValues): void;
}>();

defineOptions({ name: 'OrderDrawer' });

/** 表单当前值，由 YFormily 的 v-model 同步。 */
const formValues = ref<OrderFormValues>({
  orderNo: '',
  customer: '',
  amount: '',
  status: 'pending',
  owner: '',
  remark: '',
});

/** 抽屉标题随三态变化。 */
const title = computed(() => (props.mode === 0 ? '新增订单' : props.mode === 1 ? '编辑订单' : '查看订单'));

/** 响应式抽屉宽度（查看态同样适用）。 */
const drawerWidth = 'min(720px, 100vw)';

// 抽屉表单硬规则：FormLayout(labelWidth 140, labelAlign right) -> FormGrid -> 字段，
// FormGrid 保持响应式（minColumns 1、maxColumns 2、minWidth 320），备注用 gridSpan 占满整行。
const schema: ISchema = {
  type: 'object',
  properties: {
    layout: {
      type: 'void',
      'x-component': 'FormLayout',
      'x-component-props': { layout: 'horizontal', labelWidth: 140, labelAlign: 'right' },
      properties: {
        grid: {
          type: 'void',
          'x-component': 'FormGrid',
          'x-component-props': { maxColumns: 2, minColumns: 1, minWidth: 320, columnGap: 16, rowGap: 0 },
          properties: {
            orderNo: {
              type: 'string',
              title: '订单号',
              'x-decorator': 'FormItem',
              required: true,
              'x-component': 'Input',
            },
            customer: {
              type: 'string',
              title: '客户',
              'x-decorator': 'FormItem',
              required: true,
              'x-component': 'Input',
            },
            amount: { type: 'string', title: '金额', 'x-decorator': 'FormItem', 'x-component': 'Input' },
            status: {
              type: 'string',
              title: '状态',
              'x-decorator': 'FormItem',
              'x-component': 'Select',
              enum: Object.entries(statusText).map(([value, label]) => ({ label, value })),
            },
            owner: { type: 'string', title: '负责人', 'x-decorator': 'FormItem', 'x-component': 'Input' },
            remark: {
              type: 'string',
              title: '备注',
              'x-decorator': 'FormItem',
              'x-component': 'Input.TextArea',
              'x-component-props': { rows: 3 },
              'x-decorator-props': { gridSpan: 2 },
            },
          },
        },
      },
    },
  },
};

/** 打开时用记录回填（查看/编辑），新增时清空。 */
watch(
  () => [props.open, props.record?.id, props.mode] as const,
  () => {
    if (!props.open) return;
    const source = props.record;
    formValues.value =
      props.mode === 0 || !source
        ? { orderNo: '', customer: '', amount: '', status: 'pending', owner: '', remark: '' }
        : {
            orderNo: source.orderNo,
            customer: source.customer,
            amount: source.amount,
            status: source.status,
            owner: source.owner,
            remark: source.remark,
          };
  },
  { immediate: true }
);

/** 保存（查看态不渲染保存按钮，此处再兜一层）。 */
const handleSave = () => {
  if (props.mode === 2) return;
  emit('save', { ...formValues.value });
};
</script>

<template>
  <Drawer :open="open" :title="title" :width="drawerWidth" destroy-on-close @close="emit('close')">
    <!-- key 让三态切换时表单重新初始化，避免回显串态 -->
    <YFormily
      :key="`${mode}-${record?.id ?? 'new'}`"
      v-model="formValues"
      :schema="schema"
      :initial-values="formValues"
      :mode="mode"
    />
    <template #footer>
      <div class="drawer-footer">
        <YButton @click="emit('close')">关闭</YButton>
        <YButton v-if="mode !== 2" type="primary" @click="handleSave">保存</YButton>
      </div>
    </template>
  </Drawer>
</template>

<style scoped lang="less">
.drawer-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
