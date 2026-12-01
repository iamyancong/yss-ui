/**
 * 可复用的 Vue 3 MCP App 桥接 Composable（未来 `@yss-ui/mcp-app-sdk` 最小内核）。
 *
 * 严格遵循 SEP-1865 与 Antigravity MCP Apps 生命周期约定：
 * 1. 先注册 ontoolinput / ontoolresult / onhostcontextchanged，再调用 app.connect()；
 * 2. 自动同步宿主明暗主题与 CSS Variables；
 * 3. 在独立浏览器打开（window.parent === window）时自动降级为 Standalone 模式。
 */

import { ref, readonly } from 'vue';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  applyHostFonts,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';

export interface McpAppOptions {
  name: string;
  version: string;
  onToolInput?: (args: Record<string, unknown>) => void;
  onToolResult?: (structuredContent: Record<string, unknown> | null, rawResult: unknown) => void;
}

export interface HostCapabilitiesSummary {
  canCallTools: boolean;
  canUpdateContext: boolean;
  canSendMessage: boolean;
}

/**
 * 接入 MCP Apps 宿主通信协议的 Vue 3 Composable。
 */
export function useMcpApp(options: McpAppOptions) {
  const isStandalone = typeof window === 'undefined' || window.parent === window;
  const connected = ref(false);
  const hostTheme = ref<'light' | 'dark'>('light');
  const statusMessage = ref(isStandalone ? '独立浏览器预览模式' : '正在连接 MCP 宿主...');
  const capabilities = ref<HostCapabilitiesSummary>({
    canCallTools: false,
    canUpdateContext: false,
    canSendMessage: false,
  });

  let appInstance: App | null = null;

  function syncThemeAndStyles(ctx: McpUiHostContext | null | undefined) {
    if (!ctx) return;
    if (ctx.theme === 'dark' || ctx.theme === 'light') {
      hostTheme.value = ctx.theme;
      applyDocumentTheme(ctx.theme);
      document.documentElement.dataset.theme = ctx.theme;
    }
    if (ctx.styles?.variables) {
      applyHostStyleVariables(ctx.styles.variables);
    }
    if (ctx.styles?.css?.fonts) {
      applyHostFonts(ctx.styles.css.fonts);
    }
  }

  async function connect(): Promise<void> {
    if (isStandalone) {
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      hostTheme.value = prefersDark ? 'dark' : 'light';
      document.documentElement.dataset.theme = hostTheme.value;
      return;
    }

    const app = new App({ name: options.name, version: options.version }, {});
    appInstance = app;

    // 规范要求：必须在 connect() 之前注册所有事件回调，避免遗漏首批推送
    app.ontoolinput = (params: { arguments?: Record<string, unknown> }) => {
      statusMessage.value = '正在加载预览配置...';
      options.onToolInput?.(params?.arguments || {});
    };

    app.ontoolresult = result => {
      statusMessage.value = '已同步最新预览配置';
      const structured =
        result?.structuredContent && typeof result.structuredContent === 'object'
          ? (result.structuredContent as Record<string, unknown>)
          : null;
      options.onToolResult?.(structured, result);
    };

    app.ontoolcancelled = () => {
      statusMessage.value = '预览加载已取消';
    };

    app.onhostcontextchanged = ctx => {
      syncThemeAndStyles(ctx);
    };

    try {
      await app.connect();
      connected.value = true;
      statusMessage.value = '已连接宿主';
      syncThemeAndStyles(app.getHostContext());

      const caps = (app.getHostCapabilities() || {}) as Record<string, unknown>;
      capabilities.value = {
        canCallTools: Boolean(caps.serverTools),
        canUpdateContext: Boolean(caps.updateModelContext),
        canSendMessage: Boolean(caps.message),
      };
    } catch (err) {
      statusMessage.value = `宿主连接失败：${err instanceof Error ? err.message : String(err)}`;
    }
  }

  /** 调用同源 MCP Server 上的 app-only 或可见工具。 */
  async function callServerTool(name: string, args: Record<string, unknown> = {}) {
    if (!appInstance || !connected.value) return null;
    return appInstance.callServerTool({ name, arguments: args });
  }

  /** 将用户在画布中的最新编辑结果同步附着到下一次对话上下文。 */
  async function syncContextToModel(summaryText: string): Promise<boolean> {
    if (!appInstance || !connected.value || !capabilities.value.canUpdateContext) {
      return false;
    }
    await appInstance.updateModelContext({
      content: [{ type: 'text', text: summaryText }],
    });
    statusMessage.value = '已同步当前配置到对话上下文';
    return true;
  }

  return {
    isStandalone,
    connected: readonly(connected),
    hostTheme: readonly(hostTheme),
    statusMessage,
    capabilities: readonly(capabilities),
    connect,
    callServerTool,
    syncContextToModel,
  };
}
