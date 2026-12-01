<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useMcpApp } from './mcp-bridge';
import { generateFormilyCode, generateTableCode } from './codegen';
import FormilyPreview from './components/FormilyPreview.vue';
import TablePreview from './components/TablePreview.vue';

interface DiagnosticItem {
  level: 'error' | 'warn' | 'info';
  code: string;
  message: string;
  fix?: string;
}

interface PreviewState {
  title: string;
  activeTab: 'formily' | 'table';
  showTabs: boolean;
  formily: {
    mode: 0 | 1 | 2;
    schema: Record<string, unknown>;
    initialValues: Record<string, unknown>;
  };
  table: {
    columns: Array<Record<string, unknown>>;
    actionConfig: Record<string, unknown> | null;
    pagination: Record<string, unknown> | false;
    dataSource: Array<Record<string, unknown>>;
  };
  presets: Array<{ id: string; title: string; type: string }>;
  diagnostics: DiagnosticItem[];
}

declare global {
  interface Window {
    __YSS_PREVIEW_DEFAULT__?: PreviewState;
  }
}

const initialFallback: PreviewState = window.__YSS_PREVIEW_DEFAULT__ || {
  title: 'YSS UI 交互预览',
  activeTab: 'formily',
  showTabs: true,
  formily: { mode: 1, schema: { type: 'object', properties: {} }, initialValues: {} },
  table: { columns: [], actionConfig: null, pagination: false, dataSource: [] },
  presets: [],
  diagnostics: [],
};

const state = ref<PreviewState>(JSON.parse(JSON.stringify(initialFallback)));
const showCodePanel = ref(false);
const activeCodeFile = ref<'constant' | 'vue'>('constant');
const copyFeedback = ref('');
const dirtyCount = ref(0);

function applyPayload(payload: Record<string, unknown> | null) {
  if (!payload) return;
  const next = payload as unknown as Partial<PreviewState>;
  state.value = {
    title: next.title || state.value.title,
    activeTab: next.activeTab === 'table' ? 'table' : 'formily',
    showTabs: next.showTabs ?? true,
    formily: next.formily ? JSON.parse(JSON.stringify(next.formily)) : state.value.formily,
    table: next.table ? JSON.parse(JSON.stringify(next.table)) : state.value.table,
    presets: Array.isArray(next.presets) ? next.presets : state.value.presets,
    diagnostics: Array.isArray(next.diagnostics) ? next.diagnostics : [],
  };
  dirtyCount.value = 0;
}

const bridge = useMcpApp({
  name: 'yss-ui-preview',
  version: '1.0.0',
  onToolResult: structured => {
    applyPayload(structured);
  },
});

onMounted(() => {
  void bridge.connect();
});

const errorCount = computed(() => state.value.diagnostics.filter(d => d.level === 'error').length);
const warnCount = computed(() => state.value.diagnostics.filter(d => d.level === 'warn').length);

const generatedCode = computed(() =>
  state.value.activeTab === 'table' ? generateTableCode(state.value.table) : generateFormilyCode(state.value.formily)
);

const activeCodeText = computed(() =>
  activeCodeFile.value === 'constant' ? generatedCode.value.constantTs : generatedCode.value.indexVue
);

async function switchPreset(presetId: string) {
  if (!presetId) return;
  if (bridge.capabilities.value.canCallTools) {
    const res = (await bridge.callServerTool('yss_preview_get_preset', {
      presetId,
      component: presetId.includes('table') ? 'YTable' : 'YFormily',
    })) as { structuredContent?: Record<string, unknown> } | null;
    if (res?.structuredContent) {
      applyPayload(res.structuredContent);
      return;
    }
  }
  state.value.activeTab = presetId.includes('table') ? 'table' : 'formily';
}

function markDirty() {
  dirtyCount.value += 1;
}

async function handleSyncToChat() {
  const snippet =
    state.value.activeTab === 'table'
      ? JSON.stringify(
          {
            type: 'table',
            columns: state.value.table.columns,
            actionConfig: state.value.table.actionConfig,
            pagination: state.value.table.pagination,
          },
          null,
          2
        )
      : JSON.stringify(
          {
            type: 'formily',
            mode: state.value.formily.mode,
            schema: state.value.formily.schema,
            initialValues: state.value.formily.initialValues,
          },
          null,
          2
        );

  const summary = `用户在 YSS Preview 画布中更新了 ${state.value.activeTab} 配置（共 ${dirtyCount.value} 次编辑），最新配置如下：\n\`\`\`json\n${snippet}\n\`\`\``;
  const ok = await bridge.syncContextToModel(summary);
  if (!ok) {
    await copyText(snippet, '宿主未启用上下文回传，已复制最新 JSON 配置');
  } else {
    dirtyCount.value = 0;
  }
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    copyFeedback.value = label;
  } catch {
    copyFeedback.value = '剪贴板不可用，请手动选中代码复制';
  }
  setTimeout(() => {
    copyFeedback.value = '';
  }, 2400);
}
</script>

<template>
  <div class="yss-app-shell">
    <header class="app-header">
      <div class="header-left">
        <span class="brand-badge">YSS</span>
        <div class="title-group">
          <h1 class="app-title">{{ state.title }}</h1>
          <span class="status-sub">{{ bridge.statusMessage }}</span>
        </div>
      </div>

      <div class="header-right">
        <div v-if="state.showTabs" class="tab-switcher">
          <button
            type="button"
            class="tab-btn"
            :class="{ active: state.activeTab === 'formily' }"
            @click="state.activeTab = 'formily'"
          >
            YFormily
          </button>
          <button
            type="button"
            class="tab-btn"
            :class="{ active: state.activeTab === 'table' }"
            @click="state.activeTab = 'table'"
          >
            YTable
          </button>
        </div>

        <select
          v-if="state.presets.length > 0"
          class="preset-select"
          aria-label="切换官方预设"
          @change="switchPreset(($event.target as HTMLSelectElement).value)"
        >
          <option value="">切换官方预设...</option>
          <option v-for="p in state.presets" :key="p.id" :value="p.id">{{ p.title }}</option>
        </select>

        <button type="button" class="btn-secondary" @click="showCodePanel = !showCodePanel">
          {{ showCodePanel ? '隐藏代码' : '导出规范代码' }}
        </button>
      </div>
    </header>

    <!-- 反模式静态体检条 -->
    <section v-if="state.diagnostics.length > 0" class="diagnostics-box">
      <div class="diag-header">
        <strong>YSS 规范体检发现</strong>
        <span v-if="errorCount > 0" class="diag-pill error">{{ errorCount }} 错误</span>
        <span v-if="warnCount > 0" class="diag-pill warn">{{ warnCount }} 警告</span>
      </div>
      <ul class="diag-list">
        <li v-for="(item, idx) in state.diagnostics" :key="idx" :class="`diag-${item.level}`">
          <code>[{{ item.code }}]</code> {{ item.message }}
          <span v-if="item.fix" class="diag-fix">→ {{ item.fix }}</span>
        </li>
      </ul>
    </section>

    <main class="app-body">
      <FormilyPreview
        v-if="state.activeTab === 'formily'"
        :mode="state.formily.mode"
        :schema="state.formily.schema"
        :initial-values="state.formily.initialValues"
        @update:mode="
          m => {
            state.formily.mode = m;
            markDirty();
          }
        "
        @update:schema="
          s => {
            state.formily.schema = s;
            markDirty();
          }
        "
        @update:values="
          v => {
            state.formily.initialValues = v;
            markDirty();
          }
        "
      />

      <TablePreview
        v-else
        :columns="state.table.columns"
        :action-config="state.table.actionConfig as any"
        :pagination="state.table.pagination as any"
        :data-source="state.table.dataSource"
        @update:data-source="
          rows => {
            state.table.dataSource = rows;
            markDirty();
          }
        "
      />

      <!-- 符合 YSS 规范的导出代码面板 -->
      <section v-if="showCodePanel" class="code-panel">
        <div class="code-panel-bar">
          <div class="tab-switcher">
            <button
              type="button"
              class="tab-btn"
              :class="{ active: activeCodeFile === 'constant' }"
              @click="activeCodeFile = 'constant'"
            >
              constant.ts
            </button>
            <button
              type="button"
              class="tab-btn"
              :class="{ active: activeCodeFile === 'vue' }"
              @click="activeCodeFile = 'vue'"
            >
              index.vue
            </button>
          </div>
          <button
            type="button"
            class="btn-secondary xs"
            @click="copyText(activeCodeText, `已复制 ${activeCodeFile === 'constant' ? 'constant.ts' : 'index.vue'}`)"
          >
            复制代码
          </button>
        </div>
        <pre class="code-block"><code>{{ activeCodeText }}</code></pre>
      </section>
    </main>

    <footer class="app-footer">
      <span class="footer-hint">
        <template v-if="copyFeedback">{{ copyFeedback }}</template>
        <template v-else-if="dirtyCount > 0">画布已有 {{ dirtyCount }} 处未同步修改</template>
        <template v-else>遵守 YSS UI 具名导入、主题 Token 与大数字符串规范</template>
      </span>
      <div class="footer-actions">
        <button
          v-if="bridge.capabilities.value.canUpdateContext || bridge.isStandalone"
          type="button"
          class="btn-primary"
          @click="handleSyncToChat"
        >
          {{ bridge.capabilities.value.canUpdateContext ? '同步修改到对话上下文' : '复制当前配置 JSON' }}
        </button>
      </div>
    </footer>
  </div>
</template>
