#!/usr/bin/env node
'use strict';

const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  PACKAGES,
  detectChangedPackages,
  isMcpRuntimeChange,
  orderReleaseKeys,
  refineMcpPublish,
  ensureDerivedMcpPublish,
  ensureDerivedCreatePublish,
  syncCreateAliasPackage,
  syncCreateAliasReleasePlan,
  matchesPackageDir,
  matchesExtraInput,
  validateMcpIndex,
  persistMcpIndexHash,
  hasChangelogVersion,
  getLatestChangelogVersion,
  resolveFirstReleaseAction,
  ensureMcpIndexChangelog,
} = require('./release-packages');
const { generateHomeReleases } = require('../docs/generate-home-releases');

// 收集本次发布的摘要信息，供 CI 提交信息使用
const releaseSummaryEntries = [];

function log(message) {
  // eslint-disable-next-line no-console
  console.log(`[release] ${message}`);
}

function run(cmd, options = {}) {
  const result = execSync(cmd, { stdio: 'pipe', encoding: 'utf8', ...options });
  if (!result) return '';
  if (Buffer.isBuffer(result)) return result.toString('utf8').trim();
  if (typeof result === 'string') return result.trim();
  return '';
}

function readJSON(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJSON(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

/**
 * 查询包在 registry 上的全部已发布版本。
 * 优先使用 Node 原生 fetch（零 `~/.npm/_cacache` 缓存污染）；若私有仓返回 401/403 则自动回退至 `npm view`。
 *
 * @param {string} name 包名
 * @param {string} registry registry 地址
 * @returns {Promise<string[] | null>} 已发布版本列表；包不存在 (404) 时返回 null，其他错误直接抛出
 */
async function fetchPublishedVersions(name, registry) {
  const normalizedRegistry = `${String(registry || 'https://registry.npmjs.org/').replace(/\/+$/, '')}/`;
  const url = new URL(encodeURIComponent(name), normalizedRegistry).toString();
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8',
        'Cache-Control': 'no-cache',
        'User-Agent': 'yss-ui-release-detector',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 404) {
      await response.body?.cancel?.();
      return null;
    }
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel?.();
      return fetchPublishedVersionsViaNpmCli(name, normalizedRegistry);
    }
    if (!response.ok) {
      await response.body?.cancel?.();
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const data = await response.json();
    return Object.keys(data?.versions || {});
  } catch (err) {
    throw new Error(`查询 ${name} 已发布版本失败: ${err && err.message ? err.message : String(err)}`);
  }
}

/**
 * 私有鉴权 registry 场景下的回退查询：通过隔离缓存的 `npm view` 读取已发布版本列表。
 *
 * @param {string} name 包名
 * @param {string} registry registry 地址
 * @returns {string[] | null} 已发布版本列表或 null
 */
function fetchPublishedVersionsViaNpmCli(name, registry) {
  const isolatedCache = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-npm-view-cache-'));
  try {
    const out = execFileSync(
      'npm',
      ['view', name, 'versions', '--json', `--registry=${registry}`, '--prefer-online', '--cache', isolatedCache],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim();
    const parsed = out ? JSON.parse(out) : [];
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (err) {
    const detail = `${err.stdout || ''}${err.stderr || ''}${err.message || ''}`;
    if (/E404|404 Not Found/.test(detail)) return null;
    throw new Error(`查询 ${name} 已发布版本失败: ${detail.trim()}`);
  } finally {
    fs.rmSync(isolatedCache, { recursive: true, force: true });
  }
}

/**
 * 处理新包首发：并行查询 registry，不存在的包按当前版本首发；仅当前版本已发布且无新 changelog 的包跳过。
 *
 * @param {string[]} changed 变更包 key 列表
 * @param {string} registry registry 地址
 * @returns {Promise<{ changed: string[], firstReleaseKeys: Set<string> }>}
 */
async function applyFirstReleaseRules(changed, registry) {
  const firstReleaseKeys = new Set();
  const evaluations = await Promise.all(
    changed.map(async key => {
      const meta = PACKAGES[key];
      const pkgJsonPath = meta && path.join(meta.dir, 'package.json');
      if (!pkgJsonPath || !fs.existsSync(pkgJsonPath)) {
        return { key, keep: true, firstRelease: false };
      }
      const currentVersion = readJSON(pkgJsonPath).version;
      const publishedVersions = await fetchPublishedVersions(meta.name, registry);
      const action = resolveFirstReleaseAction({
        publishedVersions,
        currentVersion,
        latestChangelogVersion: getLatestChangelogVersion(meta.changelog),
      });
      if (action === 'skip') {
        log(`${meta.name}@${currentVersion} 已完成首发且无新版本日志，本批跳过`);
        return { key, keep: false, firstRelease: false };
      }
      if (action === 'first-release') {
        log(`${meta.name} 尚未发布，将按当前版本 ${currentVersion} 首发（不 bump）`);
        return { key, keep: true, firstRelease: true };
      }
      return { key, keep: true, firstRelease: false };
    })
  );

  const kept = [];
  for (const item of evaluations) {
    if (item.firstRelease) firstReleaseKeys.add(item.key);
    if (item.keep) kept.push(item.key);
  }
  return { changed: kept, firstReleaseKeys };
}

function bumpSemver(version, bump) {
  const [majorStr, minorStr, patchStrAndPre] = version.split('.');
  const [patchStr] = (patchStrAndPre || '0').split('-');
  let major = parseInt(majorStr, 10) || 0;
  let minor = parseInt(minorStr, 10) || 0;
  let patch = parseInt(patchStr, 10) || 0;
  if (bump === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (bump === 'minor') {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}

function parseArgs(argv) {
  const result = {
    bump: null,
    base: null,
    dryRun: false,
    overrideReason: process.env.RELEASE_OVERRIDE_REASON || '',
  };
  const positional = [];
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry' || a === '--dry-run') result.dryRun = true;
    else if (a.startsWith('--base=')) result.base = a.slice('--base='.length);
    else if (a.startsWith('--since=') || a.startsWith('--base-ref=')) result.base = a.split('=')[1];
    else if (a.startsWith('--override-reason=')) result.overrideReason = a.slice('--override-reason='.length);
    else positional.push(a);
  }
  if (positional[0] && ['patch', 'minor', 'major'].includes(positional[0])) {
    result.bump = positional[0];
  }
  return result;
}

/**
 * 获取比较区间内的提交对象列表。
 *
 * @param {string} baseRef 基准 commit
 * @param {string[]} [paths] 过滤路径列表
 * @returns {Array<{hash: string, message: string, body: string}>}
 */
function getCommitsBetween(baseRef, paths = []) {
  if (!baseRef) return [];
  try {
    const pathArg = Array.isArray(paths) && paths.length > 0 ? `-- ${paths.map(p => `"${p}"`).join(' ')}` : '';
    const raw = run(`git log --format="%H%x1f%s%x1f%b%x1e" ${baseRef}..HEAD ${pathArg}`.trim());
    if (!raw) return [];
    return raw
      .split('\x1e')
      .map(block => {
        const parts = block.trim().split('\x1f');
        return {
          hash: parts[0] || '',
          message: parts[1] || '',
          body: parts[2] || '',
        };
      })
      .filter(c => c.hash || c.message);
  } catch (err) {
    throw new Error(`获取提交记录失败 (${baseRef}..HEAD): ${err.message}`);
  }
}

/**
 * 校验发版范围内 API 快照是否发生变化。
 *
 * @param {string} baseRef 基准 commit 或 tag
 * @param {string[]} [files] 变更文件列表
 * @returns {{ changed: boolean, files: string[] }}
 */
function getSnapshotDiffInRange(baseRef, files = []) {
  if (baseRef) {
    try {
      const out = run(`git diff --name-only ${baseRef}..HEAD -- api-snapshot/`);
      const snapshotFiles = out
        ? out
            .split('\n')
            .map(s => s.trim().replace(/\\/g, '/'))
            .filter(Boolean)
        : [];
      return { changed: snapshotFiles.length > 0, files: snapshotFiles };
    } catch (err) {
      throw new Error(`检测发版范围内 API 快照变动失败 (${baseRef}..HEAD): ${err.message}`);
    }
  }
  const snapshotFiles = files.map(f => f.replace(/\\/g, '/')).filter(f => f.startsWith('api-snapshot/'));
  return { changed: snapshotFiles.length > 0, files: snapshotFiles };
}

/**
 * 尝试找到上一次发布提交（commit message 以 "chore(release): bump packages" 开头）
 * 若找不到则返回 null，由调用方决定兜底策略。
 */
function findLastReleaseCommit() {
  try {
    // 优先匹配真正的发版 commit（形如 "chore(release): patch 2 package(s)" 或带 [skip ci]），并排除当前 HEAD
    const commits = run('git log -n 10 --grep "^chore(release):" --pretty=format:%H%x20%s').split('\n').filter(Boolean);
    const headHash = run('git rev-parse HEAD');
    for (const line of commits) {
      const [hash, ...rest] = line.split(' ');
      const msg = rest.join(' ');
      if (hash !== headHash && (/package\(s\)/i.test(msg) || /\[skip ci\]/i.test(msg))) {
        return hash;
      }
    }
    // 兜底：只要不是当前 HEAD 的第一个 chore(release)
    for (const line of commits) {
      const [hash] = line.split(' ');
      if (hash !== headHash) return hash;
    }
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * 解析比较基线：
 * 1) 如命令行提供 --base，则直接使用
 * 2) 否则使用上一次发布提交
 * 3) 再否则退化为仓库初始提交
 */
function resolveBaseRef(baseArg) {
  if (baseArg) return baseArg;
  const last = findLastReleaseCommit();
  if (last) return last;
  try {
    return run('git rev-list --max-parents=0 HEAD');
  } catch (_) {
    return null;
  }
}

/**
 * 检测变更的文件列表
 *
 * @param {string} baseRef - 比较的基准 commit
 * @returns {string[]} 变更的文件路径列表
 */
function detectChangedFiles(baseRef) {
  try {
    if (baseRef) {
      // Changed files since baseRef
      const out = run(`git diff --name-only ${baseRef}...HEAD`);
      const allFiles = out ? out.split('\n').filter(Boolean) : [];

      // 获取从 baseRef 到 HEAD 之间的所有 commit
      const commits = run(`git log --format=%H ${baseRef}..HEAD`).split('\n').filter(Boolean);

      // 收集所有发布 commit 中仅修改的 package.json 文件
      const releaseOnlyPackageJsons = new Set();
      for (const commit of commits) {
        try {
          const msg = run(`git log -1 --format=%s ${commit}`);
          // 检查是否是发布 commit
          if (msg.startsWith('chore(release):')) {
            // 获取该 commit 修改的文件
            const commitFiles = run(`git diff-tree --no-commit-id --name-only -r ${commit}`)
              .split('\n')
              .filter(Boolean);
            // 如果该 commit 只修改了 package.json 文件，则记录这些文件
            const onlyPackageJsons = commitFiles.every(f => f.endsWith('package.json')) && commitFiles.length > 0;
            if (onlyPackageJsons) {
              commitFiles.forEach(f => releaseOnlyPackageJsons.add(f));
            }
          }
        } catch (_) {
          // ignore individual commit errors
        }
      }

      // 过滤掉发布 commit 中仅修改的 package.json
      const filteredFiles = allFiles.filter(file => !releaseOnlyPackageJsons.has(file));
      return filteredFiles;
    }
  } catch (_) {
    // ignore and fall back to status
  }
  // Default: use working tree changes (staged + unstaged + untracked)
  let files = [];
  try {
    const status = run('git status --porcelain');
    files = status
      ? status
          .split('\n')
          .filter(Boolean)
          .map(line => line.slice(3).trim())
      : [];
  } catch (_) {
    files = [];
  }
  try {
    const untracked = run('git ls-files --others --exclude-standard');
    if (untracked) files.push(...untracked.split('\n'));
  } catch (_) {
    // ignore
  }
  return Array.from(new Set(files));
}

/**
 * 生成待发布包的版本计划。
 *
 * @param {string[]} changed - 变更包 key 列表
 * @param {string} bump - 版本升级类型
 * @returns {Array<{key: string, meta: object, pkgJsonPath: string, oldVersion: string, newVersion: string, pkg: object}>}
 */
function createReleasePlan(changed, bump, firstReleaseKeys = new Set()) {
  const plan = [];
  for (const key of changed) {
    const meta = PACKAGES[key];
    const pkgJsonPath = path.join(meta.dir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) {
      log(`跳过: 未找到 ${pkgJsonPath}`);
      // eslint-disable-next-line no-continue
      continue;
    }
    const pkg = readJSON(pkgJsonPath);
    const oldVersion = pkg.version;
    const newVersion = firstReleaseKeys.has(key) ? oldVersion : bumpSemver(oldVersion, bump);
    plan.push({ key, meta, pkgJsonPath, oldVersion, newVersion, pkg });
  }
  return syncCreateAliasReleasePlan(plan);
}

/**
 * 发布前校验 changelog 是否包含目标版本。
 *
 * @param {Array<{key: string, meta: object, newVersion: string}>} releasePlan - 待发布包计划
 * @param {{ dryRun?: boolean, autoInsertedKeys?: string[] }} [options] - 校验选项
 */
function validateReleaseChangelogs(releasePlan, options = {}) {
  const { dryRun = false, autoInsertedKeys = [] } = options;
  const errors = [];
  for (const item of releasePlan) {
    const { key, meta, newVersion } = item;
    if (!meta.changelog) {
      // eslint-disable-next-line no-continue
      continue;
    }
    if (dryRun && autoInsertedKeys.includes(key)) {
      // eslint-disable-next-line no-continue
      continue;
    }
    if (!hasChangelogVersion(meta.changelog, newVersion)) {
      errors.push(`${meta.name} 缺少 ${meta.changelog} 中的 ## v${newVersion}`);
    }
  }

  if (errors.length > 0) {
    errors.forEach(message => {
      // eslint-disable-next-line no-console
      console.error(`[release] ${message}`);
    });
    throw new Error('发布前 changelog 校验失败，请补充目标版本更新日志后重试');
  }
}

/**
 * 当组件包进入发版计划时，校验其精确锁定的第三方运行时制品可从当前 Registry 下载。
 *
 * @param {Array<{key: string}>} releasePlan - 待发布包计划
 * @returns {void}
 */
function validateComponentRegistryArtifacts(releasePlan) {
  if (!releasePlan.some(item => item.key === 'components')) return;
  log('校验 @yss-ui/components 第三方运行时制品');
  run('pnpm check:registry-artifacts', { stdio: 'inherit' });
}

function ensureWorkspaceRoot() {
  const root = process.cwd();
  const expected = ['packages', 'pnpm-workspace.yaml'];
  const exists = expected.every(p => fs.existsSync(path.join(root, p)));
  if (!exists) {
    throw new Error('请在仓库根目录执行该命令');
  }
}

function saveReleaseSummary(entries, gateInfo = {}) {
  try {
    const outPath = path.join('scripts', '.release-summary.json');
    const payload = { packages: entries, gate: gateInfo };
    fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  } catch (_) {
    // ignore summary write errors
  }
}

async function main() {
  ensureWorkspaceRoot();
  const { bump, base, dryRun, overrideReason } = parseArgs(process.argv);
  if (!bump) {
    // eslint-disable-next-line no-console
    console.error(
      '用法: node scripts/release-changed.js <patch|minor|major> [--base=<git-ref>] [--dry] [--override-reason="..."]'
    );
    process.exit(1);
  }

  const resolvedBase = resolveBaseRef(base);
  log(`开始检测变更 (bump=${bump}${resolvedBase ? `, base=${resolvedBase}` : ''}${dryRun ? ', dry-run' : ''})`);
  const files = detectChangedFiles(resolvedBase);
  let changed = detectChangedPackages(files);
  changed = refineMcpPublish(changed, files, { log });
  changed = ensureDerivedCreatePublish(changed, { log });
  changed = ensureDerivedMcpPublish(changed, { log });
  changed = orderReleaseKeys(changed);
  const publishRegistry = process.env.NPM_PUBLISH_REGISTRY || 'https://registry.npmjs.org/';
  const firstRelease = await applyFirstReleaseRules(changed, publishRegistry);
  changed = firstRelease.changed;
  const { firstReleaseKeys } = firstRelease;
  if (changed.length === 0) {
    log('未检测到需要发布的包，已退出');
    // 清理上一次可能遗留的摘要文件
    try {
      const outPath = path.join('scripts', '.release-summary.json');
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch (_) {
      // ignore
    }
    return;
  }

  log(`检测到变更包: ${changed.join(', ')}`);

  // 发版 bump 门禁 G1（按包独立评估）
  const snapshotRes = getSnapshotDiffInRange(resolvedBase, files);

  const { checkReleaseBumpGate } = require('./release-bump-gate');
  const gateFailures = [];
  const gateSummaries = [];

  for (const key of changed) {
    const meta = PACKAGES[key];
    if (firstReleaseKeys.has(key)) {
      gateSummaries.push({ key, version: '首发', requiredBump: '-', ok: true, overridden: false });
      // eslint-disable-next-line no-continue
      continue;
    }
    let pkgVersion = '1.0.0';
    if (meta) {
      const pkgJsonPath = path.join(meta.dir, 'package.json');
      if (fs.existsSync(pkgJsonPath)) {
        try {
          pkgVersion = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')).version || '1.0.0';
        } catch (_) {}
      }
    }
    const isZeroMajor = pkgVersion.startsWith('0.');

    const pkgPaths = meta ? [meta.dir, ...(meta.extraInputs || [])] : [];
    if (key === 'components') {
      pkgPaths.push('api-snapshot/', ':(exclude)api-snapshot/hooks.json');
    } else if (key === 'hooks') {
      pkgPaths.push('api-snapshot/hooks.json');
    }

    const pkgCommits = resolvedBase ? getCommitsBetween(resolvedBase, pkgPaths) : [];
    const pkgFiles = files.filter(f => {
      const norm = f.replace(/\\/g, '/');
      if (meta && matchesPackageDir(norm, meta.dir)) return true;
      if (meta && meta.extraInputs && meta.extraInputs.some(input => matchesExtraInput(norm, input))) return true;
      if (key === 'components' && norm.startsWith('api-snapshot/') && norm !== 'api-snapshot/hooks.json') return true;
      if (key === 'hooks' && norm === 'api-snapshot/hooks.json') return true;
      return false;
    });

    let pkgSnapshotChanged = false;
    if (key === 'components') {
      pkgSnapshotChanged = snapshotRes.files.some(f => f !== 'api-snapshot/hooks.json');
    } else if (key === 'hooks') {
      pkgSnapshotChanged = snapshotRes.files.includes('api-snapshot/hooks.json');
    }

    const gateResult = checkReleaseBumpGate({
      commits: pkgCommits,
      files: pkgFiles,
      targetBump: bump,
      overrideReason,
      snapshotChanged: pkgSnapshotChanged,
      isZeroMajor,
    });

    gateSummaries.push({
      key,
      version: pkgVersion,
      requiredBump: gateResult.requiredBump,
      ok: gateResult.ok,
      overridden: gateResult.overridden,
      overrideReason: gateResult.overrideReason,
    });

    if (!gateResult.ok) {
      gateFailures.push({
        key,
        version: pkgVersion,
        requiredBump: gateResult.requiredBump,
        reasons: gateResult.reasons,
      });
    }
  }

  log(`[gate] 待发包 bump 门禁评估:`);
  gateSummaries.forEach(s => {
    log(
      `  - [${s.key}@${s.version}] 最低要求=${s.requiredBump}, 当前目标=${bump}, 校验=${s.ok ? '通过' : '未通过'}${
        s.overridden ? ` (已通过 override 放行: ${s.overrideReason})` : ''
      }`
    );
  });

  if (gateFailures.length > 0) {
    console.error('\n❌ [release] 发版 bump 门禁拦截！以下待发包未满足最低版本要求：');
    gateFailures.forEach(f => {
      console.error(`  📦 [${f.key}@${f.version}] 要求升级至 ≥ ${f.requiredBump}：`);
      f.reasons.forEach(r => console.error(`     - ${r}`));
    });
    console.error(
      '\n如确需以当前版本类型强制发布，请提供 --override-reason="说明原因" 或设置 RELEASE_OVERRIDE_REASON 环境变量。\n'
    );
    process.exit(1);
  }

  const releasePlan = createReleasePlan(changed, bump, firstReleaseKeys);
  if (releasePlan.length === 0) {
    log('未生成有效发布计划，已退出');
    return;
  }

  if (dryRun) {
    releasePlan.forEach(item => {
      log(`${item.meta.name} 版本(预览): ${item.oldVersion} -> ${item.newVersion}`);
    });
  }

  const mcpItem = releasePlan.find(item => item.key === 'mcp');
  const autoInsertedKeys = [];
  if (mcpItem && !isMcpRuntimeChange(files)) {
    const inserted = ensureMcpIndexChangelog(mcpItem.meta.changelog, mcpItem.newVersion, { dryRun });
    if (inserted) {
      autoInsertedKeys.push('mcp');
      log(
        dryRun
          ? `@yss/mcp 索引同步将自动补充 changelog ## v${mcpItem.newVersion}`
          : `@yss/mcp 已自动补充索引同步 changelog ## v${mcpItem.newVersion}`
      );
    }
  }

  validateReleaseChangelogs(releasePlan, { dryRun, autoInsertedKeys });
  validateComponentRegistryArtifacts(releasePlan);

  if (dryRun) {
    for (const item of releasePlan) {
      log(`[dry-run] 跳过写入、构建与发布: ${item.meta.name}`);
      releaseSummaryEntries.push({
        name: item.meta.name,
        oldVersion: item.oldVersion,
        newVersion: item.newVersion,
      });
    }
    log('发布流程完成 (dry-run)');
    return;
  }

  // 先一次性写入本批次所有目标版本，再构建派生包，避免 MCP 读取旧的 components 版本。
  for (const item of releasePlan) {
    item.pkg.version = item.newVersion;
    if (item.key === 'create-yss-app') {
      syncCreateAliasPackage(item.pkg, item.newVersion);
    }
    writeJSON(item.pkgJsonPath, item.pkg);
    log(`${item.meta.name} 版本: ${item.oldVersion} -> ${item.newVersion}`);
  }

  const { verifyLocalTarballManifest, verifyLocalMcpTarball, readRegistryVersion, resolveExpectedComponentsVersion } =
    await import('./verify-published-release.mjs');

  const stagingRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-release-stage-'));
  const stagedArtifacts = [];

  try {
    // 阶段 1：按依赖顺序全量构建（全部构建成功后才进入打包与发布，杜绝半残发版）
    for (const item of releasePlan) {
      const { meta } = item;
      log(`开始构建 ${meta.name}`);
      try {
        run(`pnpm --filter ${meta.name} run build`, { stdio: 'inherit' });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(err.stdout || err.message || err);
        process.exit(1);
      }

      if (item.key === 'mcp') {
        log('校验 @yss-ui/mcp 构建索引契约');
        validateMcpIndex();
      }
    }

    // 阶段 2：全量 pnpm pack（自动展开 workspace:^）+ 发布前本地 tarball 契约校验 + SHA-512 摘要计算
    const componentsPlanItem = releasePlan.find(item => item.key === 'components');
    const summaryStub = releasePlan.map(item => ({ name: item.meta.name, newVersion: item.newVersion }));
    const mcpNeedsComponentsFallback = releasePlan.some(item => item.key === 'mcp') && !componentsPlanItem;
    const fallbackComponentsVersion = mcpNeedsComponentsFallback
      ? await readRegistryVersion({ name: '@yss-ui/components', registry: publishRegistry })
      : null;
    const expectedComponentsVersion = resolveExpectedComponentsVersion(summaryStub, fallbackComponentsVersion);

    for (const item of releasePlan) {
      const { key, meta, newVersion } = item;
      const pkgPackDir = path.join(stagingRoot, key);
      fs.mkdirSync(pkgPackDir, { recursive: true });
      log(`打包并发布前校验 ${meta.name}@${newVersion}`);

      const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
      execFileSync(pnpmCmd, ['pack', '--pack-destination', pkgPackDir], {
        cwd: path.resolve(meta.dir),
        stdio: 'inherit',
        env: key === 'mcp' ? { ...process.env, YSS_MCP_PREBUILT: '1' } : process.env,
      });

      const tarballs = fs.readdirSync(pkgPackDir).filter(file => file.endsWith('.tgz'));
      if (tarballs.length !== 1) {
        throw new Error(`${meta.name}@${newVersion} 未生成唯一 tarball：${tarballs.join(', ') || '无'}`);
      }
      const tarballPath = path.join(pkgPackDir, tarballs[0]);

      const verified = verifyLocalTarballManifest({
        tarballPath,
        expectedName: meta.name,
        expectedVersion: newVersion,
        tempParent: stagingRoot,
      });

      if (key === 'mcp') {
        verifyLocalMcpTarball({
          tarballPath,
          mcpVersion: newVersion,
          expectedComponentsVersion,
          tempParent: stagingRoot,
        });
        log(`✅ 发布前本地 MCP tarball 契约校验通过 (components@${expectedComponentsVersion})`);
      }

      stagedArtifacts.push({
        item,
        tarballPath,
        integrity: verified.integrity,
        shasum: verified.shasum,
      });
    }

    // 阶段 3：全部构建与预检通过后，统一发布已校验的精确 tarball（OIDC Trusted Publishing 原生支持，且零二次 prepack）
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    for (const artifact of stagedArtifacts) {
      const { item, tarballPath, integrity, shasum } = artifact;
      const { meta, oldVersion, newVersion } = item;
      log(`发布 ${meta.name}@${newVersion} 至 ${publishRegistry} (${integrity.slice(0, 24)}…)`);
      const publishArgs = ['publish', tarballPath, `--registry=${publishRegistry}`];
      if (item.pkg?.publishConfig?.access === 'public') {
        publishArgs.push('--access=public');
      }
      try {
        execFileSync(npmCmd, publishArgs, {
          cwd: path.resolve(meta.dir),
          stdio: 'inherit',
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(err.stdout || err.message || err);
        process.exit(1);
      }

      releaseSummaryEntries.push({
        name: meta.name,
        oldVersion,
        newVersion,
        integrity,
        shasum,
      });

      if (item.key === 'mcp') {
        const hash = persistMcpIndexHash();
        if (hash) log(`已写入 mcp 索引哈希 ${hash.slice(0, 12)}…`);
      }
    }
  } finally {
    fs.rmSync(stagingRoot, { recursive: true, force: true });
  }

  log('发布流程完成');
  // 将本次发布摘要（含每包 SHA-512 integrity）写入文件，供 CI 提交、后置校验与通知使用
  saveReleaseSummary(releaseSummaryEntries, { overrideReason, packages: gateSummaries });
  try {
    generateHomeReleases();
  } catch (_) {
    // ignore home release generation error
  }
}

main().catch(e => {
  // eslint-disable-next-line no-console
  console.error(e && e.message ? e.message : e);
  process.exit(1);
});
