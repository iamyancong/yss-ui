import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { analyzeScopeCreep } from '../../yss-scope-creep-detector/scripts/detect-scope-creep.mjs';

function initTempGitRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-scope-creep-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@yss.local'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'YSS Test'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'README.md'), '# fixture\n', 'utf8');
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
  return dir;
}

test('干净小改动应判定为 CLEAN', () => {
  const dir = initTempGitRepo();
  try {
    const viewDir = path.join(dir, 'src/views/OrderList');
    fs.mkdirSync(viewDir, { recursive: true });
    fs.writeFileSync(
      path.join(viewDir, 'index.vue'),
      '<script setup lang="ts">\nconst ok = true;\n</script>\n<template><div>{{ ok }}</div></template>\n',
      'utf8'
    );
    const report = analyzeScopeCreep({ cwd: dir });
    assert.equal(report.verdict, 'CLEAN');
    assert.equal(report.summary.errorCount, 0);
    assert.equal(report.summary.changedFiles, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('应精准拦截主组件超 150 行、直引 less、虚构组件、大数强转与误改 mutator', () => {
  const dir = initTempGitRepo();
  try {
    const viewDir = path.join(dir, 'src/views/OrderList');
    const apiDir = path.join(dir, 'src/api');
    fs.mkdirSync(viewDir, { recursive: true });
    fs.mkdirSync(apiDir, { recursive: true });

    const filler = Array.from({ length: 160 }, (_, i) => `// line ${i}`).join('\n');
    fs.writeFileSync(
      path.join(viewDir, 'index.vue'),
      `<script setup lang="ts">\nimport './style.less';\nconst bad = Number(row.orderId);\n${filler}\n</script>\n<template><YModal /><div style="color:#1890ff"></div></template>\n`,
      'utf8'
    );
    fs.writeFileSync(path.join(apiDir, 'mutator.ts'), 'export const mutator = () => {};\n', 'utf8');

    const report = analyzeScopeCreep({ cwd: dir });
    const codes = report.findings.map(f => f.code);
    assert.equal(report.verdict, 'SPLIT_OR_FIX_REQUIRED');
    assert.ok(codes.includes('INDEX_VUE_OVER_150_LINES'));
    assert.ok(codes.includes('DIRECT_STYLE_IMPORT'));
    assert.ok(codes.includes('HALLUCINATED_Y_COMPONENT'));
    assert.ok(codes.includes('BIGINT_PRECISION_CAST'));
    assert.ok(codes.includes('HARDCODED_HEX_COLOR'));
    assert.ok(codes.includes('HIGH_RISK_MUTATOR'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
