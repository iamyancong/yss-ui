/**
 * TOON（Token-Oriented Object Notation）零依赖紧凑编码器。
 *
 * 将均匀对象数组压缩为 `key[N]{col1,col2}:` 表格式文本，显著减少 MCP 响应的
 * Context Token 占用（典型表格型结构压缩 45%~65%），同时保持人类与 LLM 高可读性。
 */

/** 判定值是否为普通键值对象。 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 判定值是否为可平铺到 TOON 单元格的标量。 */
function isScalar(value) {
  return (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

/**
 * 格式化 TOON 单元格或标量值。
 *
 * 仅在包含分隔符（逗号/换行/冒号）、首尾空白、引号或易与字面量混淆时加引号。
 *
 * @param {unknown} value 待格式化标量
 * @returns {string} 编码文本
 */
function formatToonValue(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  const raw = String(value);
  if (raw === '') return '""';
  const needsQuote =
    /^[\s]|[\s]$/.test(raw) ||
    /[,\n\r:"\\[\]{}]/.test(raw) ||
    raw === 'true' ||
    raw === 'false' ||
    raw === 'null' ||
    /^-?\d+(?:\.\d+)?$/.test(raw);
  if (!needsQuote) return raw;
  return `"${raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n')}"`;
}

/**
 * 检查数组是否适合以 TOON 均匀表格形式编码。
 *
 * @param {unknown[]} list 目标数组
 * @returns {string[] | null} 统一列头数组；不满足条件返回 null
 */
function extractTabularColumns(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const colSet = new Set();
  for (const item of list) {
    if (!isPlainObject(item)) return null;
    for (const [k, v] of Object.entries(item)) {
      if (!isScalar(v)) return null;
      colSet.add(k);
    }
  }
  const cols = Array.from(colSet);
  return cols.length > 0 ? cols : null;
}

/**
 * 递归编码任意 JSON 兼容值为 TOON 文本行数组。
 *
 * @param {unknown} value 待编码数据
 * @param {number} depth 缩进层级
 * @param {string | null} key 当前属性名
 * @param {string[]} lines 输出行缓冲区
 */
function encodeNode(value, depth, key, lines) {
  const indent = '  '.repeat(depth);

  if (isScalar(value)) {
    const encoded = formatToonValue(value);
    lines.push(key === null ? encoded : `${indent}${key}: ${encoded}`);
    return;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      lines.push(key === null ? '[]' : `${indent}${key}[0]:`);
      return;
    }

    // 标量数组压缩为单行逗号分隔
    if (value.every(isScalar)) {
      const joined = value.map(formatToonValue).join(',');
      lines.push(key === null ? `[${value.length}]: ${joined}` : `${indent}${key}[${value.length}]: ${joined}`);
      return;
    }

    // 均匀对象数组压缩为 TOON 紧凑表
    const cols = extractTabularColumns(value);
    if (cols) {
      const header =
        key === null ? `[${value.length}]{${cols.join(',')}}:` : `${indent}${key}[${value.length}]{${cols.join(',')}}:`;
      lines.push(header);
      const rowIndent = '  '.repeat(depth + 1);
      for (const row of value) {
        const cells = cols.map(col => formatToonValue(row[col]));
        lines.push(`${rowIndent}${cells.join(',')}`);
      }
      return;
    }

    // 混合或嵌套对象数组降级为列表项块
    lines.push(key === null ? `[${value.length}]:` : `${indent}${key}[${value.length}]:`);
    for (const item of value) {
      if (isScalar(item)) {
        lines.push(`${'  '.repeat(depth + 1)}- ${formatToonValue(item)}`);
      } else {
        lines.push(`${'  '.repeat(depth + 1)}-`);
        encodeNode(item, depth + 2, null, lines);
      }
    }
    return;
  }

  if (isPlainObject(value)) {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      lines.push(key === null ? '{}' : `${indent}${key}: {}`);
      return;
    }
    const nextDepth = key === null ? depth : depth + 1;
    if (key !== null) {
      lines.push(`${indent}${key}:`);
    }
    for (const [k, v] of entries) {
      encodeNode(v, nextDepth, k, lines);
    }
  }
}

/**
 * 将结构化数据编码为 TOON 紧凑文本格式。
 *
 * @param {unknown} value JSON 兼容对象或数组
 * @returns {string} TOON 格式字符串
 */
function encodeToon(value) {
  const lines = [];
  encodeNode(value, 0, null, lines);
  return lines.join('\n');
}

module.exports = { encodeToon, formatToonValue, extractTabularColumns };
