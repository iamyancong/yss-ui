import { KeepAlive, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { ConfigProvider } from 'ant-design-vue';
import YTree from '../index.vue';
import { parseTranslateY } from '../hooks/useTreeScrollSync';

const wrappers: VueWrapper[] = [];
const originalResizeObserver = globalThis.ResizeObserver;

const createFlatTreeData = (count: number) =>
  Array.from({ length: count }, (_, idx) => ({
    key: `node-${idx + 1}`,
    title: `标准指标-${idx + 1}`,
  }));

const flushUpdates = async (turns = 4): Promise<void> => {
  for (let i = 0; i < turns; i += 1) {
    await nextTick();
  }
};

const findHolder = (root: Element, prefix = 'ant'): HTMLElement => {
  const holder = root.querySelector<HTMLElement>(`.${prefix}-tree-list-holder`);
  if (!holder) {
    throw new Error(`未找到虚拟滚动容器 .${prefix}-tree-list-holder`);
  }
  return holder;
};

const findHolderInner = (holder: HTMLElement, prefix = 'ant'): HTMLElement => {
  const inner = holder.querySelector<HTMLElement>(`.${prefix}-tree-list-holder-inner`);
  if (!inner) {
    throw new Error(`未找到虚拟滚动内层容器 .${prefix}-tree-list-holder-inner`);
  }
  return inner;
};

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount());
  globalThis.ResizeObserver = originalResizeObserver;
  vi.restoreAllMocks();
});

describe('YTree 虚拟滚动保活与显隐同步', () => {
  it('parseTranslateY 正确解析常见 transform 格式并忽略负值', () => {
    expect(parseTranslateY('')).toBe(0);
    expect(parseTranslateY('none')).toBe(0);
    expect(parseTranslateY('translateY(280px)')).toBe(280);
    expect(parseTranslateY('translateY(120.5px)')).toBe(120.5);
    expect(parseTranslateY('translateY(-40px)')).toBe(0);
    expect(parseTranslateY('matrix(1, 0, 0, 1, 0, 224)')).toBe(224);
    expect(parseTranslateY('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 312, 0, 1)')).toBe(312);
  });

  it('KeepAlive 切页导致 DOM scrollTop 静默归零后，切回时自动恢复滚动位置且消除顶部空白错位', async () => {
    const activeTab = ref<'tree' | 'other'>('tree');
    const treeData = ref(createFlatTreeData(60));

    const TreePage = defineComponent({
      name: 'TreeKeepAlivePage',
      setup() {
        return () =>
          h(YTree, {
            treeData: treeData.value,
            height: 200,
            itemHeight: 28,
            filterable: false,
          });
      },
    });

    const OtherPage = defineComponent({
      name: 'OtherKeepAlivePage',
      setup() {
        return () => h('div', { class: 'other-page' }, '其他页面');
      },
    });

    const Host = defineComponent({
      setup() {
        return () =>
          h(KeepAlive, null, {
            default: () => (activeTab.value === 'tree' ? h(TreePage) : h(OtherPage)),
          });
      },
    });

    const wrapper = mount(Host, { attachTo: document.body });
    wrappers.push(wrapper);
    await flushUpdates();

    const holder = findHolder(wrapper.element);
    const inner = findHolderInner(holder);

    // 模拟用户在虚拟滚动树中向下滚动到 300px
    holder.scrollTop = 300;
    holder.dispatchEvent(new Event('scroll'));
    await flushUpdates();

    const offsetBeforeLeave = parseTranslateY(inner.style.transform);
    expect(offsetBeforeLeave).toBeGreaterThan(0);
    expect(offsetBeforeLeave).toBeLessThanOrEqual(300);

    // 切走页面（KeepAlive 失活）并模拟浏览器 DOM detach 后静默将 scrollTop 归零（不派发 scroll 事件）
    activeTab.value = 'other';
    await flushUpdates();
    expect(wrapper.find('.other-page').exists()).toBe(true);
    holder.scrollTop = 0;

    // 切回页面（KeepAlive 激活）
    activeTab.value = 'tree';
    await flushUpdates();

    expect(holder.scrollTop).toBe(300);
    const offsetAfterReturn = parseTranslateY(inner.style.transform);
    expect(offsetAfterReturn).toBeLessThanOrEqual(holder.scrollTop);
  });

  it('用户主动滚回顶部后切页再切回，保持顶部位置不回跳旧偏移', async () => {
    const activeTab = ref<'tree' | 'other'>('tree');
    const treeData = ref(createFlatTreeData(60));

    const TreePage = defineComponent({
      name: 'TreeReturnTopPage',
      setup() {
        return () =>
          h(YTree, {
            treeData: treeData.value,
            height: 200,
            itemHeight: 28,
            filterable: false,
          });
      },
    });

    const OtherPage = defineComponent({
      name: 'OtherReturnTopPage',
      setup() {
        return () => h('div', '其他页面');
      },
    });

    const Host = defineComponent({
      setup() {
        return () =>
          h(KeepAlive, null, {
            default: () => (activeTab.value === 'tree' ? h(TreePage) : h(OtherPage)),
          });
      },
    });

    const wrapper = mount(Host, { attachTo: document.body });
    wrappers.push(wrapper);
    await flushUpdates();

    const holder = findHolder(wrapper.element);
    const inner = findHolderInner(holder);

    // 先滚到底部，再主动滚回顶部
    holder.scrollTop = 300;
    holder.dispatchEvent(new Event('scroll'));
    await flushUpdates();
    expect(parseTranslateY(inner.style.transform)).toBeGreaterThan(0);

    holder.scrollTop = 0;
    holder.dispatchEvent(new Event('scroll'));
    await flushUpdates();
    expect(parseTranslateY(inner.style.transform)).toBe(0);

    // 切页再切回后应仍停在顶部
    activeTab.value = 'other';
    await flushUpdates();
    activeTab.value = 'tree';
    await flushUpdates();

    expect(holder.scrollTop).toBe(0);
    expect(parseTranslateY(inner.style.transform)).toBe(0);
  });

  it('非 KeepAlive 场景下容器由 display:none 隐藏再恢复可见时，通过 ResizeObserver 恢复滚动同步', async () => {
    const callbacks = new Map<Element, ResizeObserverCallback>();

    class MockResizeObserver {
      private callback: ResizeObserverCallback;
      private targets = new Set<Element>();

      constructor(cb: ResizeObserverCallback) {
        this.callback = cb;
      }

      observe(target: Element) {
        this.targets.add(target);
        callbacks.set(target, this.callback);
      }

      unobserve(target: Element) {
        this.targets.delete(target);
        callbacks.delete(target);
      }

      disconnect() {
        this.targets.forEach(target => callbacks.delete(target));
        this.targets.clear();
      }
    }

    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

    const wrapper = mount(YTree, {
      attachTo: document.body,
      props: {
        treeData: createFlatTreeData(60),
        height: 200,
        itemHeight: 28,
        filterable: false,
      },
    });
    wrappers.push(wrapper);
    await flushUpdates();

    const holder = findHolder(wrapper.element);
    const inner = findHolderInner(holder);
    let mockClientHeight = 200;
    Object.defineProperty(holder, 'clientHeight', {
      configurable: true,
      get: () => mockClientHeight,
    });

    const triggerResize = (nextHeight: number) => {
      mockClientHeight = nextHeight;
      const cb = callbacks.get(holder);
      cb?.(
        [
          {
            target: holder,
            contentRect: { height: nextHeight } as DOMRectReadOnly,
          } as unknown as ResizeObserverEntry,
        ],
        {} as ResizeObserver
      );
    };

    // 初始可见并向下滚动
    triggerResize(200);
    holder.scrollTop = 280;
    holder.dispatchEvent(new Event('scroll'));
    await flushUpdates();
    expect(parseTranslateY(inner.style.transform)).toBeGreaterThan(0);

    // 模拟祖先切换为 display: none（高度归 0，且浏览器静默重置 scrollTop = 0）
    triggerResize(0);
    holder.scrollTop = 0;
    await flushUpdates();

    // 模拟祖先恢复为 display: block
    triggerResize(200);
    await flushUpdates();

    expect(holder.scrollTop).toBe(280);
    expect(parseTranslateY(inner.style.transform)).toBeLessThanOrEqual(holder.scrollTop);
  });

  it('在自定义 ConfigProvider prefixCls="custom" 下同样支持 KeepAlive 虚拟滚动恢复', async () => {
    const activeTab = ref<'tree' | 'other'>('tree');
    const treeData = ref(createFlatTreeData(60));

    const TreePage = defineComponent({
      name: 'CustomPrefixTreePage',
      setup() {
        return () =>
          h(YTree, {
            treeData: treeData.value,
            height: 200,
            itemHeight: 28,
            filterable: false,
          });
      },
    });

    const OtherPage = defineComponent({
      name: 'CustomPrefixOtherPage',
      setup() {
        return () => h('div', '其他页面');
      },
    });

    const Host = defineComponent({
      setup() {
        return () =>
          h(ConfigProvider, { prefixCls: 'custom' }, () =>
            h(KeepAlive, null, {
              default: () => (activeTab.value === 'tree' ? h(TreePage) : h(OtherPage)),
            })
          );
      },
    });

    const wrapper = mount(Host, { attachTo: document.body });
    wrappers.push(wrapper);
    await flushUpdates();

    const holder = findHolder(wrapper.element, 'custom');
    const inner = findHolderInner(holder, 'custom');

    holder.scrollTop = 260;
    holder.dispatchEvent(new Event('scroll'));
    await flushUpdates();
    expect(parseTranslateY(inner.style.transform)).toBeGreaterThan(0);

    activeTab.value = 'other';
    await flushUpdates();
    holder.scrollTop = 0;

    activeTab.value = 'tree';
    await flushUpdates();

    expect(holder.scrollTop).toBe(260);
    expect(parseTranslateY(inner.style.transform)).toBeLessThanOrEqual(holder.scrollTop);
  });

  it('列表数据缩减导致 DOM scrollTop 在更新后被浏览器截断但未派发 scroll 时，自动重新对齐内层偏移', async () => {
    const wrapper = mount(YTree, {
      attachTo: document.body,
      props: {
        treeData: createFlatTreeData(60),
        height: 200,
        itemHeight: 28,
        filterable: false,
      },
    });
    wrappers.push(wrapper);
    await flushUpdates();

    const holder = findHolder(wrapper.element);
    const inner = findHolderInner(holder);

    // 滚动到较深位置（60 条 * 28 = 1680，滚到 500，内层偏移约 476）
    holder.scrollTop = 500;
    holder.dispatchEvent(new Event('scroll'));
    await flushUpdates();
    expect(parseTranslateY(inner.style.transform)).toBeGreaterThan(400);

    // 缩减到 20 条（20 * 28 = 560 > 200 仍处于虚拟滚动，最大可滚距离 360，但 500 < 560 会使 List 计算出约 476 的偏移）
    const updatePromise = wrapper.setProps({
      treeData: createFlatTreeData(20),
    });
    await nextTick();
    // 模拟 DOM 高度缩小后浏览器静默截断 scrollTop 为 360（不派发 scroll）
    holder.scrollTop = 360;
    await updatePromise;
    await flushUpdates();

    expect(holder.scrollTop).toBe(360);
    expect(parseTranslateY(inner.style.transform)).toBeLessThanOrEqual(holder.scrollTop);
  });

  it('切页前尚未触发原生 scroll 事件但存在虚拟偏移时，激活后仍可兜底对齐不留顶部空白', async () => {
    const activeTab = ref<'tree' | 'other'>('tree');
    const treeData = ref(createFlatTreeData(60));

    const TreePage = defineComponent({
      name: 'TreeFallbackOffsetPage',
      setup() {
        return () =>
          h(YTree, {
            treeData: treeData.value,
            height: 200,
            itemHeight: 28,
            filterable: false,
          });
      },
    });

    const OtherPage = defineComponent({
      name: 'OtherFallbackOffsetPage',
      setup() {
        return () => h('div', '其他页面');
      },
    });

    const Host = defineComponent({
      setup() {
        return () =>
          h(KeepAlive, null, {
            default: () => (activeTab.value === 'tree' ? h(TreePage) : h(OtherPage)),
          });
      },
    });

    const wrapper = mount(Host, { attachTo: document.body });
    wrappers.push(wrapper);
    await flushUpdates();

    const holder = findHolder(wrapper.element);
    const inner = findHolderInner(holder);
    const atree = wrapper.findComponent({ name: 'ATree' });

    // 通过底层 scrollTo 直接滚到 280（happy-dom 下不派发原生 scroll，savedScrollTop 尚未收到 scroll 事件）
    (atree.vm as unknown as { scrollTo?: (top: number) => void }).scrollTo?.(280);
    await flushUpdates();
    expect(parseTranslateY(inner.style.transform)).toBeGreaterThan(0);

    // 先模拟浏览器在 DOM detach（早于 onDeactivated）时将 scrollTop 静默归零，确保 savedScrollTop 保持为 0
    holder.scrollTop = 0;
    activeTab.value = 'other';
    await flushUpdates();

    // 切回后应通过内层 translateY 兜底恢复并保持偏移一致性
    activeTab.value = 'tree';
    await flushUpdates();

    expect(holder.scrollTop).toBeGreaterThan(0);
    expect(parseTranslateY(inner.style.transform)).toBeLessThanOrEqual(holder.scrollTop);
  });

  it('组件卸载时释放 ResizeObserver 并移除滚动监听', async () => {
    const disconnectSpy = vi.fn();

    class SpyResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {
        disconnectSpy();
      }
    }

    globalThis.ResizeObserver = SpyResizeObserver as unknown as typeof ResizeObserver;

    const wrapper = mount(YTree, {
      attachTo: document.body,
      props: {
        treeData: createFlatTreeData(40),
        height: 200,
        itemHeight: 28,
        filterable: false,
      },
    });
    await flushUpdates();

    const holder = findHolder(wrapper.element);
    const removeListenerSpy = vi.spyOn(holder, 'removeEventListener');

    wrapper.unmount();

    expect(disconnectSpy).toHaveBeenCalled();
    expect(removeListenerSpy).toHaveBeenCalledWith('scroll', expect.any(Function));
  });
});
