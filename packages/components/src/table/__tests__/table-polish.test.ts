import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { useNormalizedColumns } from '../hooks/useColumns';
import { DEFAULT_VIRTUAL_X_CONFIG, DEFAULT_VIRTUAL_Y_CONFIG, useTableProps } from '../hooks/useTableProps';
import type { YTableColumn } from '../types';

describe('YTable 工程质量与性能打磨契约（纯逻辑）', () => {
  it('useNormalizedColumns 不应原地修改外部传入的列对象，且兼容冻结对象与动态开关 autoFlexColumn', () => {
    const col1: YTableColumn = Object.freeze({ field: 'name', title: '姓名', width: 120 });
    const col2: YTableColumn = Object.freeze({ field: 'remark', title: '备注', width: 160 });
    const columns = ref<YTableColumn[]>([col1, col2]);
    const autoFlexColumn = ref(true);

    const { normalizedColumns } = useNormalizedColumns({ columns, autoFlexColumn });

    // 末列仅生成新副本，原始冻结对象不受破坏
    expect(col2.width).toBe(160);
    expect(normalizedColumns.value[0]).toBe(col1);
    expect(normalizedColumns.value[1]).not.toBe(col2);
    expect(normalizedColumns.value[1].width).toBeUndefined();
    expect(normalizedColumns.value[1].minWidth).toBe(120);

    // 关闭 autoFlexColumn 后，原列宽完整恢复
    autoFlexColumn.value = false;
    expect(normalizedColumns.value[1]).toBe(col2);
    expect(normalizedColumns.value[1].width).toBe(160);
  });

  it('useTableProps 智能合并 virtualXConfig / virtualYConfig 默认缓冲区并尊重用户覆盖', () => {
    const { tableProps: defaultProps } = useTableProps({});
    expect(defaultProps.value.virtualXConfig).toEqual(DEFAULT_VIRTUAL_X_CONFIG);
    expect(defaultProps.value.virtualYConfig).toEqual(DEFAULT_VIRTUAL_Y_CONFIG);

    // 仅传 gt 时继承默认 oSize / preSize / immediate
    const { tableProps: partialProps } = useTableProps({
      virtualXConfig: { enabled: true, gt: 60 },
      virtualYConfig: { enabled: true, gt: 100 },
    });
    expect(partialProps.value.virtualXConfig).toEqual({
      enabled: true,
      gt: 60,
      oSize: DEFAULT_VIRTUAL_X_CONFIG.oSize,
      preSize: DEFAULT_VIRTUAL_X_CONFIG.preSize,
      immediate: DEFAULT_VIRTUAL_X_CONFIG.immediate,
    });
    expect(partialProps.value.virtualYConfig).toEqual({
      enabled: true,
      gt: 100,
      oSize: DEFAULT_VIRTUAL_Y_CONFIG.oSize,
      preSize: DEFAULT_VIRTUAL_Y_CONFIG.preSize,
      immediate: DEFAULT_VIRTUAL_Y_CONFIG.immediate,
    });

    // 用户显式禁用或自定义缓冲区时完全尊重
    const { tableProps: customProps } = useTableProps({
      virtualXConfig: { enabled: false, oSize: 0, preSize: 1 },
    });
    expect(customProps.value.virtualXConfig).toMatchObject({
      enabled: false,
      oSize: 0,
      preSize: 1,
    });
  });

  it('useTableProps.columnDragConfig 阻止固定列拖拽的同时保留业务自定义钩子', () => {
    const userDisabled = vi.fn((params: any) => params?.column?.field === 'locked');
    const userDragEnd = vi.fn((params: any) => params?.newColumn?.field !== 'forbidden');

    const { tableProps } = useTableProps({
      columnDragConfig: {
        disabledMethod: userDisabled,
        dragEndMethod: userDragEnd,
      },
    });

    const dragCfg = tableProps.value.columnDragConfig as any;
    // 固定列直接被内置规则禁用，不放行
    expect(dragCfg.disabledMethod({ column: { field: 'seq', fixed: 'left' } })).toBe(true);
    // 非固定列走业务自定义 disabledMethod
    expect(dragCfg.disabledMethod({ column: { field: 'locked' } })).toBe(true);
    expect(dragCfg.disabledMethod({ column: { field: 'normal' } })).toBe(false);
    expect(userDisabled).toHaveBeenCalledTimes(2);

    // 涉及固定列的落点直接拒绝
    expect(dragCfg.dragEndMethod({ oldColumn: { fixed: 'left' }, newColumn: { field: 'a' } })).toBe(false);
    // 非固定列走业务自定义 dragEndMethod
    expect(dragCfg.dragEndMethod({ oldColumn: { field: 'a' }, newColumn: { field: 'forbidden' } })).toBe(false);
    expect(dragCfg.dragEndMethod({ oldColumn: { field: 'a' }, newColumn: { field: 'ok' } })).toBe(true);
    expect(userDragEnd).toHaveBeenCalledTimes(2);
  });

  it('global.less 不应再用 180px !important 截断自定义筛选模板，且需具备滚动裁剪并移除全局 :has()', () => {
    const globalLess = readFileSync(resolve(__dirname, '../global.less'), 'utf8');

    // .vxe-table--filter-body 仍保留默认最大高度变量保护
    expect(globalLess).toMatch(
      /\.vxe-table--filter-wrapper\s+\.vxe-table--filter-body\s*\{\s*max-height:\s*var\(--y-table-filter-max-height\)\s*!important;/
    );
    // 自定义筛选模板不得与 filter-body 混用 !important 高度锁死，并具备 overflow 裁剪防止遮挡底部按钮
    expect(globalLess).not.toMatch(/\.vxe-table--filter-template[^}]*!important/);
    expect(globalLess).toMatch(
      /\.vxe-table--filter-wrapper\s+\.vxe-table--filter-template\s*\{[^}]*overflow:\s*hidden\s+auto;/
    );
    // 移除全局单元格 :has() 选择器
    expect(globalLess).not.toContain('.vxe-cell--wrapper:has(');
  });
});
