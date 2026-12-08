import { watch, nextTick, type Ref } from 'vue';
import type { YTableProps } from '../type';

/**
 * YTable 多选与受控状态管理 Hook
 *
 * @param props 组件 Props
 * @param emit 组件 Emit 函数
 * @param tableRef 底层 vxe-table 组件实例引用
 */
export function useTableSelection(props: YTableProps, emit: any, tableRef: Ref<any>) {
  /** 内部主动触发标记，避免内部 emit 触发 watch 导致死循环或多余回流 */
  let isInternalChanging = false;

  /** 获取当前表格唯一键字段名（与 useTableProps 默认 rowConfig.keyField 对齐） */
  const getKeyField = (): string => {
    return (props.rowConfig as any)?.keyField || '_X_ROW_KEY';
  };

  /**
   * 从表格中提取当前选中的行数据列表
   *
   * @param rawParams 原始事件参数（若提供则优先使用事件中的最新选中记录）
   * @returns 选中行列表
   */
  const getSelectedRecords = (rawParams?: any): any[] => {
    const source = rawParams as { records?: any[]; checkedRecords?: any[]; selection?: any[] } | undefined;
    const fromParams = source?.records ?? source?.checkedRecords ?? source?.selection;
    if (Array.isArray(fromParams)) {
      return fromParams;
    }
    const xTable = tableRef.value;
    if (xTable && typeof xTable.getCheckboxRecords === 'function') {
      return xTable.getCheckboxRecords() || [];
    }
    return [];
  };

  /**
   * 触发多选状态同步与事件派发
   *
   * @param rawParams 原始事件参数
   * @param eventType 事件类型 ('checkbox-change' | 'checkbox-all')
   */
  const syncSelection = (rawParams?: any, eventType?: 'checkbox-change' | 'checkbox-all') => {
    isInternalChanging = true;
    try {
      const records = getSelectedRecords(rawParams);
      const keyField = getKeyField();
      const keys = records.map(row => (row ? row[keyField] : undefined)).filter(k => k !== undefined && k !== null);

      emit('update:selectedRows', records);
      emit('update:selectedRowKeys', keys);
      emit('selection-change', {
        selectedRows: records,
        selectedRowKeys: keys,
        records,
        row: rawParams?.row,
        checked: rawParams?.checked,
        event: rawParams?.event || rawParams,
      });

      if (eventType) {
        emit(eventType, rawParams);
      }
    } finally {
      nextTick(() => {
        isInternalChanging = false;
      });
    }
  };

  /**
   * 处理单行勾选变动事件
   *
   * @param params 原始事件对象
   */
  const handleCheckboxChange = (params: any) => {
    syncSelection(params, 'checkbox-change');
  };

  /**
   * 处理全选/全不选变动事件
   *
   * @param params 原始事件对象
   */
  const handleCheckboxAll = (params: any) => {
    syncSelection(params, 'checkbox-all');
  };

  /**
   * 比较两个 Key 数组内容是否一致
   */
  const areKeysEqual = (a?: (string | number)[], b?: (string | number)[]): boolean => {
    if (!a && !b) return true;
    if (!a || !b) return false;
    if (a.length !== b.length) return false;
    const setA = new Set(a);
    return b.every(k => setA.has(k));
  };

  /** 按 Key 集合以 O(N + M) 从表格全量数据中匹配目标行并更新勾选态 */
  const applySelectionByKeys = (newKeys: (string | number)[]) => {
    const xTable = tableRef.value;
    if (!xTable) return;

    const keyField = getKeyField();
    const currentRecords = getSelectedRecords();
    const currentKeys = currentRecords.map(r => r?.[keyField]);

    if (areKeysEqual(newKeys, currentKeys)) return;

    if (!newKeys || newKeys.length === 0) {
      xTable.clearCheckboxRow?.();
      return;
    }

    const fullData = xTable.getTableData?.().fullData || (props.data as any[]) || [];
    const keySet = new Set(newKeys);
    const targetRows = fullData.filter((row: any) => keySet.has(row?.[keyField]));

    if (typeof xTable.setCheckboxRow === 'function') {
      xTable.clearCheckboxRow?.();
      if (targetRows.length > 0) {
        xTable.setCheckboxRow(targetRows, true);
      }
    }
  };

  /**
   * 监听外部 selectedRowKeys 受控变动（浅拷贝标量键数组，兼容原地变更且无深层开销）
   */
  watch(
    () => (props.selectedRowKeys ? props.selectedRowKeys.slice() : undefined),
    newKeys => {
      if (isInternalChanging || newKeys === undefined) return;
      applySelectionByKeys(newKeys);
    }
  );

  /**
   * 监听外部 selectedRows 受控变动（仅投影行主键列表，避免 deep watch 遍历海量业务字段）
   */
  watch(
    () => {
      if (props.selectedRows === undefined) return undefined;
      const keyField = getKeyField();
      return (props.selectedRows || [])
        .map((r: any) => r?.[keyField])
        .filter((k: any) => k !== undefined && k !== null);
    },
    newKeys => {
      if (isInternalChanging || newKeys === undefined) return;
      applySelectionByKeys(newKeys);
    }
  );

  /**
   * 外部调用：清空所有选中行
   */
  const clearSelection = () => {
    const xTable = tableRef.value;
    xTable?.clearCheckboxRow?.();
    syncSelection({ records: [] });
  };

  /**
   * 外部调用：获取当前选中行数据
   */
  const getSelectedRows = (): any[] => {
    return getSelectedRecords();
  };

  /**
   * 外部调用：获取当前选中行 Key 列表
   */
  const getSelectedRowKeys = (): (string | number)[] => {
    const keyField = getKeyField();
    return getSelectedRecords()
      .map(r => r[keyField])
      .filter(k => k !== undefined && k !== null);
  };

  /**
   * 外部调用：设置选中行（支持行数组或 Key 数组，使用 Map 索引保持 O(N + M)）
   */
  const setSelection = (rowsOrKeys: any[]) => {
    const xTable = tableRef.value;
    if (!xTable || !Array.isArray(rowsOrKeys)) return;

    const keyField = getKeyField();
    const fullData = xTable.getTableData?.().fullData || (props.data as any[]) || [];
    const needsLookup = rowsOrKeys.some(item => !item || typeof item !== 'object');
    let rowByKey: Map<unknown, any> | undefined;
    if (needsLookup) {
      rowByKey = new Map();
      for (let i = 0; i < fullData.length; i += 1) {
        const row = fullData[i];
        const key = row?.[keyField];
        if (key !== undefined && key !== null && !rowByKey.has(key)) {
          rowByKey.set(key, row);
        }
      }
    }

    const targetRows = rowsOrKeys
      .map((item: any) => {
        if (item && typeof item === 'object') return item;
        return rowByKey?.get(item);
      })
      .filter(Boolean);

    xTable.clearCheckboxRow?.();
    if (targetRows.length > 0) {
      xTable.setCheckboxRow(targetRows, true);
    }
    syncSelection();
  };

  return {
    handleCheckboxChange,
    handleCheckboxAll,
    clearSelection,
    getSelectedRows,
    getSelectedRowKeys,
    setSelection,
    syncSelection,
  };
}
