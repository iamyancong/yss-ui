import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, onUpdated, watch, type Ref } from 'vue';

/** 底层 Tree 实例中用于同步虚拟滚动位置的运行时接口。 */
export interface ScrollableTreeInstance {
  /** 滚动到指定像素偏移或目标节点。 */
  scrollTo?: (
    scroll:
      | number
      | {
          key?: string | number;
          index?: number;
          align?: 'top' | 'bottom' | 'auto';
          offset?: number;
        }
  ) => void;
}

/** YTree 虚拟滚动状态同步 Hook 的配置参数。 */
export interface UseTreeScrollSyncOptions {
  /** YTree 根节点 DOM 引用。 */
  rootElRef: Ref<HTMLElement | null>;
  /** 内部 ATree 组件实例引用。 */
  treeRef: Ref<ScrollableTreeInstance | null>;
  /** 当前渲染的树数据引用，用于在数据变动后校验滚动偏移一致性。 */
  renderedTreeData: Ref<unknown[]>;
  /** 树滚动容器高度引用，用于在高度变动后校验滚动偏移一致性。 */
  height: Ref<number | undefined>;
}

/**
 * 在 YTree 内容区内按后缀语义查找虚拟滚动容器，兼容自定义 ConfigProvider prefixCls。
 *
 * @param root - YTree 根节点元素
 * @returns 虚拟滚动容器元素，未找到时返回 null
 */
const findTreeListHolder = (root: HTMLElement | null | undefined): HTMLElement | null => {
  if (!root) return null;
  const bodyEl = root.querySelector<HTMLElement>('.y-tree__body');
  if (!bodyEl) return null;
  const divs = bodyEl.querySelectorAll<HTMLElement>('div');
  for (const el of Array.from(divs)) {
    if (Array.from(el.classList).some(cls => cls.endsWith('-list-holder'))) {
      return el;
    }
  }
  return null;
};

/**
 * 在滚动容器内查找虚拟滚动内层偏移容器，兼容自定义 ConfigProvider prefixCls。
 *
 * @param holder - 虚拟滚动容器元素
 * @returns 内层偏移容器元素，未找到时返回 null
 */
const findTreeListHolderInner = (holder: HTMLElement | null | undefined): HTMLElement | null => {
  if (!holder) return null;
  const divs = holder.querySelectorAll<HTMLElement>('div');
  for (const el of Array.from(divs)) {
    if (Array.from(el.classList).some(cls => cls.endsWith('-list-holder-inner'))) {
      return el;
    }
  }
  return null;
};

/**
 * 解析 CSS transform 字符串中的垂直平移量（px）。
 *
 * @param transform - 行内或计算后的 transform 样式字符串
 * @returns 非负垂直偏移像素值
 */
export const parseTranslateY = (transform: string | null | undefined): number => {
  if (!transform || transform === 'none') return 0;

  const translateYMatch = transform.match(/translateY\(\s*(-?\d+(?:\.\d+)?)px\s*\)/i);
  if (translateYMatch) {
    const value = Number(translateYMatch[1]);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  const matrix3dMatch = transform.match(/matrix3d\(([^)]+)\)/i);
  if (matrix3dMatch) {
    const parts = matrix3dMatch[1].split(',').map(part => Number(part.trim()));
    const ty = parts[13];
    return Number.isFinite(ty) ? Math.max(0, ty) : 0;
  }

  const matrixMatch = transform.match(/matrix\(([^)]+)\)/i);
  if (matrixMatch) {
    const parts = matrixMatch[1].split(',').map(part => Number(part.trim()));
    const ty = parts[5];
    return Number.isFinite(ty) ? Math.max(0, ty) : 0;
  }

  return 0;
};

/**
 * 读取虚拟滚动内层容器当前的垂直偏移量（px）。
 *
 * @param holder - 虚拟滚动容器元素
 * @returns 当前内层容器的 translateY 像素值
 */
const getVirtualInnerOffset = (holder: HTMLElement): number => {
  const inner = findTreeListHolderInner(holder);
  if (!inner) return 0;

  const inlineOffset = parseTranslateY(inner.style.transform);
  if (inlineOffset > 0) return inlineOffset;

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    return parseTranslateY(window.getComputedStyle(inner).transform);
  }
  return 0;
};

/**
 * 同步 YTree 底层虚拟滚动容器与响应式滚动状态，解决 keep-alive 切页、display:none 显隐切换
 * 或列表数据缩减后 DOM scrollTop 被浏览器静默重置/截断导致的顶部空白错位问题。
 *
 * @param options - 树节点容器、实例与响应式依赖配置
 * @returns 手动绑定滚动容器与触发同步的方法
 */
export const useTreeScrollSync = ({ rootElRef, treeRef, renderedTreeData, height }: UseTreeScrollSyncOptions) => {
  let boundHolder: HTMLElement | null = null;
  let holderResizeObserver: ResizeObserver | null = null;
  let restoreRafId: number | null = null;
  let savedScrollTop = 0;
  let isActive = true;
  let wasHidden = false;
  let hasMeasuredVisible = false;

  const cancelRestoreRaf = (): void => {
    if (restoreRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(restoreRafId);
      restoreRafId = null;
    }
  };

  const isHolderHidden = (holder: HTMLElement): boolean => {
    if (!holder.isConnected) return true;
    if (holder.clientHeight > 0) {
      hasMeasuredVisible = true;
      return false;
    }
    return hasMeasuredVisible;
  };

  const handleHolderScroll = (): void => {
    if (!boundHolder) return;
    const currentTop = boundHolder.scrollTop;
    if (currentTop > 0) {
      savedScrollTop = currentTop;
      return;
    }
    if (!isActive || wasHidden || isHolderHidden(boundHolder)) {
      return;
    }
    savedScrollTop = 0;
  };

  const invokeScrollTo = (holder: HTMLElement, top: number): void => {
    const safeTop = Math.max(0, top);
    const scrollTo = treeRef.value?.scrollTo;
    if (typeof scrollTo === 'function') {
      try {
        scrollTo(safeTop);
        return;
      } catch {
        // 底层列表尚未就绪或处于卸载态时回退到直接写 DOM scrollTop
      }
    }
    holder.scrollTop = safeTop;
  };

  const syncWithFallbackCheck = (holder: HTMLElement, targetTop: number): void => {
    invokeScrollTo(holder, targetTop);

    void nextTick().then(() => {
      if (!boundHolder || boundHolder !== holder || !isActive || wasHidden || isHolderHidden(holder)) {
        return;
      }
      // 虚拟滚动健康状态下内层偏移量永远 <= holder.scrollTop；一旦大于说明仍存在顶部空白错位
      const innerOffset = getVirtualInnerOffset(holder);
      if (innerOffset > holder.scrollTop + 1) {
        invokeScrollTo(holder, holder.scrollTop);
        holder.dispatchEvent(new Event('scroll'));
      }
      savedScrollTop = holder.scrollTop;
    });
  };

  const unbindHolder = (): void => {
    if (boundHolder) {
      boundHolder.removeEventListener('scroll', handleHolderScroll);
    }
    holderResizeObserver?.disconnect();
    holderResizeObserver = null;
    boundHolder = null;
  };

  /**
   * 尝试恢复或对齐当前虚拟滚动容器的 scrollTop，消除顶部空白错位。
   *
   * @returns 容器可见并已完成本轮同步时返回 true；若容器尚不可见返回 false
   */
  const restoreScrollPosition = (): boolean => {
    bindHolder();
    const holder = boundHolder;
    if (!holder || !isActive || isHolderHidden(holder)) {
      return false;
    }

    wasHidden = false;
    const innerOffset = getVirtualInnerOffset(holder);
    const targetTop = Math.max(savedScrollTop, innerOffset);

    if (targetTop > 0 && Math.abs(holder.scrollTop - targetTop) >= 1) {
      syncWithFallbackCheck(holder, targetTop);
      return true;
    }

    if (innerOffset > holder.scrollTop + 1) {
      syncWithFallbackCheck(holder, holder.scrollTop);
      return true;
    }

    savedScrollTop = holder.scrollTop;
    return true;
  };

  const scheduleRestore = (): void => {
    cancelRestoreRaf();
    void nextTick().then(() => {
      if (!isActive) return;
      restoreScrollPosition();
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        restoreRafId = window.requestAnimationFrame(() => {
          restoreRafId = null;
          if (!isActive) return;
          restoreScrollPosition();
        });
      }
    });
  };

  /**
   * 重新查找并绑定虚拟滚动容器的滚动监听与尺寸观察器。
   */
  const bindHolder = (): void => {
    const nextHolder = findTreeListHolder(rootElRef.value);
    if (nextHolder === boundHolder) return;

    unbindHolder();
    if (!nextHolder) return;

    boundHolder = nextHolder;
    if (nextHolder.clientHeight > 0) {
      hasMeasuredVisible = true;
    }
    nextHolder.addEventListener('scroll', handleHolderScroll, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      holderResizeObserver = new ResizeObserver(entries => {
        const entry = entries[0];
        if (!entry || !boundHolder) return;
        const observedHeight = entry.contentRect.height;
        if (observedHeight <= 0) {
          wasHidden = true;
          return;
        }
        hasMeasuredVisible = true;
        if (wasHidden) {
          wasHidden = false;
          restoreScrollPosition();
        } else if (getVirtualInnerOffset(boundHolder) > boundHolder.scrollTop + 1) {
          syncAfterLayoutChange();
        }
      });
      holderResizeObserver.observe(nextHolder);
    }
  };

  const syncAfterLayoutChange = (): void => {
    bindHolder();
    const holder = boundHolder;
    if (!holder || !isActive || wasHidden || isHolderHidden(holder)) return;

    const innerOffset = getVirtualInnerOffset(holder);
    if (innerOffset > holder.scrollTop + 1) {
      syncWithFallbackCheck(holder, holder.scrollTop);
      return;
    }
    savedScrollTop = holder.scrollTop;
  };

  watch(
    [renderedTreeData, height],
    () => {
      void nextTick().then(syncAfterLayoutChange);
    },
    { flush: 'post' }
  );

  onMounted(() => {
    bindHolder();
  });

  onUpdated(() => {
    bindHolder();
  });

  onDeactivated(() => {
    if (boundHolder && boundHolder.scrollTop > 0) {
      savedScrollTop = boundHolder.scrollTop;
    }
    isActive = false;
    wasHidden = true;
    cancelRestoreRaf();
  });

  onActivated(() => {
    isActive = true;
    scheduleRestore();
  });

  onBeforeUnmount(() => {
    cancelRestoreRaf();
    unbindHolder();
  });

  return {
    bindHolder,
    restoreScrollPosition,
  };
};
