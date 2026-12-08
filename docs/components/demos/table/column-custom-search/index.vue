<script setup lang="ts">
import { YButton, YTable } from '@yss-ui/components';
import { Checkbox, Empty, Input, message, Tooltip } from 'ant-design-vue';
import VirtualList from 'ant-design-vue/es/vc-virtual-list';
import { useColumnCustomSearch } from './hooks/useColumnCustomSearch';

// 简洁空状态图片
const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

defineOptions({ name: 'DemoTableColumnCustomSearch' });

const {
  tableRef,
  tableData,
  columns,
  columnSearchKeywords,
  virtualListRef,
  VIRTUAL_ITEM_HEIGHT,
  VIRTUAL_VIEWPORT_HEIGHT,
  getFilteredOptions,
  isOptionChecked,
  isAllChecked,
  isIndeterminate,
  handleCheckAll,
  handleOptionChange,
  handleSearchInput,
  resetSearchKeywords,
  customConfig,
  virtualXConfig,
  virtualYConfig,
  rowConfig,
} = useColumnCustomSearch();

/** 获取已勾选的筛选条件与当前筛选结果 */
const handleGetFilters = () => {
  const $table = tableRef.value?.getTableInstance?.();
  if (!$table) {
    return;
  }
  const { tableData: data = [] } = $table.getTableData() || {};
  const checkedFilters = ($table.getCheckedFilters() || []).map((item: any) => ({
    field: item.field,
    values: item.datas?.[0]?.values || [],
  }));
  // eslint-disable-next-line no-console
  console.log('获取筛选条件->', checkedFilters, '获取筛选后的表格数据->', data);
  message.success(`已获取筛选条件（当前结果 ${data.length} 条）`);
};

/** 清除所有筛选条件与搜索词 */
const handleClearAllFilters = () => {
  const $table = tableRef.value?.getTableInstance?.();
  if (!$table) {
    return;
  }
  $table.clearFilter();
  resetSearchKeywords();
  message.success('已清除所有筛选条件');
};
</script>

<template>
  <div class="demo-container">
    <YTable
      id="demo-column-custom-search"
      ref="tableRef"
      :data="tableData"
      :columns="columns"
      :row-config="rowConfig"
      :custom-config="customConfig"
      :toolbar-config="{ custom: true }"
      :border="true"
      :height="480"
      :virtual-x-config="virtualXConfig"
      :virtual-y-config="virtualYConfig"
    >
      <template #toolbar-right>
        <div class="toolbar-actions">
          <YButton type="primary" @click="handleGetFilters">获取筛选条件/表格数据</YButton>
          <YButton @click="handleClearAllFilters">清除筛选条件</YButton>
        </div>
      </template>

      <!-- 使用统一 #filter 插槽复用单个自定义筛选面板，避免为 70 列生成 70 个独立插槽 -->
      <template #filter="{ $panel, column }">
        <div v-if="column?.field" class="custom-filter-panel">
          <!-- 搜索框 -->
          <div class="vxe-table-filter-header">
            <Input
              v-model:value="columnSearchKeywords[column.field]"
              placeholder="搜索"
              size="small"
              allow-clear
              @input="handleSearchInput"
            />
          </div>

          <!-- 无数据时展示空状态 -->
          <div v-if="getFilteredOptions(column.field).length === 0" class="vxe-table-filter-empty">
            <Empty :image="simpleImage" description="暂无数据" />
          </div>

          <!-- 全选 + 虚拟滚动选项列表 -->
          <div v-else class="vxe-table-filter-body">
            <div class="vxe-table-filter-option vxe-table-filter-option--all">
              <Checkbox
                class="filter-option-checkbox"
                :checked="isAllChecked(column.field, column)"
                :indeterminate="isIndeterminate(column.field, column)"
                @change="handleCheckAll(column.field, column, $panel)"
              >
                全选
              </Checkbox>
            </div>
            <VirtualList
              ref="virtualListRef"
              :data="getFilteredOptions(column.field)"
              :height="VIRTUAL_VIEWPORT_HEIGHT"
              :item-height="VIRTUAL_ITEM_HEIGHT"
              :item-key="(opt: any) => opt?.value"
            >
              <template #default="option">
                <div class="vxe-table-filter-option" :style="{ height: `${VIRTUAL_ITEM_HEIGHT}px` }">
                  <Checkbox
                    class="filter-option-checkbox"
                    :checked="isOptionChecked(column, (option as any).value)"
                    @change="(e: any) => handleOptionChange(column, (option as any).value, e.target.checked, $panel)"
                  >
                    <Tooltip :title="(option as any).label" placement="top">
                      <span class="filter-option-text">{{ (option as any).label }}</span>
                    </Tooltip>
                  </Checkbox>
                </div>
              </template>
            </VirtualList>
          </div>
        </div>
      </template>
    </YTable>
  </div>
</template>

<style scoped lang="less">
@import url('./style.less');
</style>
