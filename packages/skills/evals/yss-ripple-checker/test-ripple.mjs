import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeRipple, diffOpenApiSpecs, checkI18nMirror } from '../../yss-ripple-checker/scripts/check-ripple.mjs';

test('diffOpenApiSpecs 准确识别删除字段与类型变更', () => {
  const oldSpec = {
    components: {
      schemas: {
        OrderVO: {
          properties: {
            orderId: { type: 'string' },
            legacyStatus: { type: 'string' },
            amount: { type: 'string' },
          },
        },
      },
    },
  };
  const newSpec = {
    components: {
      schemas: {
        OrderVO: {
          properties: {
            orderId: { type: 'string' },
            orderStatus: { type: 'string' },
            amount: { type: 'number' },
          },
        },
      },
    },
  };
  const changes = diffOpenApiSpecs(oldSpec, newSpec);
  assert.equal(changes.length, 2);
  const removedItem = changes.find(c => c.kind === 'removed' && c.field === 'legacyStatus');
  assert.ok(removedItem);
  assert.deepEqual(removedItem.suspectedRenameTo, ['orderStatus']);
  assert.ok(
    changes.some(
      c => c.kind === 'type_changed' && c.field === 'amount' && c.before === 'string' && c.after === 'number'
    )
  );
});

test('analyzeRipple 联合反查前端列配置引用并发现三语词条缺口', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-ripple-'));
  try {
    const viewDir = path.join(dir, 'src/views/Order');
    const localesDir = path.join(dir, 'src/locales');
    fs.mkdirSync(viewDir, { recursive: true });
    fs.mkdirSync(localesDir, { recursive: true });

    fs.writeFileSync(
      path.join(viewDir, 'constant.ts'),
      `export const columns = [{ field: 'legacyStatus', title: '状态' }];\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(viewDir, 'index.vue'),
      `<template><span>{{ row.legacyStatus }}</span></template>\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(localesDir, 'zh-CN.json'),
      JSON.stringify({ order: { title: '订单', status: '状态' } }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(localesDir, 'zh-TW.json'),
      JSON.stringify({ order: { title: '訂單', status: '狀態' } }),
      'utf8'
    );
    fs.writeFileSync(path.join(localesDir, 'en-US.json'), JSON.stringify({ order: { title: 'Order' } }), 'utf8');

    const oldFile = path.join(dir, 'openapi.old.json');
    const newFile = path.join(dir, 'openapi.new.json');
    fs.writeFileSync(
      oldFile,
      JSON.stringify({ components: { schemas: { Order: { properties: { legacyStatus: { type: 'string' } } } } } }),
      'utf8'
    );
    fs.writeFileSync(newFile, JSON.stringify({ components: { schemas: { Order: { properties: {} } } } }), 'utf8');

    const report = analyzeRipple({
      cwd: path.join(dir, 'src'),
      openapiOld: oldFile,
      openapiNew: newFile,
      i18nDir: localesDir,
    });
    assert.equal(report.summary.openApiBreakingFields, 1);
    assert.equal(report.references.legacyStatus.length, 2);
    assert.ok(report.references.legacyStatus.some(h => h.category === 'columns_or_schema'));
    assert.equal(report.summary.totalMissingI18n, 1);
    assert.deepEqual(report.i18nReport.missingByLocale['en-US'], ['order.status']);

    const mirrorOnly = checkI18nMirror(localesDir);
    assert.deepEqual(mirrorOnly.locales, ['en-US', 'zh-CN', 'zh-TW']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
