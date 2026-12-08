import { nextTick, onBeforeUnmount } from 'vue';

export function useTableEvents(emit: any, tableRef?: any) {
  let dropHighlightTimer: ReturnType<typeof setTimeout> | null = null;
  let dropHighlightNode: Element | null = null;
  let disposed = false;

  const clearDropHighlight = () => {
    if (dropHighlightTimer !== null) {
      clearTimeout(dropHighlightTimer);
      dropHighlightTimer = null;
    }
    if (dropHighlightNode) {
      dropHighlightNode.classList.remove('row--drag-dropped');
      dropHighlightNode = null;
    }
  };

  onBeforeUnmount(() => {
    disposed = true;
    clearDropHighlight();
  });
  const handleCurrentRowChange = (params: any) => {
    emit('current-row-change', params);
    emit('current-change', params);
  };

  const handleCellClick = (params: any) => emit('cell-click', params);
  const handleEditClosed = (params: any) => emit('edit-closed', params);
  const handleEditActivated = (params: any) => emit('edit-activated', params);
  const handleFilterChange = (params: any) => emit('filter-change', params);

  const handleRowDragend = (params?: any) => {
    const xTable = tableRef?.value;

    // 1. 拖拽松开时强制失焦，立即清除旧位置手柄在浏览器中残留的伪类状态
    try {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    } catch {
      // 忽略
    }

    if (xTable) {
      // 2. 清理 vxe-table 内部悬停与旧指针引用
      if (xTable.internalData) {
        xTable.internalData.prevDragRow = null;
        xTable.internalData.dragRow = null;
        xTable.internalData.hoverRow = null;
      }
      xTable.clearHoverRow?.();

      // 3. 在下一个 Tick 执行清理与新放置行的短暂渐隐高亮提示 (Drop Highlight)
      nextTick(() => {
        if (disposed) return;
        xTable.clearHoverRow?.();
        if (xTable.internalData) {
          xTable.internalData.hoverRow = null;
        }

        const draggedRow = params?.row;
        if (draggedRow && xTable.$el) {
          try {
            const rowid = xTable.getRowid?.(draggedRow);
            if (rowid !== undefined) {
              const trNode = xTable.$el.querySelector(`tr[rowid="${rowid}"]`);
              if (trNode) {
                clearDropHighlight();
                void (trNode as HTMLElement).offsetWidth; // 触发重绘确保动画可重复播
                trNode.classList.add('row--drag-dropped');
                dropHighlightNode = trNode;
                dropHighlightTimer = setTimeout(() => {
                  clearDropHighlight();
                }, 850);
              }
            }
          } catch {
            // 忽略
          }
        }
      });

      xTable.recalculate?.();
    }

    const data = xTable?.getTableData?.().fullData || [];
    emit('update:data', data);
    emit('row-dragend', { ...params, data });
  };

  return {
    handleCurrentRowChange,
    handleCellClick,
    handleEditClosed,
    handleEditActivated,
    handleFilterChange,
    handleRowDragend,
  };
}
