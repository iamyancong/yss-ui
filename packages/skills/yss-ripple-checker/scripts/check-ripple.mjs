#!/usr/bin/env node

/**
 * 确定性全仓涟漪影响面扫描脚本（纯本地只读，零外部依赖）。
 *
 * 支持三大场景：
 * 1. `--symbol <name>`：追踪接口字段、枚举或导出符号在业务源码/表格/表单/测试中的全部引用位置；
 * 2. `--openapi-old <a.json> --openapi-new <b.json>`：对比新旧 OpenAPI 契约，提取删除/改名/类型变更字段并自动反查前端引用；
 * 3. `--i18n-dir <localesDir>`：检查简繁英（zh-CN / zh-TW / en-US）多语言目录的键镜像缺口。
 */

import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-docs', 'coverage', '.dumi']);
const CODE_EXTS = new Set(['.vue', '.ts', '.tsx', '.js', '.jsx', '.json']);

function parseArgs(argv) {
  const opts = {
    cwd: process.cwd(),
    symbols: [],
    openapiOld: null,
    openapiNew: null,
    i18nDir: null,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--cwd' && argv[i + 1]) {
      opts.cwd = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--symbol' && argv[i + 1]) {
      opts.symbols.push(
        ...argv[i + 1]
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      );
      i += 1;
    } else if (arg === '--openapi-old' && argv[i + 1]) {
      opts.openapiOld = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--openapi-new' && argv[i + 1]) {
      opts.openapiNew = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--i18n-dir' && argv[i + 1]) {
      opts.i18nDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile() && CODE_EXTS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

/** 扁平化 OpenAPI components.schemas 中的模型字段类型映射。 */
function extractOpenApiSchemaFields(spec) {
  const schemas = spec?.components?.schemas || {};
  const map = new Map();
  for (const [modelName, def] of Object.entries(schemas)) {
    const props = def?.properties || {};
    for (const [fieldName, fieldDef] of Object.entries(props)) {
      map.set(`${modelName}.${fieldName}`, {
        model: modelName,
        field: fieldName,
        type: String(fieldDef?.type || fieldDef?.$ref || 'unknown'),
      });
    }
  }
  return map;
}

/** 对比新旧 OpenAPI 文件，提取删除和类型变更的破坏性字段，并识别同模型同类型的疑似改名候选。 */
export function diffOpenApiSpecs(oldSpec, newSpec) {
  const oldMap = extractOpenApiSchemaFields(oldSpec);
  const newMap = extractOpenApiSchemaFields(newSpec);
  const changes = [];
  const addedByModel = new Map();

  for (const [key, nextInfo] of newMap.entries()) {
    if (!oldMap.has(key)) {
      if (!addedByModel.has(nextInfo.model)) addedByModel.set(nextInfo.model, []);
      addedByModel.get(nextInfo.model).push(nextInfo);
    }
  }

  for (const [key, oldInfo] of oldMap.entries()) {
    const nextInfo = newMap.get(key);
    if (!nextInfo) {
      const sameModelAdded = addedByModel.get(oldInfo.model) || [];
      const renameCandidates = sameModelAdded.filter(item => item.type === oldInfo.type).map(item => item.field);
      changes.push({
        kind: 'removed',
        model: oldInfo.model,
        field: oldInfo.field,
        before: oldInfo.type,
        after: null,
        ...(renameCandidates.length > 0 ? { suspectedRenameTo: renameCandidates } : {}),
      });
    } else if (nextInfo.type !== oldInfo.type) {
      changes.push({
        kind: 'type_changed',
        model: oldInfo.model,
        field: oldInfo.field,
        before: oldInfo.type,
        after: nextInfo.type,
      });
    }
  }
  return changes;
}

/** 扁平化嵌套 JSON 对象的全部点分键路径。 */
function flattenKeys(obj, prefix = '', out = new Set()) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const keyPath = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenKeys(v, keyPath, out);
    } else {
      out.add(keyPath);
    }
  }
  return out;
}

/** 扫描多语言目录的语种键镜像一致性（支持同级 `<locale>.json` 或 `<locale>/*.json`）。 */
export function checkI18nMirror(i18nDir) {
  if (!fs.existsSync(i18nDir)) return { locales: [], missingByLocale: {} };
  const localeKeys = new Map();

  for (const entry of fs.readdirSync(i18nDir, { withFileTypes: true })) {
    const full = path.join(i18nDir, entry.name);
    if (entry.isDirectory()) {
      const keys = new Set();
      for (const file of walkFiles(full).filter(f => f.endsWith('.json'))) {
        const relMod = path
          .relative(full, file)
          .replace(/\.json$/, '')
          .replace(/\\/g, '/');
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        flattenKeys(parsed, relMod, keys);
      }
      if (keys.size > 0) localeKeys.set(entry.name, keys);
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      const locale = entry.name.replace(/\.json$/, '');
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      localeKeys.set(locale, flattenKeys(parsed));
    }
  }

  const allKeys = new Set();
  for (const keys of localeKeys.values()) {
    for (const k of keys) allKeys.add(k);
  }

  const missingByLocale = {};
  for (const [locale, keys] of localeKeys.entries()) {
    const missing = Array.from(allKeys)
      .filter(k => !keys.has(k))
      .sort();
    if (missing.length > 0) missingByLocale[locale] = missing;
  }

  return { locales: Array.from(localeKeys.keys()).sort(), totalKeys: allKeys.size, missingByLocale };
}

/** 在指定目录中扫描符号的精确引用文件、行号与上下文类型。 */
export function scanSymbolReferences(cwd, symbols) {
  const uniqueSymbols = Array.from(new Set(symbols.filter(Boolean)));
  const hits = {};
  for (const sym of uniqueSymbols) hits[sym] = [];
  if (uniqueSymbols.length === 0) return hits;

  const files = walkFiles(cwd);
  for (const file of files) {
    const rel = path.relative(cwd, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);

    for (const sym of uniqueSymbols) {
      const rx = new RegExp(`\\b${sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      for (let i = 0; i < lines.length; i += 1) {
        if (!rx.test(lines[i])) continue;
        const snippet = lines[i].trim().slice(0, 120);
        const category = /constant\.[jt]s$/.test(rel)
          ? 'columns_or_schema'
          : /\.test\.[jt]s$|__tests__/.test(rel)
            ? 'test'
            : /locales|i18n/.test(rel)
              ? 'i18n'
              : 'business_code';
        hits[sym].push({ file: rel, line: i + 1, category, snippet });
      }
    }
  }
  return hits;
}

/** 主涟漪分析函数。 */
export function analyzeRipple(opts = {}) {
  const cwd = opts.cwd || process.cwd();
  const symbols = [...(opts.symbols || [])];
  let openApiChanges = [];

  if (opts.openapiOld && opts.openapiNew) {
    const oldSpec = JSON.parse(fs.readFileSync(opts.openapiOld, 'utf8'));
    const newSpec = JSON.parse(fs.readFileSync(opts.openapiNew, 'utf8'));
    openApiChanges = diffOpenApiSpecs(oldSpec, newSpec);
    for (const ch of openApiChanges) symbols.push(ch.field);
  }

  const references = scanSymbolReferences(cwd, symbols);
  const i18nReport = opts.i18nDir ? checkI18nMirror(opts.i18nDir) : null;

  const totalImpactedRefs = Object.values(references).reduce((sum, list) => sum + list.length, 0);
  const totalMissingI18n = i18nReport
    ? Object.values(i18nReport.missingByLocale).reduce((sum, list) => sum + list.length, 0)
    : 0;

  return {
    summary: {
      trackedSymbols: Object.keys(references).length,
      openApiBreakingFields: openApiChanges.length,
      totalImpactedRefs,
      totalMissingI18n,
    },
    openApiChanges,
    references,
    i18nReport,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const report = analyzeRipple(opts);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `Ripple Summary: 追踪符号 ${report.summary.trackedSymbols} | OpenAPI 破坏性字段 ${report.summary.openApiBreakingFields} | 命中引用 ${report.summary.totalImpactedRefs} | 多语言缺口 ${report.summary.totalMissingI18n}`
    );
    for (const [sym, list] of Object.entries(report.references)) {
      console.log(`\n[${sym}] 共命中 ${list.length} 处:`);
      for (const item of list.slice(0, 20)) {
        console.log(`  - ${item.file}:${item.line} (${item.category}) ${item.snippet}`);
      }
    }
    if (report.i18nReport && report.summary.totalMissingI18n > 0) {
      console.log('\n[i18n 缺失词条]:');
      for (const [locale, keys] of Object.entries(report.i18nReport.missingByLocale)) {
        console.log(`  - ${locale}: 缺失 ${keys.length} 项 (${keys.slice(0, 8).join(', ')})`);
      }
    }
  }
  if (report.summary.totalMissingI18n > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
