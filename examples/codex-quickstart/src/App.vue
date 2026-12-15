<script setup lang="ts">
import { YButton, YTable, type YTableActionConfig, type YTableColumn } from '@yss-ui/components';
import { Input } from 'ant-design-vue';
import { computed, ref } from 'vue';
import OrderDrawer from './components/OrderDrawer.vue';
import { filterOrders, mockOrders, statusText } from './mock/orders';
import type { FormMode, OrderFormValues, OrderRecord } from './types';

defineOptions({ name: 'CodexQuickstartApp' });

/** 本地数据源：全部来自 mock，无任何远程请求。 */
const orders = ref<OrderRecord[]>([...mockOrders]);
const loading = ref(false);
const keyword = ref('');

/** 本地分页（remote: false，YTable 自行按当前页切片）。 */
const pagination = ref({
  current: 1,
  pageSize: 5,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  pageSizeOptions: ['5', '10', '20'],
  remote: false,
});

/** 关键字过滤后的可见数据；total 由 YTable 依据 data 与分页联动。 */
const visibleOrders = computed(() => filterOrders(keyword.value, orders.value));

const columns: YTableColumn[] = [
  { type: 'seq', title: '序号', width: 64, align: 'center', fixed: 'left' },
  { field: 'orderNo', title: '订单号', width: 160 },
  { field: 'customer', title: '客户', width: 140 },
  { field: 'amount', title: '金额', width: 120 },
  { field: 'status', title: '状态', width: 110, align: 'center' },
  { field: 'owner', title: '负责人', width: 110 },
  { field: 'createdAt', title: '创建时间', width: 180 },
];

/** 操作列：必须使用 buttons，禁止 actionConfig.actions。 */
const actionConfig: YTableActionConfig = {
  displayLimit: 2,
  width: 150,
  fixed: 'right',
  buttons: [
    { key: 'view', text: '查看', clickFn: scope => openDrawer(2, scope.row as OrderRecord) },
    { key: 'edit', text: '编辑', clickFn: scope => openDrawer(1, scope.row as OrderRecord) },
    {
      key: 'delete',
      text: '删除',
      isConfirm: true,
      confirmProps: { title: '确认删除该条数据吗？' },
      clickFn: scope => removeOrder(scope.row as OrderRecord),
    },
  ],
};

const drawerOpen = ref(false);
const drawerMode = ref<FormMode>(0);
const currentRecord = ref<OrderRecord | null>(null);

/** 打开新增 / 编辑 / 查看抽屉。 */
const openDrawer = (mode: FormMode, record?: OrderRecord) => {
  drawerMode.value = mode;
  currentRecord.value = record ?? null;
  drawerOpen.value = true;
};

/** 新增或编辑保存：只更新本地数据。 */
const handleSave = (values: OrderFormValues) => {
  if (drawerMode.value === 0) {
    orders.value = [
      {
        ...values,
        id: `local-${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      },
      ...orders.value,
    ];
  } else if (currentRecord.value) {
    const id = currentRecord.value.id;
    orders.value = orders.value.map(item => (item.id === id ? { ...item, ...values } : item));
  }
  drawerOpen.value = false;
};

/** 删除本地数据。 */
const removeOrder = (record: OrderRecord) => {
  orders.value = orders.value.filter(item => item.id !== record.id);
};

/** 分页变更（本地分页，仅记录状态，不做远程查询）。 */
const handlePageChange = (payload: { current: number; pageSize: number }) => {
  pagination.value.current = payload.current;
  pagination.value.pageSize = payload.pageSize;
};
</script>

<template>
  <div class="page">
    <header class="page-header">
      <h1>YSS UI × Codex Quickstart</h1>
      <p>Vue 3 + TypeScript + 官方 Vite 插件 · 本地 Mock 数据 · 无远程依赖</p>
    </header>

    <YTable
      id="codex-quickstart-orders"
      v-model:pagination="pagination"
      :data="visibleOrders"
      :columns="columns"
      :loading="loading"
      :action-config="actionConfig"
      :toolbar-config="{ custom: true }"
      pageable
      @page-change="handlePageChange"
    >
      <template #status="{ row }">
        <span>{{ statusText[(row as OrderRecord).status] }}</span>
      </template>
      <template #toolbar-left>
        <Input v-model:value="keyword" allow-clear placeholder="订单号 / 客户" style="width: 220px" />
      </template>
      <template #toolbar-right>
        <YButton type="primary" @click="openDrawer(0)">新增订单</YButton>
      </template>
    </YTable>

    <OrderDrawer
      :open="drawerOpen"
      :mode="drawerMode"
      :record="currentRecord"
      @close="drawerOpen = false"
      @save="handleSave"
    />
  </div>
</template>

<style scoped lang="less">
.page {
  padding: 24px;
}

.page-header {
  margin-bottom: 16px;

  h1 {
    font-size: 20px;
    margin: 0 0 4px;
  }

  p {
    margin: 0;
  }
}
</style>
