import { type YTableColumn } from '@yss-ui/components';
import { ref, shallowRef, type Ref, type ShallowRef } from 'vue';

export interface ColumnFilterOption {
  label: string;
  value: string;
}

export interface ColumnFilterState {
  values: string[];
}

export interface UseColumnCustomSearchReturn {
  tableRef: Ref<any>;
  tableData: ShallowRef<Record<string, string>[]>;
  columns: ShallowRef<YTableColumn[]>;
  columnSearchKeywords: Ref<Record<string, string>>;
  virtualListRef: Ref<any>;
  VIRTUAL_ITEM_HEIGHT: number;
  VIRTUAL_VIEWPORT_HEIGHT: number;
  getFilteredOptions: (field: string) => ColumnFilterOption[];
  isOptionChecked: (column: any, value: string) => boolean;
  isAllChecked: (field: string, column: any) => boolean;
  isIndeterminate: (field: string, column: any) => boolean;
  handleCheckAll: (field: string, column: any, $panel: any) => void;
  handleOptionChange: (column: any, value: string, checked: boolean, $panel: any) => void;
  handleSearchInput: () => void;
  resetSearchKeywords: () => void;
  customConfig: Ref<Record<string, any>>;
  virtualXConfig: Ref<{ enabled: boolean; gt: number; oSize?: number; preSize?: number; immediate?: boolean }>;
  virtualYConfig: Ref<{ enabled: boolean; gt: number; oSize?: number; preSize?: number; immediate?: boolean }>;
  rowConfig: Ref<Record<string, any>>;
}

/**
 * 按选中值数组引用缓存 Set，保证 VirtualList 渲染与 1200 行本地 filterMethod 均为 O(1) 查找。
 */
const selectedSetCache = new WeakMap<string[], Set<string>>();

/**
 * 读取某列筛选占位项中的已选值集合（O(1) 缓存）。
 *
 * @param column vxe 列对象
 * @returns 已选值 Set
 */
const getSelectedSet = (column: any): Set<string> => {
  const values: string[] | undefined = column?.filters?.[0]?.data?.values;
  if (!Array.isArray(values) || values.length === 0) {
    return new Set();
  }
  let cached = selectedSetCache.get(values);
  if (!cached) {
    cached = new Set(values);
    selectedSetCache.set(values, cached);
  }
  return cached;
};

/**
 * 大数据量列筛选 + 搜索 + 虚拟列表 Demo 逻辑。
 *
 * 性能优化要点：
 * 1. 大数据行与列定义使用 `shallowRef`，避免为 1200 × 70 = 84,000 个单元格建立深层响应式代理；
 * 2. 每列仅向 VXE 提供 1 个轻量状态占位项 `filters: [{ data: { values: [] } }]`，
 *    避免将 1200 条候选项直接塞入 `column.filters` 导致横向滚动时表头反复全量扫描响应式数组；
 * 3. 全量候选项保存在只读普通对象映射中，配合 `VirtualList` 渲染与 O(1) `Set` 勾选/筛选。
 *
 * @returns Demo 所需的响应式状态与方法
 */
export const useColumnCustomSearch = (): UseColumnCustomSearchReturn => {
  const tableRef = ref<any>();

  /** 从数据中提取某列唯一值（去重后升序） */
  const getUniqueValues = (data: Record<string, string>[], field: string): string[] => {
    const unique = new Set<string>();
    for (let i = 0; i < data.length; i += 1) {
      unique.add(String(data[i][field] ?? ''));
    }
    return Array.from(unique).sort();
  };

  // 构造 1200 行 × 70 列大数据（使用 shallowRef，零深层 Proxy 开销）
  const rawRows: Record<string, string>[] = [];
  for (let r = 0; r < 1200; r += 1) {
    const row: Record<string, string> = { _X_ROW_KEY: `row_${r}` };
    for (let c = 1; c <= 70; c += 1) {
      // 模拟第三列部分字段为空（每隔 3 行或行号能被 5 整除时为空）
      if (c === 3 && (r % 3 === 0 || r % 5 === 0)) {
        row[`col${c}`] = '';
      } else {
        row[`col${c}`] = `内容${r + 1}-${c}`;
      }
    }
    rawRows.push(row);
  }
  const tableData = shallowRef<Record<string, string>[]>(rawRows);

  // 每列的搜索关键词（仅需轻量扁平状态）
  const columnSearchKeywords = ref<Record<string, string>>({});
  // 每列只读全量候选项（普通对象，不进入响应式代理）
  const columnAllOptions: Record<string, readonly ColumnFilterOption[]> = Object.create(null);

  // 当前打开筛选面板内的 VirtualList 实例引用
  const virtualListRef = ref<any>(null);

  // 虚拟列表参数（总高 = 搜索 41px + 全选 32px + 列表 180px = 253px，贴合 480px 表格可用弹层空间）
  const VIRTUAL_ITEM_HEIGHT = 32;
  const VIRTUAL_VIEWPORT_HEIGHT = 180;

  /** 本地筛选方法：借助 WeakMap Set 缓存实现 O(1) 单行匹配 */
  const matchColumnFilter = ({ option, cellValue }: any): boolean => {
    const values: string[] | undefined = option?.data?.values;
    if (!Array.isArray(values) || values.length === 0) return true;
    let selectedSet = selectedSetCache.get(values);
    if (!selectedSet) {
      selectedSet = new Set(values);
      selectedSetCache.set(values, selectedSet);
    }
    return selectedSet.has(String(cellValue ?? ''));
  };

  /** 重置筛选条件（点弹窗「重置」或外部 clearFilter 均会自动触发） */
  const resetColumnFilter = ({ options }: any) => {
    (options || []).forEach((opt: any) => {
      opt.data = { values: [] } satisfies ColumnFilterState;
    });
  };

  // 生成 71 列（序号列 + 70 个可筛选数据列）
  const builtColumns: YTableColumn[] = [
    { type: 'seq' as const, title: '序号', width: 60, align: 'center', fixed: 'left' },
  ];

  for (let i = 0; i < 70; i += 1) {
    const field = `col${i + 1}`;
    const uniqueValues = getUniqueValues(rawRows, field);
    columnAllOptions[field] = Object.freeze(
      uniqueValues.map(value => Object.freeze({ label: value || '(空白)', value }))
    );
    columnSearchKeywords.value[field] = '';

    builtColumns.push({
      field,
      title: `备注${i + 1}`,
      width: 120,
      filterable: true,
      filterMultiple: true,
      // 仅保留 1 个状态占位项，彻底避免 VXE 表头重绘时扫描 1200 项响应式数组
      filters: [{ data: { values: [] } satisfies ColumnFilterState }],
      filterMethod: matchColumnFilter,
      filterResetMethod: resetColumnFilter,
    });
  }
  const columns = shallowRef<YTableColumn[]>(builtColumns);

  /** 按当前搜索关键字过滤某列候选项 */
  const getFilteredOptions = (field: string): ColumnFilterOption[] => {
    const allOptions = columnAllOptions[field] || [];
    const keyword = columnSearchKeywords.value[field]?.trim().toLowerCase() || '';
    if (!keyword) return allOptions as ColumnFilterOption[];
    return allOptions.filter(opt => opt.label.toLowerCase().includes(keyword));
  };

  /** 判断单个选项是否已勾选（O(1)） */
  const isOptionChecked = (column: any, value: string): boolean => {
    return getSelectedSet(column).has(value);
  };

  /** 判断当前过滤结果是否已全部勾选 */
  const isAllChecked = (field: string, column: any): boolean => {
    const filtered = getFilteredOptions(field);
    if (filtered.length === 0) return false;
    const selectedSet = getSelectedSet(column);
    if (selectedSet.size < filtered.length) return false;
    return filtered.every(opt => selectedSet.has(opt.value));
  };

  /** 判断当前过滤结果是否处于半选状态 */
  const isIndeterminate = (field: string, column: any): boolean => {
    const filtered = getFilteredOptions(field);
    if (filtered.length === 0) return false;
    const selectedSet = getSelectedSet(column);
    if (selectedSet.size === 0) return false;
    let hitCount = 0;
    for (let i = 0; i < filtered.length; i += 1) {
      if (selectedSet.has(filtered[i].value)) {
        hitCount += 1;
        if (hitCount < i + 1) return true;
      } else if (hitCount > 0) {
        return true;
      }
    }
    return hitCount > 0 && hitCount < filtered.length;
  };

  /** 同步选中值到 VXE 唯一占位项（无需强制重挂载，滚动位置天然稳定） */
  const commitSelectedValues = (column: any, nextValues: string[], $panel: any) => {
    const filterOption = column?.filters?.[0];
    if (!filterOption) return;
    filterOption.data = { values: nextValues } satisfies ColumnFilterState;
    $panel.changeOption(null, nextValues.length > 0, filterOption);
  };

  /** 全选 / 取消全选（仅切换当前搜索命中项，O(N) 且只同步一次 $panel） */
  const handleCheckAll = (field: string, column: any, $panel: any) => {
    const filtered = getFilteredOptions(field);
    const nextSet = new Set(getSelectedSet(column));
    const shouldUncheck = isAllChecked(field, column);
    for (let i = 0; i < filtered.length; i += 1) {
      if (shouldUncheck) {
        nextSet.delete(filtered[i].value);
      } else {
        nextSet.add(filtered[i].value);
      }
    }
    commitSelectedValues(column, Array.from(nextSet), $panel);
  };

  /** 单个选项勾选变化（O(1) 更新，零重挂载、零滚动跳动） */
  const handleOptionChange = (column: any, value: string, checked: boolean, $panel: any) => {
    const nextSet = new Set(getSelectedSet(column));
    if (checked) {
      nextSet.add(value);
    } else {
      nextSet.delete(value);
    }
    commitSelectedValues(column, Array.from(nextSet), $panel);
  };

  /** 搜索输入时重置虚拟列表滚动到顶部 */
  const handleSearchInput = () => {
    const list = virtualListRef.value;
    if (list && typeof list.scrollTo === 'function') {
      list.scrollTo({ index: 0 });
    }
  };

  /** 清空所有列的搜索框输入 */
  const resetSearchKeywords = () => {
    const next: Record<string, string> = {};
    Object.keys(columnSearchKeywords.value).forEach(field => {
      next[field] = '';
    });
    columnSearchKeywords.value = next;
  };

  // 仅保留“字段显隐”的列设置（禁用排序与固定）
  const customConfig = ref({
    allowFixed: false,
    allowSort: false,
    storage: {
      enabled: true,
      key: 'yss-ui:table:demo-column-custom-search:columns',
    },
  });

  /** 虚拟滚动配置（轻量缓冲 + immediate 实时渲染，按住滚动条快拖零白屏且无单帧尖峰） */
  const virtualXConfig = ref({ enabled: true, gt: 50, oSize: 2, preSize: 1, immediate: true });
  const virtualYConfig = ref({ enabled: true, gt: 100, oSize: 0, preSize: 1, immediate: true });

  /** 行配置 - 行标识配置 */
  const rowConfig = ref({ keyField: '_X_ROW_KEY', useKey: true });

  return {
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
  };
};
