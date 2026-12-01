#!/usr/bin/env node

/**
 * 确定性前端 / 移动端微应用依赖体检与升级预演脚本（纯本地只读，零外部依赖、零网络请求）。
 *
 * 用法：
 *   node diagnose-deps.mjs [--pkg <path/to/package.json>] [--mode auto|pc|mobile] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';

/** 移动端微应用严禁引入的 PC 端依赖清单。 */
const PC_ONLY_DEPS = [
  '@yss-ui/components',
  '@yss-ui/hooks',
  '@yss-ui/utils',
  'ant-design-vue',
  'vxe-table',
  'vxe-pc-ui',
];

/** 业务微应用严禁直接安装的 Formily UI 底层包。 */
const FORBIDDEN_FORMILY_UI = ['@formily/antdv', '@formily/antd', '@formily/antd-v3'];

/** 重型按需能力包（提醒不得静态打入主入口）。 */
const HEAVY_OPTIONAL_DEPS = ['monaco-editor', 'echarts', '@univerjs/presets', '@univerjs/core'];

function parseArgs(argv) {
  const opts = { pkgPath: path.resolve(process.cwd(), 'package.json'), mode: 'auto', json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pkg' && argv[i + 1]) {
      opts.pkgPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--mode' && argv[i + 1]) {
      opts.mode = argv[i + 1];
      i += 1;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

/** 识别项目形态（移动端还是 PC 端）。 */
function detectProjectMode(pkg, requestedMode) {
  if (requestedMode === 'pc' || requestedMode === 'mobile') return requestedMode;
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  if (allDeps.vant || allDeps['@yss-ui/mobile-formily'] || allDeps['@capacitor/core']) {
    return 'mobile';
  }
  return 'pc';
}

/** 诊断给定 package.json 对象并返回结构化体检结果。 */
export function diagnosePackageManifest(pkg, requestedMode = 'auto') {
  const deps = pkg?.dependencies || {};
  const devDeps = pkg?.devDependencies || {};
  const allDeps = { ...deps, ...devDeps };
  const mode = detectProjectMode(pkg || {}, requestedMode);
  const findings = [];

  // 1. 移动端跨端误引 PC 依赖检查
  if (mode === 'mobile') {
    for (const forbidden of PC_ONLY_DEPS) {
      if (allDeps[forbidden]) {
        findings.push({
          level: 'error',
          code: 'MOBILE_FORBIDDEN_PC_DEP',
          pkg: forbidden,
          version: allDeps[forbidden],
          message: `移动端项目禁止引入 PC 端依赖 "${forbidden}"，请移除并改用 Vant 4 或 @yss-ui/mobile-formily。`,
        });
      }
    }
  }

  // 2. 业务层禁止直引 Formily UI 包
  if (pkg?.name !== 'yss-ui') {
    for (const formilyPkg of FORBIDDEN_FORMILY_UI) {
      if (allDeps[formilyPkg]) {
        findings.push({
          level: 'error',
          code: 'FORBIDDEN_FORMILY_UI_DIRECT_DEP',
          pkg: formilyPkg,
          version: allDeps[formilyPkg],
          message: `业务微应用禁止直接依赖 "${formilyPkg}"，表单请统一使用 @yss-ui/components 的 YFormily。`,
        });
      }
    }
  }

  // 3. 重复声明检查（同时出现在 dependencies 和 devDependencies）
  for (const name of Object.keys(deps)) {
    if (Object.prototype.hasOwnProperty.call(devDeps, name)) {
      findings.push({
        level: 'warn',
        code: 'DUPLICATE_DEP_DECLARATION',
        pkg: name,
        version: `${deps[name]} vs ${devDeps[name]}`,
        message: `"${name}" 同时出现在 dependencies 与 devDependencies 中，建议去重。`,
      });
    }
  }

  // 4. 危险浮动版本检查（latest / * / 空范围）
  for (const [name, range] of Object.entries(allDeps)) {
    const normalized = String(range || '').trim();
    if (normalized === '*' || normalized === 'latest' || normalized === 'next' || normalized === '') {
      findings.push({
        level: 'error',
        code: 'UNPINNED_VERSION_RANGE',
        pkg: name,
        version: normalized || '(empty)',
        message: `"${name}" 使用了不可复现的浮动版本 "${normalized || '(empty)'}"，请锁定明确语义化版本范围。`,
      });
    }
  }

  // 5. @yss-ui/* 版本族盘点与 MCP 升级契约检查提醒
  const yssPackages = Object.entries(allDeps)
    .filter(([name]) => name.startsWith('@yss-ui/'))
    .map(([name, range]) => ({ name, range: String(range) }));

  const compEntry = yssPackages.find(p => p.name === '@yss-ui/components');
  if (compEntry) {
    const cleanVer = compEntry.range.replace(/^[\^~>=<\s]+/, '');
    const legacyCssPlugins = Object.keys(allDeps).filter(n => /postcss-prefix|style-isolation|qiankun-css/i.test(n));
    if (legacyCssPlugins.length > 0) {
      findings.push({
        level: 'warn',
        code: 'LEGACY_ISOLATION_PLUGIN_CONFLICT',
        pkg: legacyCssPlugins.join(', '),
        version: compEntry.range,
        message: `检测到旧样式隔离插件 (${legacyCssPlugins.join(', ')})，若启用 @yss-ui/components/vite 官方插件严禁同时开启。`,
      });
    }
    findings.push({
      level: 'info',
      code: 'VERIFY_CONSUMPTION_CONTRACT',
      pkg: '@yss-ui/components',
      version: cleanVer,
      message: `建议调用 @yss-ui/mcp 的 get_consumption_contract({ componentsVersion: "${cleanVer}" }) 核对目标版本的子路径与 Vite 插件边界。`,
    });
  }

  // 6. 重型按需库首屏分包提醒
  const foundHeavy = HEAVY_OPTIONAL_DEPS.filter(name => Boolean(allDeps[name]));
  if (foundHeavy.length > 0) {
    findings.push({
      level: 'info',
      code: 'HEAVY_LAZY_DEPS_PRESENT',
      pkg: foundHeavy.join(', '),
      version: '-',
      message: `检测到重型按需依赖 (${foundHeavy.join(', ')})，请确认未在 main/App/layout/store 静态引入且未在 manualChunks 强制合包。`,
    });
  }

  const errorCount = findings.filter(f => f.level === 'error').length;
  const warnCount = findings.filter(f => f.level === 'warn').length;

  return {
    projectName: pkg?.name || '(unnamed)',
    mode,
    verdict: errorCount > 0 ? 'ACTION_REQUIRED' : warnCount > 0 ? 'WARNINGS' : 'HEALTHY',
    summary: {
      dependencies: Object.keys(deps).length,
      devDependencies: Object.keys(devDeps).length,
      yssPackagesCount: yssPackages.length,
      errorCount,
      warnCount,
    },
    yssPackages,
    findings,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.pkgPath)) {
    console.error(`未找到 package.json: ${opts.pkgPath}`);
    process.exit(1);
  }
  const pkg = JSON.parse(fs.readFileSync(opts.pkgPath, 'utf8'));
  const report = diagnosePackageManifest(pkg, opts.mode);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `Dependency Doctor [${report.projectName}] (${report.mode}): ${report.verdict} | 错误 ${report.summary.errorCount} / 警告 ${report.summary.warnCount}`
    );
    for (const item of report.findings) {
      console.log(`- [${item.level.toUpperCase()}][${item.code}] ${item.pkg}: ${item.message}`);
    }
  }
  if (report.summary.errorCount > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
