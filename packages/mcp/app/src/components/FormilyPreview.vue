<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';

interface FormFieldMeta {
  key: string;
  title: string;
  component: string;
  required: boolean;
  disabled: boolean;
  placeholder: string;
  gridSpan: number;
  rows: number;
  enumOptions: Array<{ label: string; value: string | number | boolean }>;
  reactions?: {
    dependencies?: string[];
    fulfill?: { state?: { visible?: string } };
  };
  bigIntRisk: boolean;
}

const props = defineProps<{
  mode: 0 | 1 | 2;
  schema: Record<string, unknown>;
  initialValues: Record<string, unknown>;
}>();

const emit = defineEmits<{
  (e: 'update:mode', mode: 0 | 1 | 2): void;
  (e: 'update:schema', schema: Record<string, unknown>): void;
  (e: 'update:values', values: Record<string, unknown>): void;
}>();

const formValues = reactive<Record<string, unknown>>({});
const validationErrors = reactive<Record<string, string>>({});
const validateToast = ref('');
const newFieldTitle = ref('');
const newFieldKey = ref('');
const newFieldComponent = ref('Input');

watch(
  () => props.initialValues,
  val => {
    for (const k of Object.keys(formValues)) delete formValues[k];
    Object.assign(formValues, val || {});
  },
  { immediate: true, deep: true }
);

function flattenSchema(node: Record<string, unknown> | undefined, out: FormFieldMeta[] = []): FormFieldMeta[] {
  if (!node || typeof node !== 'object') return out;
  const properties = node.properties as Record<string, Record<string, unknown>> | undefined;
  if (!properties) return out;

  for (const [key, field] of Object.entries(properties)) {
    if (!field || typeof field !== 'object') continue;
    if (field.type === 'void' || (field.properties && !field['x-decorator'])) {
      flattenSchema(field, out);
      continue;
    }
    const compProps = (field['x-component-props'] as Record<string, unknown>) || {};
    const decProps = (field['x-decorator-props'] as Record<string, unknown>) || {};
    const rawEnum = Array.isArray(field.enum) ? field.enum : [];
    const enumOptions = rawEnum.map(item =>
      typeof item === 'object' && item !== null
        ? {
            label: String((item as Record<string, unknown>).label ?? ''),
            value: (item as Record<string, unknown>).value as string,
          }
        : { label: String(item), value: String(item) }
    );
    const comp = String(field['x-component'] || 'Input');
    out.push({
      key,
      title: String(field.title || key),
      component: comp,
      required: Boolean(field.required),
      disabled: Boolean(compProps.disabled),
      placeholder: String(compProps.placeholder || `请输入${String(field.title || key)}`),
      gridSpan: Number(decProps.gridSpan) === 2 ? 2 : 1,
      rows: Number(compProps.rows) || 3,
      enumOptions,
      reactions: field['x-reactions'] as FormFieldMeta['reactions'],
      bigIntRisk: /(?:^id$|Id$|_id$|No$|Code$)/.test(key) && (comp === 'InputNumber' || field.type === 'number'),
    });
  }
  return out;
}

const fields = computed(() => flattenSchema(props.schema));

/** 安全求值常见 x-reactions 显隐联动表达式（不使用 eval / Function，100% 遵守 CSP）。 */
function isFieldVisible(field: FormFieldMeta): boolean {
  const expr = field.reactions?.fulfill?.state?.visible;
  const deps = field.reactions?.dependencies;
  if (!expr || !Array.isArray(deps) || deps.length === 0) return true;
  const depVal = formValues[deps[0]];
  const eqTrue = /^\{\{\s*\$deps\[0\]\s*===\s*true\s*\}\}$/.test(expr);
  if (eqTrue) return depVal === true;
  const eqFalse = /^\{\{\s*\$deps\[0\]\s*===\s*false\s*\}\}$/.test(expr);
  if (eqFalse) return depVal === false;
  const eqStr = expr.match(/^\{\{\s*\$deps\[0\]\s*(===|!==)\s*['"]([^'"]+)['"]\s*\}\}$/);
  if (eqStr) {
    return eqStr[1] === '===' ? String(depVal ?? '') === eqStr[2] : String(depVal ?? '') !== eqStr[2];
  }
  return true;
}

const visibleFields = computed(() => fields.value.filter(isFieldVisible));

function updateFieldValue(key: string, val: unknown) {
  formValues[key] = val;
  delete validationErrors[key];
  emit('update:values', { ...formValues });
}

function formatDetailValue(field: FormFieldMeta): string {
  const val = formValues[field.key];
  if (val === undefined || val === null || val === '') return '-';
  if (field.component === 'Switch') return val ? '已启用' : '未启用';
  if (field.enumOptions.length > 0) {
    const found = field.enumOptions.find(opt => String(opt.value) === String(val));
    return found ? found.label : String(val);
  }
  return String(val);
}

function runValidate() {
  for (const k of Object.keys(validationErrors)) delete validationErrors[k];
  let errCount = 0;
  for (const f of visibleFields.value) {
    if (f.required) {
      const val = formValues[f.key];
      if (val === undefined || val === null || String(val).trim() === '') {
        validationErrors[f.key] = `请填写${f.title}`;
        errCount += 1;
      }
    }
  }
  validateToast.value = errCount === 0 ? '✅ 校验通过，可提交表单数据' : `⚠️ 有 ${errCount} 个必填项待补全`;
}

function cloneSchemaWithNewField() {
  const key = newFieldKey.value.trim();
  const title = newFieldTitle.value.trim() || key;
  if (!key) return;
  const cloned = JSON.parse(JSON.stringify(props.schema || { type: 'object', properties: {} }));
  const rootProps = (cloned.properties = cloned.properties || {});
  const targetProps = rootProps.grid && rootProps.grid.properties ? rootProps.grid.properties : rootProps;
  targetProps[key] = {
    type: newFieldComponent.value === 'Switch' ? 'boolean' : 'string',
    title,
    'x-decorator': 'FormItem',
    'x-component': newFieldComponent.value,
    'x-component-props': { placeholder: `请输入${title}` },
  };
  newFieldKey.value = '';
  newFieldTitle.value = '';
  emit('update:schema', cloned);
}
</script>

<template>
  <div class="yss-preview-section">
    <div class="section-toolbar">
      <div class="mode-pills" role="tablist" aria-label="YFormily 三态切换">
        <button
          v-for="item in [
            { value: 0 as const, label: '0 新增' },
            { value: 1 as const, label: '1 编辑' },
            { value: 2 as const, label: '2 查看态' },
          ]"
          :key="item.value"
          type="button"
          class="pill-btn"
          :class="{ active: mode === item.value }"
          @click="emit('update:mode', item.value)"
        >
          {{ item.label }}
        </button>
      </div>
      <div class="toolbar-actions">
        <span v-if="validateToast" class="validate-toast">{{ validateToast }}</span>
        <button v-if="mode !== 2" type="button" class="btn-primary" @click="runValidate">触发校验</button>
      </div>
    </div>

    <!-- 查看态：Descriptions 描述网格 -->
    <div v-if="mode === 2" class="descriptions-grid">
      <div v-for="field in visibleFields" :key="field.key" class="desc-cell" :class="{ span2: field.gridSpan === 2 }">
        <div class="desc-label">{{ field.title }}</div>
        <div class="desc-value">{{ formatDetailValue(field) }}</div>
      </div>
    </div>

    <!-- 新增 / 编辑态：2 列响应式栅格表单 -->
    <div v-else class="form-grid">
      <div
        v-for="field in visibleFields"
        :key="field.key"
        class="form-item"
        :class="{ span2: field.gridSpan === 2, 'has-error': Boolean(validationErrors[field.key]) }"
      >
        <label class="form-label">
          <span v-if="field.required" class="req-star">*</span>
          <span>{{ field.title }}</span>
          <span v-if="field.bigIntRisk" class="risk-tag">大数风险</span>
        </label>

        <textarea
          v-if="field.component === 'Input.TextArea'"
          class="yss-input"
          :rows="field.rows"
          :disabled="field.disabled"
          :placeholder="field.placeholder"
          :value="String(formValues[field.key] ?? '')"
          @input="updateFieldValue(field.key, ($event.target as HTMLTextAreaElement).value)"
        />

        <select
          v-else-if="field.component === 'Select'"
          class="yss-input"
          :disabled="field.disabled"
          :value="String(formValues[field.key] ?? '')"
          @change="updateFieldValue(field.key, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ field.placeholder }}</option>
          <option v-for="opt in field.enumOptions" :key="String(opt.value)" :value="String(opt.value)">
            {{ opt.label }}
          </option>
        </select>

        <label v-else-if="field.component === 'Switch'" class="switch-wrap">
          <input
            type="checkbox"
            :disabled="field.disabled"
            :checked="Boolean(formValues[field.key])"
            @change="updateFieldValue(field.key, ($event.target as HTMLInputElement).checked)"
          />
          <span>{{ formValues[field.key] ? '开启' : '关闭' }}</span>
        </label>

        <input
          v-else
          class="yss-input"
          :type="field.component === 'DatePicker' ? 'date' : 'text'"
          :disabled="field.disabled"
          :placeholder="field.placeholder"
          :value="String(formValues[field.key] ?? '')"
          @input="updateFieldValue(field.key, ($event.target as HTMLInputElement).value)"
        />

        <div v-if="validationErrors[field.key]" class="field-error">
          {{ validationErrors[field.key] }}
        </div>
      </div>
    </div>

    <!-- 快速追加字段 -->
    <div class="quick-add-bar">
      <input v-model="newFieldKey" class="yss-input compact" placeholder="字段 key (如 phone)" />
      <input v-model="newFieldTitle" class="yss-input compact" placeholder="显示标题 (如 联系电话)" />
      <select v-model="newFieldComponent" class="yss-input compact">
        <option value="Input">Input</option>
        <option value="Select">Select</option>
        <option value="Switch">Switch</option>
        <option value="DatePicker">DatePicker</option>
        <option value="Input.TextArea">Input.TextArea</option>
      </select>
      <button type="button" class="btn-secondary" @click="cloneSchemaWithNewField">+ 添加字段</button>
    </div>
  </div>
</template>
