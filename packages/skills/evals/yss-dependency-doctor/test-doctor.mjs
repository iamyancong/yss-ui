import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosePackageManifest } from '../../yss-dependency-doctor/scripts/diagnose-deps.mjs';

test('规范的 PC 微应用 package.json 判定为 HEALTHY 并提示核对 MCP 契约', () => {
  const report = diagnosePackageManifest({
    name: 'portal-microapp',
    dependencies: {
      vue: '^3.5.0',
      '@yss-ui/components': '^1.8.0',
      '@yss-ui/hooks': '^1.4.0',
    },
    devDependencies: {
      vite: '^6.0.0',
    },
  });
  assert.equal(report.mode, 'pc');
  assert.equal(report.verdict, 'HEALTHY');
  assert.equal(report.summary.errorCount, 0);
  assert.ok(report.findings.some(f => f.code === 'VERIFY_CONSUMPTION_CONTRACT'));
});

test('移动端微应用误引 PC 依赖、浮动版本与重复依赖应精准阻断', () => {
  const report = diagnosePackageManifest({
    name: 'mobile-approval',
    dependencies: {
      vant: '^4.9.0',
      '@yss-ui/mobile-formily': '^1.0.0',
      '@yss-ui/components': 'latest',
      '@formily/antdv': '^2.0.0',
      axios: '^1.7.0',
    },
    devDependencies: {
      axios: '^1.7.0',
      'postcss-prefix-selector': '^1.16.0',
    },
  });
  const codes = report.findings.map(f => f.code);
  assert.equal(report.mode, 'mobile');
  assert.equal(report.verdict, 'ACTION_REQUIRED');
  assert.ok(codes.includes('MOBILE_FORBIDDEN_PC_DEP'));
  assert.ok(codes.includes('FORBIDDEN_FORMILY_UI_DIRECT_DEP'));
  assert.ok(codes.includes('UNPINNED_VERSION_RANGE'));
  assert.ok(codes.includes('DUPLICATE_DEP_DECLARATION'));
  assert.ok(codes.includes('LEGACY_ISOLATION_PLUGIN_CONFLICT'));
});
