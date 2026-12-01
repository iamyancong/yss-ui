<script setup lang="ts">
import { computed, ref } from 'vue';

interface TableColumnMeta {
  field?: string;
  dataIndex?: string;
  key?: string;
  title?: string;
  width?: number;
  align?: string;
  dict?: Array<{ label: string; value: string | number; color?: string }>;
}

interface ActionButtonMeta {
  key?: string;
  label?: string;
  text?: string;
  danger?: boolean;
  isConfirm?: boolean;
  confirmTitle?: string;
}

const props = defineProps<{
  columns: TableColumnMeta[];
  actionConfig: { buttons?: ActionButtonMeta[]; width?: number } | null;
  pagination: { current?: number; pageSize?: number; total?: number } | false;
  dataSource: Array<Record<string, unknown>>;
}>();

const emit = defineEmits<{
  (e: 'update:dataSource', rows: Array<Record<string, unknown>>): void;
  (e: 'action-event', info: { action: string; rowIndex: number }): void;
}>();

const confirmState = ref<{ rowIndex: number; btnKey: string; title: string } | null>(null);
const lastActionLog = ref('');

const actionButtons = computed<ActionButtonMeta[]>(() => {
  if (!props.actionConfig || !Array.isArray(props.actionConfig.buttons)) return [];
  return props.actionConfig.buttons;
});

function getColKey(col: TableColumnMeta, index: number): string {
  return String(col.field || col.dataIndex || col.key || `col_${index}`);
}

function getDictTag(col: TableColumnMeta, val: unknown): { label: string; color: string } | null {
  if (!Array.isArray(col.dict)) return null;
  const hit = col.dict.find(item => String(item.value) === String(val));
  if (!hit) return null;
  return { label: hit.label, color: hit.color || 'default' };
}

function handleActionClick(btn: ActionButtonMeta, rowIndex: number) {
  const key = btn.key || btn.label || 'action';
  if (btn.isConfirm) {
    confirmState.value = {
      rowIndex,
      btnKey: key,
      title: btn.confirmTitle || `确认执行「${btn.label || btn.text || key}」？`,
    };
    return;
  }
  lastActionLog.value = `触发行 #${rowIndex + 1} 操作：${btn.label || btn.text || key}`;
  emit('action-event', { action: key, rowIndex });
}

function confirmAction() {
  if (!confirmState.value) return;
  const { rowIndex, btnKey } = confirmState.value;
  if (btnKey === 'delete') {
    const next = props.dataSource.filter((_, idx) => idx !== rowIndex);
    emit('update:dataSource', next);
    lastActionLog.value = `已确认并删除第 ${rowIndex + 1} 行模拟数据`;
  } else {
    lastActionLog.value = `已确认执行行 #${rowIndex + 1}：${btnKey}`;
  }
  confirmState.value = null;
}

function appendMockRow() {
  const nextRow: Record<string, unknown> = {};
  const seq = props.dataSource.length + 1;
  for (const [idx, col] of props.columns.entries()) {
    const key = getColKey(col, idx);
    if (Array.isArray(col.dict) && col.dict.length > 0) {
      nextRow[key] = col.dict[seq % col.dict.length].value;
    } else if (/id$|Id$|No$/i.test(key)) {
      nextRow[key] = `1849203847192837${String(500 + seq)}`;
    } else if (/amount|price|money/i.test(key)) {
      nextRow[key] = `${(seq * 125000).toLocaleString('en-US')}.00`;
    } else {
      nextRow[key] = `${col.title || key} 示例 ${seq}`;
    }
  }
  emit('update:dataSource', [...props.dataSource, nextRow]);
}
</script>

<template>
  <div class="yss-preview-section">
    <div class="section-toolbar">
      <span class="muted-meta">
        共 {{ columns.length }} 列 · {{ dataSource.length }} 条示例数据
        <template v-if="actionButtons.length"> · createActionConfig ({{ actionButtons.length }} 操作)</template>
      </span>
      <div class="toolbar-actions">
        <span v-if="lastActionLog" class="validate-toast">{{ lastActionLog }}</span>
        <button type="button" class="btn-secondary" @click="appendMockRow">+ 新增示例行</button>
      </div>
    </div>

    <div class="table-scroll">
      <table class="yss-table">
        <thead>
          <tr>
            <th
              v-for="(col, idx) in columns"
              :key="getColKey(col, idx)"
              :style="{ textAlign: (col.align as any) || 'left', width: col.width ? `${col.width}px` : undefined }"
            >
              {{ col.title || getColKey(col, idx) }}
            </th>
            <th v-if="actionButtons.length > 0" class="action-col">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="dataSource.length === 0">
            <td :colspan="columns.length + (actionButtons.length > 0 ? 1 : 0)" class="empty-cell">
              暂无示例数据，点击右上角「+ 新增示例行」快速预览
            </td>
          </tr>
          <tr v-for="(row, rowIndex) in dataSource" :key="rowIndex">
            <td
              v-for="(col, idx) in columns"
              :key="getColKey(col, idx)"
              :style="{ textAlign: (col.align as any) || 'left' }"
            >
              <template v-if="getDictTag(col, row[getColKey(col, idx)])">
                <span class="status-tag" :class="`tag-${getDictTag(col, row[getColKey(col, idx)])?.color}`">
                  {{ getDictTag(col, row[getColKey(col, idx)])?.label }}
                </span>
              </template>
              <template v-else>
                {{ row[getColKey(col, idx)] ?? '-' }}
              </template>
            </td>
            <td v-if="actionButtons.length > 0" class="action-col">
              <div class="action-btn-group">
                <button
                  v-for="btn in actionButtons"
                  :key="btn.key || btn.label"
                  type="button"
                  class="link-btn"
                  :class="{ danger: btn.danger }"
                  @click="handleActionClick(btn, rowIndex)"
                >
                  {{ btn.label || btn.text || btn.key }}
                </button>
              </div>
              <div v-if="confirmState && confirmState.rowIndex === rowIndex" class="popconfirm-box">
                <span>{{ confirmState.title }}</span>
                <div class="popconfirm-actions">
                  <button type="button" class="btn-secondary xs" @click="confirmState = null">取消</button>
                  <button type="button" class="btn-danger xs" @click="confirmAction">确认</button>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="pagination !== false" class="pagination-bar">
      <span>共 {{ pagination.total ?? dataSource.length }} 条</span>
      <span class="page-badge">第 {{ pagination.current ?? 1 }} 页 · {{ pagination.pageSize ?? 10 }} 条/页</span>
    </div>
  </div>
</template>
