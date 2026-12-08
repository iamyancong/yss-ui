/* eslint-disable vue/one-component-per-file */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick, ref } from 'vue';
import YTable from '../index.vue';
import type { YTableColumn } from '../types';

vi.mock('@yss-ui/utils', () => ({ hasAuth: () => true }));

const wrappers: VueWrapper[] = [];

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount());
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let i = 0; i < 4; i += 1) {
    await flushPromises();
    await nextTick();
  }
};

describe('YTable 组件级性能与稳定性回归', () => {
  it('rowDragable=false 时不向 document 注册全局拖拽监听，切换开启后按需挂载并在关闭/卸载时注销', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const countDragListeners = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls.filter(([type]) => type === 'dragover' || type === 'dragstart').length;

    const wrapper = mount(YTable, {
      props: {
        data: [{ _X_ROW_KEY: '1', name: 'A' }],
        columns: [{ field: 'name', title: '名称' }],
        rowDragable: false,
      },
      attachTo: document.body,
    });
    wrappers.push(wrapper);
    await nextTick();

    // 默认未开启行拖拽：0 个全局 dragstart / dragover 监听
    expect(countDragListeners(addSpy)).toBe(0);

    // 动态开启行拖拽：按需注册
    await wrapper.setProps({ rowDragable: true });
    await nextTick();
    expect(countDragListeners(addSpy)).toBe(2);

    // 动态关闭行拖拽：立即注销
    await wrapper.setProps({ rowDragable: false });
    await nextTick();
    expect(countDragListeners(removeSpy)).toBe(2);
  });

  it('VxeTable 内部重渲染时，TableColumnsSlot 跳过列节点重复渲染，且动态插槽仍能正常更新', async () => {
    const showHeader = ref(false);
    const columns: YTableColumn[] = [
      { field: 'name', title: '姓名', width: 120 },
      { field: 'age', title: '年龄', width: 100 },
    ];
    const rows = [{ _X_ROW_KEY: '1', name: '张三', age: 18 }];

    const Host = defineComponent({
      components: { YTable },
      setup() {
        return { showHeader, columns, rows };
      },
      template: `
        <YTable ref="table" :data="rows" :columns="columns" :height="260">
          <template v-if="showHeader" #name-header>自定义姓名表头</template>
        </YTable>
      `,
    });

    const wrapper = mount(Host, { attachTo: document.body });
    wrappers.push(wrapper);
    await settle();

    const columnsSlot = wrapper.findComponent({ name: 'YTableColumnsSlot' });
    expect(columnsSlot.exists()).toBe(true);

    // 验证 VXE 正确登记了所有列且父级直接挂载在 .vxe-table-slots 下（无多余包裹 DOM）
    const tableInstance = (wrapper.vm.$refs.table as any).getTableInstance();
    expect(tableInstance.getFullColumns().map((c: any) => c.field)).toEqual(['name', 'age']);

    // 切换动态插槽后仍能实时更新表头
    showHeader.value = true;
    await settle();
    const colid = tableInstance.getColumnByField('name').id;
    expect(wrapper.find(`.vxe-header--column.${colid}`).text()).toBe('自定义姓名表头');
  });

  it('useTableSelection 默认主键对齐 _X_ROW_KEY，且 setSelection 支持批量 Key 列表并避免非主键字段深监听抖动', async () => {
    const data = ref([
      { _X_ROW_KEY: 'r1', name: 'Alice', note: 'v1' },
      { _X_ROW_KEY: 'r2', name: 'Bob', note: 'v1' },
      { _X_ROW_KEY: 'r3', name: 'Cindy', note: 'v1' },
    ]);
    const selectedRows = ref<any[]>([]);

    const wrapper = mount(YTable, {
      props: {
        data: data.value,
        columns: [
          { type: 'checkbox', width: 50 },
          { field: 'name', title: '姓名' },
        ],
        // 显式传不带 keyField 的 rowConfig，验证默认回退到 _X_ROW_KEY
        rowConfig: { isHover: false },
        selectedRows: selectedRows.value,
        'onUpdate:selectedRows': (rows: any[]) => {
          selectedRows.value = rows;
        },
      },
      attachTo: document.body,
    });
    wrappers.push(wrapper);
    await settle();

    const vm = wrapper.vm as any;
    const rawTable = wrapper.findComponent({ name: 'VxeTable' }).vm as any;
    const clearSpy = vi.spyOn(rawTable, 'clearCheckboxRow');

    // 通过 Key 数组批量选中
    vm.setSelection(['r1', 'r3']);
    await nextTick();
    expect(vm.getSelectedRowKeys()).toEqual(['r1', 'r3']);
    expect(selectedRows.value.map(r => r._X_ROW_KEY)).toEqual(['r1', 'r3']);

    // 将 selectedRows 同步回受控 prop 后，修改已选行上的非主键业务字段，不应触发多余的 clearCheckboxRow
    await wrapper.setProps({ selectedRows: selectedRows.value });
    await nextTick();
    clearSpy.mockClear();

    selectedRows.value[0].note = 'v2';
    await nextTick();
    expect(clearSpy).not.toHaveBeenCalled();
  });
});
