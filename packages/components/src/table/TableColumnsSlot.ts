import { defineComponent, h, inject, type PropType } from 'vue';
import { VxeColumn } from 'vxe-table';
import ActionColumn from './ActionColumn.vue';
import TableColumnNode, { getColumnNodeKey, Y_TABLE_COLUMN_NODE_CONTEXT } from './TableColumnNode';
import type { YTableActionConfig, YTableColumn } from './types';

/**
 * YTable 列插槽隔离组件：
 *
 * vxe-table 每次重渲染（含横向/纵向虚拟滚动切片更新）都会重新调用默认插槽 `slots.default()`。
 * 若将列循环与插槽签名直接写在 `YTable` 模板的 `<vxe-table>` 默认插槽内，
 * 每次滚动都会遍历全部业务列并重复执行 `getSlotKeys($slots)`。
 *
 * 本组件不产生额外包裹 DOM（返回 Fragment），确保 `vxe-column` / `vxe-colgroup` 仍为
 * `.vxe-table-slots` 的直接子元素（不影响 vxe-table 按 DOM 位置登记列顺序），
 * 同时利用 Vue 组件级 Props 浅比较，在滚动期间以 O(1) 跳过全部列节点 Diff。
 */
const TableColumnsSlot = defineComponent({
  name: 'YTableColumnsSlot',
  props: {
    /** 归一化后的业务列配置 */
    columns: {
      type: Array as PropType<YTableColumn[]>,
      required: true,
    },
    /** 当前 YTable 插槽键签名（用于感知外部 v-if 动态增删插槽） */
    slotKeys: {
      type: String,
      default: '',
    },
    /** 是否开启行拖拽排序 */
    rowDragable: {
      type: Boolean,
      default: false,
    },
    /** 是否显示拖拽把手列 */
    showDragHandle: {
      type: Boolean,
      default: true,
    },
    /** 拖拽把手列宽度 */
    dragHandleWidth: {
      type: [Number, String] as PropType<number | string>,
      default: 46,
    },
    /** 是否追加顶层 actionConfig 操作列 */
    appendActionColumn: {
      type: Boolean,
      default: false,
    },
    /** 缓存后的顶层操作列配置 */
    topActionConfig: {
      type: Object as PropType<YTableActionConfig | null>,
      default: null,
    },
  },
  setup(props) {
    const injected = inject(Y_TABLE_COLUMN_NODE_CONTEXT, null);
    if (!injected) {
      throw new Error('[YTable] YTableColumnsSlot 只能在 YTable 内部使用');
    }
    const ctx = injected;

    return () => {
      const nodes = [];

      // 行拖拽把手（可选；使用 vxe 内置 drag-sort 展示拖拽图标）
      if (props.rowDragable && props.showDragHandle) {
        nodes.push(
          h(VxeColumn as any, {
            key: '__yss_drag_handle__',
            width: props.dragHandleWidth,
            align: 'center',
            resizable: false,
            showOverflow: false,
            dragSort: true,
          })
        );
      }

      // 业务列：递归渲染，children 存在时为 vxe-colgroup，支持任意层级分组表头
      const { columns, slotKeys } = props;
      for (let index = 0; index < columns.length; index += 1) {
        const column = columns[index];
        nodes.push(
          h(TableColumnNode, {
            key: getColumnNodeKey(column, index),
            column,
            slotKeys,
          })
        );
      }

      // 追加操作列（顶层 actionConfig 生效且列中未声明）
      if (props.appendActionColumn && props.topActionConfig) {
        const cfg = props.topActionConfig;
        const { slots } = ctx;
        const moreSlotName = slots['action-more-icon']
          ? 'action-more-icon'
          : slots.actionMoreIcon
            ? 'actionMoreIcon'
            : undefined;

        nodes.push(
          h(
            VxeColumn as any,
            {
              key: '__yss_action__',
              field: '__yss_action__',
              title: cfg.title,
              width: cfg.width,
              align: cfg.align || 'center',
              fixed: cfg.fixed || 'right',
            },
            {
              default: (scope: any) =>
                h(
                  ActionColumn,
                  {
                    buttons: cfg.buttons as any,
                    displayLimit: cfg.displayLimit,
                    moreRenderType: cfg.moreRenderType,
                    moreText: cfg.moreText,
                    closeOnScroll: cfg.closeOnScroll !== false,
                    scope,
                  },
                  moreSlotName ? { more: () => slots[moreSlotName]?.() } : undefined
                ),
            }
          )
        );
      }

      return nodes;
    };
  },
});

export default TableColumnsSlot;
