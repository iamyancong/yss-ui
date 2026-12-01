#!/usr/bin/env node

/**
 * 确定性范围漂移与 YSS 架构红线检测脚本（纯本地只读，零外部依赖）。
 *
 * 用法：
 *   node detect-scope-creep.mjs [--cwd <dir>] [--staged] [--base <ref>] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** 业务高危敏感路径规则。 */
const SENSITIVE_PATTERNS = [
  {
    rx: /(?:^|\/)mutator\.[jt]s$/,
    code: 'HIGH_RISK_MUTATOR',
    message: '触碰核心请求拦截文件 mutator（禁止无授权修改）',
  },
  {
    rx: /(?:^|\/)vite\.config\.[cm]?[jt]s$/,
    code: 'HIGH_RISK_BUILD_CONFIG',
    message: '触碰 Vite 构建配置（改动前需给 dry-run 方案）',
  },
  {
    rx: /(?:^|\/)package\.json$/,
    code: 'SCOPE_MANIFEST_TOUCHED',
    message: '触碰 package.json，请确认是否为本次需求必需依赖变更',
  },
];

/** 虚构 Y 前缀组件正则（与 preview-validator.js 保持 12 项完全对齐）。 */
const HALLUCINATED_Y_RE =
  /\b(YModal|YDrawer|YInput|YPopconfirm|YSelect|YDatePicker|YInputNumber|YSwitch|YCheckbox|YRadio|YTextarea|YForm)\b/;

/** 雪花大数强转高危写法正则。 */
const BIGINT_CAST_RE =
  /(?:Number|parseInt|parseFloat)\s*\(\s*[a-zA-Z0-9_.]*(?:id|Id|ID|amount|Amount|price|Price|money|Money)\b|\+[a-zA-Z0-9_.]*(?:id|Id|ID)\b/;

/** 业务硬编码色值（仅检测常见十六进制色值，排除 CSS 变量回退中的少量合法场景由人工复核）。 */
const HARDCODED_HEX_RE = /#[0-9a-fA-F]{6}\b/;

/** 解析命令行参数。 */
function parseArgs(argv) {
  const opts = { cwd: process.cwd(), staged: false, base: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--cwd' && argv[i + 1]) {
      opts.cwd = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--staged') {
      opts.staged = true;
    } else if (arg === '--base' && argv[i + 1]) {
      opts.base = argv[i + 1];
      i += 1;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

/** 运行只读 git 命令。 */
function runGit(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** 收集本次改动的文件清单及对应增删行数。 */
function collectChangedFiles(cwd, staged, base) {
  const diffArgs = ['diff', '--numstat'];
  if (staged) diffArgs.push('--cached');
  else if (base) diffArgs.push(`${base}...HEAD`);

  const raw = runGit(cwd, diffArgs);
  const files = [];
  const seen = new Set();

  if (raw) {
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [addedStr, deletedStr, ...rest] = line.split('\t');
      const filePath = rest.join('\t').trim();
      if (!filePath) continue;
      seen.add(filePath);
      files.push({
        path: filePath,
        added: addedStr === '-' ? 0 : Number(addedStr) || 0,
        deleted: deletedStr === '-' ? 0 : Number(deletedStr) || 0,
      });
    }
  }

  // 非 staged 且非 base 模式时，纳入未跟踪新文件
  if (!staged && !base) {
    const untracked = runGit(cwd, ['ls-files', '--others', '--exclude-standard']);
    if (untracked) {
      for (const filePath of untracked.split(/\r?\n/).filter(Boolean)) {
        if (seen.has(filePath)) continue;
        const abs = path.join(cwd, filePath);
        const lines =
          fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.readFileSync(abs, 'utf8').split(/\r?\n/).length : 0;
        files.push({ path: filePath, added: lines, deleted: 0, untracked: true });
      }
    }
  }

  return files;
}

/** 提取文件所属模块桶（用于衡量范围扩散度）。 */
function inferModuleBucket(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  const viewMatch = norm.match(/(?:^|\/)views\/([^/]+)/);
  if (viewMatch) return `views/${viewMatch[1]}`;
  const pkgMatch = norm.match(/^packages\/([^/]+)/);
  if (pkgMatch) return `packages/${pkgMatch[1]}`;
  const parts = norm.split('/');
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0];
}

/** 扫描单个改动文件的 YSS 架构红线。 */
function scanFileViolations(cwd, relPath) {
  const findings = [];
  const norm = relPath.replace(/\\/g, '/');

  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.rx.test(norm)) {
      findings.push({ level: 'warn', file: norm, code: rule.code, message: rule.message });
    }
  }

  const abs = path.join(cwd, relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return findings;
  if (!/\.(?:vue|ts|tsx|js|jsx|less|css|scss)$/.test(norm)) return findings;

  const content = fs.readFileSync(abs, 'utf8');
  const lines = content.split(/\r?\n/);

  if (/(?:^|\/)index\.vue$/.test(norm) && lines.length > 150) {
    findings.push({
      level: 'error',
      file: norm,
      code: 'INDEX_VUE_OVER_150_LINES',
      message: `主组件 index.vue 当前 ${lines.length} 行，超过 150 行上限，请拆分 constant.ts / hooks / style.less`,
    });
  }

  if (/\.(?:ts|tsx|js|jsx|vue)$/.test(norm)) {
    if (/^\s*import\s+['"][^'"]+\.less['"]\s*;?/m.test(content)) {
      findings.push({
        level: 'error',
        file: norm,
        code: 'DIRECT_STYLE_IMPORT',
        message: '检测到在脚本中直接 import .less 文件，业务代码应改为 <style scoped lang="less">@import ...;</style>',
      });
    }
    const yMatch = content.match(HALLUCINATED_Y_RE);
    if (yMatch) {
      findings.push({
        level: 'error',
        file: norm,
        code: 'HALLUCINATED_Y_COMPONENT',
        message: `检测到不存在的虚构组件 ${yMatch[1]}，未封装能力请使用 ant-design-vue`,
      });
    }
    if (BIGINT_CAST_RE.test(content)) {
      findings.push({
        level: 'warn',
        file: norm,
        code: 'BIGINT_PRECISION_CAST',
        message: '检测到对 id/amount/price 等字段执行 Number()/parseInt/+x 数值强转，请保持字符串透传',
      });
    }
  }

  if (/\.(?:vue|less|css|scss)$/.test(norm)) {
    const hexLines = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.includes('var(--')) continue;
      if (HARDCODED_HEX_RE.test(line)) {
        hexLines.push(i + 1);
      }
    }
    if (hexLines.length > 0) {
      findings.push({
        level: 'warn',
        file: norm,
        code: 'HARDCODED_HEX_COLOR',
        message: `第 ${hexLines.slice(0, 5).join(', ')} 行检测到硬编码十六进制色值，请确认是否应替换为动态语义 Token`,
      });
    }
  }

  return findings;
}

/** 主分析函数（导出供测试调用）。 */
export function analyzeScopeCreep(opts = {}) {
  const cwd = opts.cwd || process.cwd();
  const files = collectChangedFiles(cwd, Boolean(opts.staged), opts.base || null);
  const buckets = new Map();
  const findings = [];
  let totalAdded = 0;
  let totalDeleted = 0;

  for (const item of files) {
    totalAdded += item.added;
    totalDeleted += item.deleted;
    const bucket = inferModuleBucket(item.path);
    buckets.set(bucket, (buckets.get(bucket) || 0) + 1);
    findings.push(...scanFileViolations(cwd, item.path));
  }

  const bucketList = Array.from(buckets.entries()).map(([module, fileCount]) => ({ module, fileCount }));
  const spreadScore =
    (bucketList.length >= 4 ? 40 : bucketList.length >= 3 ? 25 : 0) +
    (files.length > 12 ? 30 : files.length > 6 ? 15 : 0) +
    (totalAdded + totalDeleted > 600 ? 30 : totalAdded + totalDeleted > 300 ? 15 : 0);

  const errorCount = findings.filter(f => f.level === 'error').length;
  const warnCount = findings.filter(f => f.level === 'warn').length;

  let verdict = 'CLEAN';
  if (errorCount > 0 || spreadScore >= 55) verdict = 'SPLIT_OR_FIX_REQUIRED';
  else if (warnCount > 0 || spreadScore >= 25) verdict = 'REVIEW_NEEDED';

  return {
    verdict,
    spreadScore,
    summary: {
      changedFiles: files.length,
      modulesTouched: bucketList.length,
      totalAdded,
      totalDeleted,
      errorCount,
      warnCount,
    },
    modules: bucketList,
    findings,
  };
}

/** CLI 入口。 */
function main() {
  const opts = parseArgs(process.argv.slice(2));
  const report = analyzeScopeCreep(opts);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Scope Creep Verdict: ${report.verdict} (扩散评分 ${report.spreadScore}/100)`);
    console.log(
      `改动文件: ${report.summary.changedFiles} | 涉及模块: ${report.summary.modulesTouched} | +${report.summary.totalAdded}/-${report.summary.totalDeleted} | 错误 ${report.summary.errorCount} / 警告 ${report.summary.warnCount}`
    );
    for (const f of report.findings) {
      console.log(`- [${f.level.toUpperCase()}][${f.code}] ${f.file}: ${f.message}`);
    }
  }
  if (report.summary.errorCount > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
