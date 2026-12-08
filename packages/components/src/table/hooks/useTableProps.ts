import { computed } from 'vue';
import type { VxeTablePropTypes } from 'vxe-table';
import { useLocale } from '../../locale/useLocale';
import type { YTableActionConfig, YTableColumn } from '../type';
import { calcActionColumnWidth, resolveAdaptiveDisplayLimit } from '../utils/calcActionWidth';

/** YTable 内部 Tooltip 浮层 class，用于隔离 vxe-table 溢出提示定位修复。 */
const Y_TABLE_TOOLTIP_CLASS = 'y-table-vxe-tooltip';

/**
 * 合并业务侧 popupClassName 与内部 Tooltip class。
 * @param popupClassName - 业务侧传入的 vxe tooltip popupClassName
 * @returns 合并后的 popupClassName
 */
const mergeTooltipPopupClassName = (popupClassName: any) => {
  if (typeof popupClassName === 'function') {
    return (params: any) => [popupClassName(params), Y_TABLE_TOOLTIP_CLASS].filter(Boolean).join(' ');
  }
  return [popupClassName, Y_TABLE_TOOLTIP_CLASS].filter(Boolean).join(' ');
};

/**
 * 为 vxe-table Tooltip 配置追加 YTable 内部浮层 class。
 * @param config - vxe-table tooltip 配置
 * @returns 合并内部 class 后的 tooltip 配置
 */
const mergeYTableTooltipConfig = <T extends Record<string, any> | undefined>(
  config: T
): T & { popupClassName: any } => {
  const tooltipConfig = { ...(config || {}) } as T & { popupClassName: any };
  tooltipConfig.popupClassName = mergeTooltipPopupClassName(tooltipConfig.popupClassName);
  return tooltipConfig;
};

/**
 * 智能横向虚拟滚动默认配置：
 * - `oSize: 2, preSize: 1`：在减少切片重排的同时将单次渲染 DOM 矩阵控制在轻量区间（~250 格），避免大缓冲区拖慢单帧峰值；
 * - `immediate: true`：禁用 VXE 滚动期的空壳占位（`isVNPreEmptyStatus`）与延迟切片，按住滚动条快速拖拽时零白屏、零拖影。
 */
export const DEFAULT_VIRTUAL_X_CONFIG: VxeTablePropTypes.VirtualXConfig = {
  enabled: true,
  gt: 50,
  oSize: 2,
  preSize: 1,
  immediate: true,
};

/**
 * 智能纵向虚拟滚动默认配置：
 * - `oSize: 0, preSize: 1`：保持最小可视行数，防止行列双大缓冲相乘造成单帧 DOM 爆炸；
 * - `immediate: true`：消除快速拖拽时的空白占位闪烁。
 */
export const DEFAULT_VIRTUAL_Y_CONFIG: VxeTablePropTypes.VirtualYConfig = {
  enabled: true,
  gt: 200,
  oSize: 0,
  preSize: 1,
  immediate: true,
};

/**
 * 合并用户虚拟滚动配置与组件库默认缓冲策略。
 * 优先级：用户显式字段 > 废弃 API（scrollX / scrollY） > 组件库默认缓冲配置。
 *
 * @param defaults - 默认虚拟滚动配置
 * @param primary - 新版配置（virtualXConfig / virtualYConfig）
 * @param legacy - 废弃兼容配置（scrollX / scrollY）
 * @returns 合并后的虚拟滚动配置对象
 */
const mergeVirtualScrollConfig = <T extends Record<string, any>>(defaults: T, primary?: T, legacy?: T): T => ({
  ...defaults,
  ...(primary ?? legacy ?? {}),
});

/**
 * 构建透传给底层 vxe-table 的标准化属性集合。
 *
 * @param props - YTable 组件 Props
 * @returns 响应式的 vxe-table 属性配置
 */
export function useTableProps(props: any) {
  const tableProps = computed(() => {
    const {
      id,
      data,
      columns,
      loading,
      customConfig,
      spanMethod,
      expandConfig,
      checkboxConfig,
      radioConfig,
      showActionColumn,
      actionConfig,
      autoFlexColumn,
      rowDragable,
      showDragHandle,
      dragHandleWidth,
      rowDragConfig,
      pageable,
      toolbarConfig,
      toolbarSize,
      toolbarTools,
      optionsMap,
      pagination,
      headerHeight,
      scrollX,
      scrollY,
      virtualXConfig,
      virtualYConfig,
      tooltipConfig,
      headerTooltipConfig,
      footerTooltipConfig,
      ...restProps
    } = props;
    void id;
    void data;
    void columns;
    void loading;
    void customConfig;
    void spanMethod;
    void expandConfig;
    void checkboxConfig;
    void radioConfig;
    void showActionColumn;
    void actionConfig;
    void autoFlexColumn;
    void showDragHandle;
    void dragHandleWidth;
    void pageable;
    void toolbarConfig;
    void toolbarSize;
    void toolbarTools;
    void optionsMap;
    void pagination;
    return {
      ...restProps,
      rowConfig: {
        keyField: '_X_ROW_KEY',
        useKey: true,
        isCurrent: true, // 默认启用当前行高亮
        isHover: true, // 默认启用行悬浮效果
        ...(() => {
          const rc = { ...props.rowConfig };
          delete (rc as any).height;
          return rc;
        })(),
      } as VxeTablePropTypes.RowConfig,
      cellConfig: {
        height: (props as any).cellConfig?.height ?? props.rowConfig?.height ?? 36,
        ...(props as any).cellConfig,
      } as VxeTablePropTypes.CellConfig,
      columnConfig: {
        resizable: true,
        useKey: true,
        ...props.columnConfig,
      } as VxeTablePropTypes.ColumnConfig,
      tooltipConfig: mergeYTableTooltipConfig(tooltipConfig),
      headerTooltipConfig: mergeYTableTooltipConfig(headerTooltipConfig),
      footerTooltipConfig: mergeYTableTooltipConfig(footerTooltipConfig),
      showOverflow: props.showOverflow === true ? 'tooltip' : props.showOverflow,
      showHeaderOverflow: props.showHeaderOverflow === true ? 'tooltip' : props.showHeaderOverflow,
      ...(typeof headerHeight === 'number'
        ? {
            headerCellStyle: {
              height: `${headerHeight}px`,
              lineHeight: `${headerHeight}px`,
            },
          }
        : {}),
      // 智能虚拟滚动配置 - 超过阈值自动启用，并与内置缓冲参数合并（允许用户按字段覆盖）
      // 优先级：用户传入 > 废弃 API 兼容 > 默认智能配置
      virtualXConfig: mergeVirtualScrollConfig(DEFAULT_VIRTUAL_X_CONFIG, virtualXConfig, scrollX),
      virtualYConfig: mergeVirtualScrollConfig(DEFAULT_VIRTUAL_Y_CONFIG, virtualYConfig, scrollY),
      rowDragConfig: rowDragable
        ? ({ enabled: true, showIcon: true, ...(rowDragConfig as any) } as VxeTablePropTypes.RowDragConfig)
        : (rowDragConfig as VxeTablePropTypes.RowDragConfig | undefined),
      // 列拖拽：固定列不允许拖拽（无论表头还是自定义列面板），同时保留业务侧传入的自定义判定钩子
      columnDragConfig: (() => {
        const userDragConfig = ((props as any).columnDragConfig || {}) as Record<string, any>;
        const userDisabledMethod = userDragConfig.disabledMethod;
        const userDragEndMethod = userDragConfig.dragEndMethod;
        return {
          animation: false, // 关闭拖拽动画以避免分组列拖拽卡顿
          ...userDragConfig,
          disabledMethod: (params: any) => {
            const col = params?.column as { fixed?: any } | undefined;
            if (col?.fixed) return true;
            return typeof userDisabledMethod === 'function' ? Boolean(userDisabledMethod(params)) : false;
          },
          dragEndMethod: (params: any) => {
            const { oldColumn, newColumn, dragColumn } = params || {};
            const hasFixed = [oldColumn, newColumn, dragColumn].some((c: any) => c && (c.fixed || c.renderFixed));
            if (hasFixed) return false;
            return typeof userDragEndMethod === 'function' ? userDragEndMethod(params) !== false : true;
          },
        } as VxeTablePropTypes.ColumnDragConfig;
      })(),
    };
  });
  return { tableProps };
}

/**
 * 合并并缓存操作列配置（支持顶层 actionConfig 与列级 actionConfig）。
 *
 * @param props - 包含顶层 actionConfig 与列定义的 Props
 * @returns 顶层缓存配置与列级解析函数
 */
export function useActionConfig(props: { actionConfig?: YTableActionConfig; columns?: YTableColumn[] }) {
  const { t, localeName } = useLocale('table');

  const computeActionConfig = (column?: YTableColumn): YTableActionConfig => {
    const colCfg = (column as any)?.actionConfig as YTableActionConfig | undefined;
    const isEn = localeName.value === 'en-US';
    const mergedButtons = colCfg?.buttons ?? props.actionConfig?.buttons ?? [];
    const mergedTitle = colCfg?.title ?? props.actionConfig?.title ?? t('actionTitle');
    const mergedMoreRenderType = colCfg?.moreRenderType ?? props.actionConfig?.moreRenderType ?? 'moreButton';
    const mergedMoreText = colCfg?.moreText ?? props.actionConfig?.moreText;
    const userDisplayLimit = colCfg?.displayLimit ?? props.actionConfig?.displayLimit;
    const userWidth = colCfg?.width ?? props.actionConfig?.width;

    const displayLimit = resolveAdaptiveDisplayLimit({
      buttons: mergedButtons,
      userDisplayLimit,
      isEn,
    });

    const width = calcActionColumnWidth({
      buttons: mergedButtons,
      displayLimit,
      userWidth,
      isEn,
      title: mergedTitle,
      moreRenderType: mergedMoreRenderType,
      moreText: mergedMoreText,
    });

    const base: YTableActionConfig = {
      title: mergedTitle,
      width,
      align: 'center',
      fixed: 'right',
      displayLimit,
      moreRenderType: mergedMoreRenderType,
      buttons: mergedButtons,
      moreText: mergedMoreText,
    };
    return { ...base, ...(props.actionConfig || {}), ...(colCfg || {}), width, displayLimit };
  };

  /** 缓存的顶层操作列配置，避免模板及每行单元格重复计算按钮宽度 */
  const topActionConfig = computed<YTableActionConfig>(() => computeActionConfig());

  const resolveActionConfig = (column?: YTableColumn): YTableActionConfig => {
    if (!column) return topActionConfig.value;
    return computeActionConfig(column);
  };

  return { topActionConfig, resolveActionConfig };
}
