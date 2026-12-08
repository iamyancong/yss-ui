#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_REGISTRY = 'https://registry.npmjs.org/';
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_INITIAL_DELAY_MS = 5_000;
const DEFAULT_TARBALL_GRACE_MS = 15_000;
const DEFAULT_METADATA_BACKOFF_MS = [5_000, 10_000, 15_000, 20_000, 30_000];
const DEFAULT_TARBALL_BACKOFF_MS = [15_000, 30_000, 45_000, 60_000];
const DEFAULT_METADATA_MAX_WAIT_MS = 300_000;
const DEFAULT_TARBALL_MAX_WAIT_MS = 420_000;
const DEFAULT_RETRIES = 16;
const DEFAULT_DELAY_MS = 15_000;
const MCP_PACKAGE_NAME = '@yss-ui/mcp';
const COMPONENTS_PACKAGE_NAME = '@yss-ui/components';

/**
 * 标准化 Registry 地址，确保以 `/` 结尾。
 *
 * @param {string} registry Registry URL
 * @returns {string} 标准化后的 URL
 */
export const normalizeRegistry = registry =>
  `${String(registry || DEFAULT_REGISTRY)
    .trim()
    .replace(/\/+$/, '')}/`;

/**
 * 默认等待辅助函数。
 *
 * @param {number} ms 等待毫秒数
 * @returns {Promise<void>}
 */
const defaultSleep = ms => (ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve());

/**
 * 使用系统原生 `tar -xzf` 解压 tarball，保持脚本零第三方依赖，支持 CI 免 `pnpm install` 直接运行。
 *
 * @param {string} tarballPath tarball 绝对路径
 * @param {string} extractDirectory 解压目标目录
 * @returns {void}
 */
export const extractTarballFile = (tarballPath, extractDirectory) => {
  fs.mkdirSync(extractDirectory, { recursive: true });
  execFileSync('tar', ['-xzf', tarballPath, '-C', extractDirectory], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
};

/**
 * 计算本地 tarball 的密码学完整性摘要（SHA-512 SRI 与 SHA-1 shasum）。
 *
 * @param {string} tarballPath tarball 路径
 * @returns {{ integrity: string, shasum: string, bytes: number }} 完整性信息
 */
export const computeTarballIntegrity = tarballPath => {
  const buffer = fs.readFileSync(tarballPath);
  const sha512 = crypto.createHash('sha512').update(buffer).digest('base64');
  const shasum = crypto.createHash('sha1').update(buffer).digest('hex');
  return {
    integrity: `sha512-${sha512}`,
    shasum,
    bytes: buffer.length,
  };
};

/**
 * 校验任意本地打包生成的 `.tgz` 清单：包名、版本及依赖中无残留 `workspace:` 协议。
 *
 * @param {{
 *   tarballPath: string,
 *   expectedName: string,
 *   expectedVersion: string,
 *   tempParent?: string
 * }} input 校验参数
 * @returns {{ manifest: object, integrity: string, shasum: string, bytes: number }} 校验结果
 */
export const verifyLocalTarballManifest = ({
  tarballPath,
  expectedName,
  expectedVersion,
  tempParent = os.tmpdir(),
}) => {
  const tempRoot = fs.mkdtempSync(path.join(tempParent, 'yss-local-tarball-'));
  try {
    extractTarballFile(tarballPath, tempRoot);
    const packageRoot = path.join(tempRoot, 'package');
    const manifestPath = path.join(packageRoot, 'package.json');
    assert.ok(fs.existsSync(manifestPath), `${expectedName} tarball 缺少 package.json`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.name, expectedName, `tarball 包名不正确：期望 ${expectedName}，实际 ${manifest.name}`);
    assert.equal(
      manifest.version,
      expectedVersion,
      `${expectedName} tarball 版本不正确：期望 ${expectedVersion}，实际 ${manifest.version}`
    );
    for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [depName, depVersion] of Object.entries(manifest[section] ?? {})) {
        assert.ok(
          !String(depVersion).startsWith('workspace:'),
          `${expectedName}@${expectedVersion} tarball 的 ${section}.${depName} 仍残留 workspace 协议：${depVersion}`
        );
      }
    }
    const digest = computeTarballIntegrity(tarballPath);
    return { manifest, ...digest };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
};

/**
 * 发布前对本地打包的 `@yss-ui/mcp` `.tgz` 执行完整契约与完整性校验。
 * 在任何字节上传到 npm 之前拦截索引漂移或缺失，零网络开销。
 *
 * @param {{
 *   tarballPath: string,
 *   mcpVersion: string,
 *   expectedComponentsVersion: string,
 *   tempParent?: string
 * }} input 校验参数
 * @returns {{ mcpVersion: string, expectedComponentsVersion: string, integrity: string, shasum: string, bytes: number }}
 */
export const verifyLocalMcpTarball = ({
  tarballPath,
  mcpVersion,
  expectedComponentsVersion,
  tempParent = os.tmpdir(),
}) => {
  const tempRoot = fs.mkdtempSync(path.join(tempParent, 'yss-local-mcp-'));
  try {
    extractTarballFile(tarballPath, tempRoot);
    const packageRoot = path.join(tempRoot, 'package');
    const manifestPath = path.join(packageRoot, 'package.json');
    const indexPath = path.join(packageRoot, 'data/index.json');
    assert.ok(fs.existsSync(manifestPath), 'MCP tarball 缺少 package.json');
    assert.ok(fs.existsSync(indexPath), 'MCP tarball 缺少 data/index.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    assertPublishedMcpContract({ manifest, index, mcpVersion, expectedComponentsVersion });
    const digest = computeTarballIntegrity(tarballPath);
    return { mcpVersion, expectedComponentsVersion, ...digest };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
};

/**
 * 读取 CI 发版摘要，避免从工作区版本推断本批次目标版本。
 *
 * @param {string} summaryPath 发版摘要路径
 * @returns {Array<{name: string, oldVersion?: string, newVersion: string, integrity?: string, shasum?: string}>} 发版包列表
 */
export const readReleaseSummary = summaryPath => {
  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  if (!Array.isArray(summary.packages) || summary.packages.length === 0) {
    throw new Error(`发版摘要为空或格式错误：${summaryPath}`);
  }
  for (const item of summary.packages) {
    if (!item || typeof item.name !== 'string' || typeof item.newVersion !== 'string' || !item.newVersion) {
      throw new Error(`发版摘要包含无效包条目：${summaryPath}`);
    }
  }
  return summary.packages;
};

/**
 * 根据本批次摘要解析 components 目标版本；MCP-only 修复时由调用方传入当前 registry 版本。
 *
 * @param {Array<{name: string, newVersion: string}>} packages 发版包列表
 * @param {string} fallbackVersion 没有 components 发版时的 registry 当前版本
 * @returns {string} 应写入 MCP 索引的 components 版本
 */
export const resolveExpectedComponentsVersion = (packages, fallbackVersion) => {
  const components = packages.find(item => item.name === COMPONENTS_PACKAGE_NAME);
  return components?.newVersion || fallbackVersion;
};

/**
 * 校验解包后的 MCP 发布内容。
 *
 * @param {{ manifest: object, index: object, mcpVersion: string, expectedComponentsVersion: string }} input 发布内容
 * @returns {void}
 */
export const assertPublishedMcpContract = ({ manifest, index, mcpVersion, expectedComponentsVersion }) => {
  assert.equal(manifest.name, MCP_PACKAGE_NAME, 'MCP tarball 包名不正确');
  assert.equal(manifest.version, mcpVersion, 'MCP tarball 版本不正确');
  assert.equal(index.componentsVersion, expectedComponentsVersion, 'MCP 索引顶层 componentsVersion 未对齐发布目标');

  const contract = index.consumptionContract;
  assert.ok(contract && typeof contract === 'object', 'MCP tarball 缺少 consumptionContract');
  assert.equal(
    contract.componentsVersion,
    expectedComponentsVersion,
    'MCP consumptionContract.componentsVersion 未对齐发布目标'
  );
  assert.ok(contract.plugin?.vitePeer, 'MCP consumptionContract 缺少 plugin.vitePeer');
  assert.equal(
    contract.plugin.vitePeer,
    contract.peerDependencies?.vite,
    'MCP plugin.vitePeer 与顶层 peerDependencies.vite 不一致'
  );
};

/**
 * 判断 HTTP 状态码是否属于可重试的传播/临时故障。
 *
 * @param {number} status HTTP 状态码
 * @returns {boolean} 是否可重试
 */
export const isRetryableRegistryStatus = status =>
  status === 404 || status === 408 || status === 425 || status === 429 || status >= 500;

/**
 * 构造精确版本元数据请求 URL（`GET /<encoded-pkg>/<version>`）。
 * 实测 npmjs.org Cloudflare 对此端点返回 `cf-cache-status: DYNAMIC`，可完全穿透 300s packument 边缘缓存。
 *
 * @param {{ name: string, version: string, registry?: string }} input 请求参数
 * @returns {string} 精确版本元数据 URL
 */
export const buildExactVersionUrl = ({ name, version, registry = DEFAULT_REGISTRY }) =>
  new URL(`${encodeURIComponent(name)}/${encodeURIComponent(version)}`, normalizeRegistry(registry)).toString();

/**
 * 通过原生 fetch 读取精确版本元数据，不触发 npm 本地 `~/.npm/_cacache` 缓存。
 *
 * @param {{
 *   name: string,
 *   version: string,
 *   registry?: string,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number
 * }} input 查询参数
 * @returns {Promise<{ ok: boolean, status: number, url: string, metadata: object | null, cacheStatus: string | null, age: string | null }>}
 */
export const fetchExactVersionMetadata = async ({
  name,
  version,
  registry = DEFAULT_REGISTRY,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
}) => {
  const url = buildExactVersionUrl({ name, version, registry });
  const response = await fetchImpl(url, {
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
      'User-Agent': 'yss-ui-release-verifier',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const cacheStatus = response.headers?.get?.('cf-cache-status') || null;
  const age = response.headers?.get?.('age') || null;
  if (!response.ok) {
    await response.body?.cancel?.();
    return { ok: false, status: response.status, url, metadata: null, cacheStatus, age };
  }
  const metadata = await response.json();
  return { ok: true, status: response.status, url, metadata, cacheStatus, age };
};

/**
 * 查询包在 registry 上的 latest 版本，用于 MCP-only 发布时的目标版本回退。
 * 优先走精确 dist-tag 端点 `GET /<pkg>/latest`（无本地 npm 缓存污染）。
 *
 * @param {{ name: string, registry?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} input 查询参数
 * @returns {Promise<string>} latest 版本号
 */
export const readRegistryVersion = async ({
  name,
  registry = DEFAULT_REGISTRY,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
}) => {
  const result = await fetchExactVersionMetadata({
    name,
    version: 'latest',
    registry,
    fetchImpl,
    timeoutMs,
  });
  if (!result.ok || !result.metadata?.version) {
    throw new Error(`查询 ${name}@latest 失败（HTTP ${result.status}）：${result.url}`);
  }
  return String(result.metadata.version).trim();
};

/**
 * 等待并验证精确版本元数据已在 registry 可见，并在提供 `expectedIntegrity` 时强校验 SHA-512 一致性。
 *
 * @param {{
 *   name: string,
 *   version: string,
 *   expectedIntegrity?: string,
 *   registry?: string,
 *   initialDelayMs?: number,
 *   backoffScheduleMs?: number[],
 *   maxWaitMs?: number,
 *   timeoutMs?: number,
 *   fetchImpl?: typeof fetch,
 *   sleep?: (ms: number) => Promise<void>,
 *   log?: (msg: string) => void
 * }} input 等待参数
 * @returns {Promise<{ name: string, version: string, metadata: object, attempts: number, cacheStatus: string | null }>}
 */
export const waitForExactVersionMetadata = async ({
  name,
  version,
  expectedIntegrity,
  registry = DEFAULT_REGISTRY,
  initialDelayMs = DEFAULT_INITIAL_DELAY_MS,
  backoffScheduleMs = DEFAULT_METADATA_BACKOFF_MS,
  maxWaitMs = DEFAULT_METADATA_MAX_WAIT_MS,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  // eslint-disable-next-line no-console
  log = msg => console.warn(msg),
}) => {
  const startMs = Date.now();
  if (initialDelayMs > 0) {
    await sleep(initialDelayMs);
  }

  let attempt = 0;
  let lastError = '未知错误';
  while (true) {
    attempt += 1;
    try {
      const res = await fetchExactVersionMetadata({ name, version, registry, fetchImpl, timeoutMs });
      if (res.ok && res.metadata) {
        assert.equal(res.metadata.name, name, `registry 元数据包名不匹配：${res.metadata.name}`);
        assert.equal(res.metadata.version, version, `registry 元数据版本不匹配：${res.metadata.version}`);
        if (expectedIntegrity) {
          assert.equal(
            res.metadata.dist?.integrity,
            expectedIntegrity,
            `${name}@${version} registry dist.integrity 与本地发布前 tarball SHA-512 不一致（期望 ${expectedIntegrity}，实际 ${res.metadata.dist?.integrity || '缺失'}）`
          );
        }
        return { name, version, metadata: res.metadata, attempts: attempt, cacheStatus: res.cacheStatus };
      }

      const headerInfo = [res.cacheStatus ? `cf-cache=${res.cacheStatus}` : '', res.age ? `age=${res.age}s` : '']
        .filter(Boolean)
        .join(', ');
      lastError = `HTTP ${res.status}${headerInfo ? ` (${headerInfo})` : ''} - ${res.url}`;
      if (!isRetryableRegistryStatus(res.status)) {
        throw new Error(`${name}@${version} 精确版本元数据查询遇到不可重试错误：${lastError}`);
      }
    } catch (error) {
      if (error instanceof assert.AssertionError || /不可重试错误/.test(error?.message || '')) {
        throw error;
      }
      lastError = error instanceof Error ? error.message : String(error);
    }

    const elapsedMs = Date.now() - startMs;
    const waitMs = backoffScheduleMs[Math.min(attempt - 1, backoffScheduleMs.length - 1)] ?? DEFAULT_DELAY_MS;
    if (elapsedMs + waitMs > maxWaitMs) {
      throw new Error(
        `registry 元数据验证超时：${name}@${version} 在 ${attempt} 次尝试（${Math.round(elapsedMs / 1000)}s）后仍不可见：${lastError}`
      );
    }
    log(
      `[published-release][WAIT_METADATA] 第 ${attempt} 次查询 ${name}@${version} 尚未就绪（${lastError}），${Math.round(
        waitMs / 1000
      )}s 后重试...`
    );
    await sleep(waitMs);
  }
};

/**
 * 通过原生 fetch 下载 tarball，并可选校验 SHA-512 完整性，全程不触发 npm 缓存。
 *
 * @param {{
 *   tarballUrl: string,
 *   destinationPath: string,
 *   expectedIntegrity?: string,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number
 * }} input 下载参数
 * @returns {Promise<{ ok: boolean, status: number, path?: string, integrity?: string, cacheStatus: string | null, age: string | null }>}
 */
export const downloadRegistryTarball = async ({
  tarballUrl,
  destinationPath,
  expectedIntegrity,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
}) => {
  const response = await fetchImpl(tarballUrl, {
    headers: {
      'Cache-Control': 'no-cache',
      'User-Agent': 'yss-ui-release-verifier',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const cacheStatus = response.headers?.get?.('cf-cache-status') || null;
  const age = response.headers?.get?.('age') || null;
  if (!response.ok) {
    await response.body?.cancel?.();
    return { ok: false, status: response.status, cacheStatus, age };
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  fs.writeFileSync(destinationPath, buffer);
  const { integrity } = computeTarballIntegrity(destinationPath);
  if (expectedIntegrity) {
    assert.equal(
      integrity,
      expectedIntegrity,
      `下载的 tarball SHA-512 与期望不一致（期望 ${expectedIntegrity}，实际 ${integrity}）`
    );
  }
  return { ok: true, status: response.status, path: destinationPath, integrity, cacheStatus, age };
};

/**
 * 清理一次验证目录中可能由失败尝试留下的 tarball。
 *
 * @param {string} directory 临时打包目录
 * @returns {void}
 */
const clearTarballs = directory => {
  for (const file of fs.readdirSync(directory).filter(item => item.endsWith('.tgz'))) {
    fs.rmSync(path.join(directory, file), { force: true });
  }
};

/**
 * 保留的历史兼容导出：仅在外部调用方显式指定时使用隔离缓存的 `npm pack`。
 *
 * @param {{ name: string, version: string, registry: string, destination: string }} input 打包参数
 * @returns {string} tarball 路径
 */
export const packRegistryPackage = ({ name, version, registry, destination }) => {
  const isolatedCache = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-npm-pack-cache-'));
  try {
    execFileSync(
      'npm',
      [
        'pack',
        `${name}@${version}`,
        '--registry',
        registry,
        '--pack-destination',
        destination,
        '--prefer-online',
        '--cache',
        isolatedCache,
      ],
      {
        cwd: ROOT_DIR,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    const tarballs = fs.readdirSync(destination).filter(file => file.endsWith('.tgz'));
    if (tarballs.length !== 1) {
      throw new Error(`${name}@${version} 未生成唯一 registry tarball：${tarballs.join(', ') || '无'}`);
    }
    return path.join(destination, tarballs[0]);
  } finally {
    fs.rmSync(isolatedCache, { recursive: true, force: true });
  }
};

/**
 * 等待 registry 传播并验证已发布 MCP tarball。
 *
 * 默认执行双阶段零缓存污染引擎：
 * 1. Phase 1（`WAIT_METADATA`）：查精确版本端点 `GET /@yss-ui%2fmcp/<version>`（`cf-cache-status: DYNAMIC`），
 *    彻底穿透 Cloudflare 300s packument 缓存，并强校验 `dist.integrity` SHA-512；
 * 2. Phase 2（`WAIT_TARBALL_CDN`）：元数据出现后先等待 `tarballGraceMs`（默认 15s）宽限期，
 *    避免抢跑请求触发 Cloudflare 300s 404 负缓存，随后原生 `fetch` 下载 `.tgz` 校验 SHA-512 与解包契约。
 *
 * 若调用方显式传入自定义 `pack`（如单元测试注入），则走自定义 `pack` 重试路径以保持向后兼容。
 *
 * @param {{
 *   mcpVersion: string,
 *   expectedComponentsVersion: string,
 *   expectedIntegrity?: string,
 *   registry?: string,
 *   retries?: number,
 *   delayMs?: number,
 *   initialDelayMs?: number,
 *   tarballGraceMs?: number,
 *   metadataBackoffMs?: number[],
 *   tarballBackoffMs?: number[],
 *   maxWaitMs?: number,
 *   timeoutMs?: number,
 *   tempParent?: string,
 *   pack?: typeof packRegistryPackage,
 *   fetchImpl?: typeof fetch,
 *   sleep?: (ms: number) => Promise<void>,
 *   log?: (msg: string) => void
 * }} input 验证参数
 * @returns {Promise<{mcpVersion: string, expectedComponentsVersion: string, tarball: string, integrity?: string, metadataAttempts?: number, tarballAttempts?: number}>} 验证结果
 */
export const verifyPublishedMcpTarball = async ({
  mcpVersion,
  expectedComponentsVersion,
  expectedIntegrity,
  registry = DEFAULT_REGISTRY,
  retries = DEFAULT_RETRIES,
  delayMs = DEFAULT_DELAY_MS,
  initialDelayMs = DEFAULT_INITIAL_DELAY_MS,
  tarballGraceMs = DEFAULT_TARBALL_GRACE_MS,
  metadataBackoffMs = DEFAULT_METADATA_BACKOFF_MS,
  tarballBackoffMs = DEFAULT_TARBALL_BACKOFF_MS,
  maxWaitMs = DEFAULT_TARBALL_MAX_WAIT_MS,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  tempParent = os.tmpdir(),
  pack,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  // eslint-disable-next-line no-console
  log = msg => console.warn(msg),
}) => {
  const tempRoot = fs.mkdtempSync(path.join(tempParent, 'yss-published-mcp-'));
  const packDirectory = path.join(tempRoot, 'pack');
  const extractDirectory = path.join(tempRoot, 'extract');
  fs.mkdirSync(packDirectory, { recursive: true });
  fs.mkdirSync(extractDirectory, { recursive: true });

  try {
    let tarball;
    let resolvedIntegrity = expectedIntegrity;
    let metadataAttempts = 0;
    let tarballAttempts = 0;

    if (typeof pack === 'function') {
      let lastError;
      const attemptCount = Number.isInteger(retries) ? Math.max(1, retries) : DEFAULT_RETRIES;
      const waitMs = Number.isFinite(delayMs) ? Math.max(0, delayMs) : DEFAULT_DELAY_MS;
      for (let attempt = 0; attempt < attemptCount; attempt += 1) {
        tarballAttempts = attempt + 1;
        try {
          clearTarballs(packDirectory);
          tarball = pack({
            name: MCP_PACKAGE_NAME,
            version: mcpVersion,
            registry,
            destination: packDirectory,
          });
          break;
        } catch (error) {
          lastError = error;
          if (attempt + 1 < attemptCount) {
            log(
              `[published-release] 第 ${attempt + 1}/${attemptCount} 次拉取 ${MCP_PACKAGE_NAME}@${mcpVersion} 失败（${
                error?.message || error
              }），等待 ${Math.round(waitMs / 1000)} 秒后重试...`
            );
            await sleep(waitMs);
          }
        }
      }
      if (!tarball) {
        throw new Error(
          `registry tarball 验证失败：${MCP_PACKAGE_NAME}@${mcpVersion} 在 ${attemptCount} 次尝试后仍不可用：${
            lastError?.message || '未知错误'
          }`
        );
      }
    } else {
      // Phase 1: 穿透 Cloudflare 300s 缓存验证精确版本元数据与 dist.integrity
      const metaResult = await waitForExactVersionMetadata({
        name: MCP_PACKAGE_NAME,
        version: mcpVersion,
        expectedIntegrity,
        registry,
        initialDelayMs,
        backoffScheduleMs: metadataBackoffMs,
        maxWaitMs: Math.min(maxWaitMs, DEFAULT_METADATA_MAX_WAIT_MS),
        timeoutMs,
        fetchImpl,
        sleep,
        log,
      });
      metadataAttempts = metaResult.attempts;
      const tarballUrl = metaResult.metadata.dist?.tarball;
      assert.ok(tarballUrl, `${MCP_PACKAGE_NAME}@${mcpVersion} registry 元数据缺少 dist.tarball`);
      resolvedIntegrity = expectedIntegrity || metaResult.metadata.dist?.integrity;

      // Phase 2: 主动宽限期，避开 packument 写入与 tarball 对象存储同步空窗，防止踩出 Cloudflare 300s 404 负缓存
      if (tarballGraceMs > 0) {
        await sleep(tarballGraceMs);
      }

      const startMs = Date.now();
      const targetTarballPath = path.join(packDirectory, `mcp-${mcpVersion}.tgz`);
      let lastError = '未知错误';
      while (true) {
        tarballAttempts += 1;
        try {
          clearTarballs(packDirectory);
          const dl = await downloadRegistryTarball({
            tarballUrl,
            destinationPath: targetTarballPath,
            expectedIntegrity: resolvedIntegrity,
            fetchImpl,
            timeoutMs,
          });
          if (dl.ok && dl.path) {
            tarball = dl.path;
            resolvedIntegrity = dl.integrity;
            break;
          }
          const headerInfo = [dl.cacheStatus ? `cf-cache=${dl.cacheStatus}` : '', dl.age ? `age=${dl.age}s` : '']
            .filter(Boolean)
            .join(', ');
          lastError = `HTTP ${dl.status}${headerInfo ? ` (${headerInfo})` : ''} - ${tarballUrl}`;
          if (!isRetryableRegistryStatus(dl.status)) {
            throw new Error(`下载 ${MCP_PACKAGE_NAME}@${mcpVersion} tarball 遇到不可重试错误：${lastError}`);
          }
        } catch (error) {
          if (error instanceof assert.AssertionError || /不可重试错误/.test(error?.message || '')) {
            throw error;
          }
          lastError = error instanceof Error ? error.message : String(error);
        }

        const elapsedMs = Date.now() - startMs;
        const waitMs = tarballBackoffMs[Math.min(tarballAttempts - 1, tarballBackoffMs.length - 1)] ?? DEFAULT_DELAY_MS;
        if (elapsedMs + waitMs > maxWaitMs) {
          throw new Error(
            `registry tarball 验证失败：${MCP_PACKAGE_NAME}@${mcpVersion} 在 ${tarballAttempts} 次尝试（${Math.round(
              elapsedMs / 1000
            )}s）后仍不可用：${lastError}`
          );
        }
        log(
          `[published-release][WAIT_TARBALL_CDN] 第 ${tarballAttempts} 次下载 ${MCP_PACKAGE_NAME}@${mcpVersion} 尚未就绪（${lastError}），${Math.round(
            waitMs / 1000
          )}s 后重试...`
        );
        await sleep(waitMs);
      }
    }

    extractTarballFile(tarball, extractDirectory);
    const packageRoot = path.join(extractDirectory, 'package');
    const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
    const index = JSON.parse(fs.readFileSync(path.join(packageRoot, 'data/index.json'), 'utf8'));
    assertPublishedMcpContract({ manifest, index, mcpVersion, expectedComponentsVersion });
    return {
      mcpVersion,
      expectedComponentsVersion,
      tarball,
      integrity: resolvedIntegrity,
      metadataAttempts,
      tarballAttempts,
    };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
};

/**
 * 根据发版摘要验证刚发布的包（支持 MCP 全量契约验证及可选的全批次精确版本元数据 + SHA-512 并发验证）。
 *
 * @param {{
 *   summaryPath?: string,
 *   registry?: string,
 *   retries?: number,
 *   delayMs?: number,
 *   initialDelayMs?: number,
 *   tarballGraceMs?: number,
 *   maxWaitMs?: number,
 *   verifyAllPackages?: boolean,
 *   fetchImpl?: typeof fetch,
 *   sleep?: (ms: number) => Promise<void>,
 *   log?: (msg: string) => void
 * }} [options] 验证配置
 * @returns {Promise<object>} 验证结果
 */
export const verifyPublishedRelease = async ({
  summaryPath = path.join(ROOT_DIR, 'scripts/.release-summary.json'),
  registry = DEFAULT_REGISTRY,
  retries = DEFAULT_RETRIES,
  delayMs = DEFAULT_DELAY_MS,
  initialDelayMs = DEFAULT_INITIAL_DELAY_MS,
  tarballGraceMs = DEFAULT_TARBALL_GRACE_MS,
  maxWaitMs = DEFAULT_TARBALL_MAX_WAIT_MS,
  verifyAllPackages = false,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  log,
} = {}) => {
  if (!fs.existsSync(summaryPath)) {
    return { skipped: true, reason: `未找到发版摘要：${summaryPath}` };
  }
  const packages = readReleaseSummary(summaryPath);
  const mcp = packages.find(item => item.name === MCP_PACKAGE_NAME);
  const components = packages.find(item => item.name === COMPONENTS_PACKAGE_NAME);
  if (!mcp?.newVersion && components?.newVersion) {
    throw new Error(
      `本批次发布了 ${COMPONENTS_PACKAGE_NAME}@${components.newVersion} 但未发布 ${MCP_PACKAGE_NAME}；MCP 索引会落后，拒绝放行`
    );
  }

  const verifiedPackages = [];
  if (verifyAllPackages) {
    const nonMcpPackages = packages.filter(item => item.name !== MCP_PACKAGE_NAME);
    const nonMcpResults = await Promise.all(
      nonMcpPackages.map(item =>
        waitForExactVersionMetadata({
          name: item.name,
          version: item.newVersion,
          expectedIntegrity: item.integrity,
          registry,
          initialDelayMs,
          maxWaitMs: Math.min(maxWaitMs, DEFAULT_METADATA_MAX_WAIT_MS),
          fetchImpl,
          sleep,
          log,
        })
      )
    );
    for (const res of nonMcpResults) {
      verifiedPackages.push({
        name: res.name,
        version: res.version,
        integrity: res.metadata.dist?.integrity,
        attempts: res.attempts,
      });
    }
  }

  if (!mcp?.newVersion) {
    if (verifyAllPackages) {
      return {
        skipped: false,
        mcpVerified: false,
        verifiedPackages,
      };
    }
    return { skipped: true, reason: `本批次未发布 ${MCP_PACKAGE_NAME}` };
  }

  const componentsTarget = components?.newVersion;
  const currentComponentsVersion = componentsTarget
    ? null
    : await readRegistryVersion({ name: COMPONENTS_PACKAGE_NAME, registry, fetchImpl });
  const expectedComponentsVersion = resolveExpectedComponentsVersion(packages, currentComponentsVersion);
  const mcpResult = await verifyPublishedMcpTarball({
    mcpVersion: mcp.newVersion,
    expectedComponentsVersion,
    expectedIntegrity: mcp.integrity,
    registry,
    retries,
    delayMs,
    initialDelayMs,
    tarballGraceMs,
    maxWaitMs,
    fetchImpl,
    sleep,
    log,
  });

  verifiedPackages.push({
    name: MCP_PACKAGE_NAME,
    version: mcp.newVersion,
    integrity: mcpResult.integrity,
    attempts: mcpResult.metadataAttempts,
  });

  return {
    ...mcpResult,
    mcpVerified: true,
    verifiedPackages,
  };
};

/**
 * 解析 CLI 命令行参数。
 *
 * @param {string[]} argv process.argv
 * @returns {Record<string, any>} 解析后的参数对象
 */
export const parseArgs = argv => {
  const options = {};
  for (const argument of argv.slice(2)) {
    if (argument.startsWith('--summary=')) options.summaryPath = argument.slice('--summary='.length);
    if (argument.startsWith('--registry=')) options.registry = argument.slice('--registry='.length);
    if (argument.startsWith('--retries=')) options.retries = parseInt(argument.slice('--retries='.length), 10);
    if (argument.startsWith('--delay-ms=')) options.delayMs = parseInt(argument.slice('--delay-ms='.length), 10);
    if (argument.startsWith('--initial-delay-ms=')) {
      options.initialDelayMs = parseInt(argument.slice('--initial-delay-ms='.length), 10);
    }
    if (argument.startsWith('--tarball-grace-ms=')) {
      options.tarballGraceMs = parseInt(argument.slice('--tarball-grace-ms='.length), 10);
    }
    if (argument.startsWith('--max-wait-ms=')) {
      options.maxWaitMs = parseInt(argument.slice('--max-wait-ms='.length), 10);
    }
    if (argument === '--verify-all') options.verifyAllPackages = true;
  }
  return options;
};

const isMain =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
    path.resolve(process.argv[1]) ===
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../verify-published-release.mjs'));
if (isMain) {
  verifyPublishedRelease(parseArgs(process.argv))
    .then(result => {
      if (result.skipped) {
        // eslint-disable-next-line no-console
        console.log(`[published-release] SKIP ${result.reason}`);
        return;
      }
      if (result.mcpVerified) {
        // eslint-disable-next-line no-console
        console.log(
          `[published-release] OK ${MCP_PACKAGE_NAME}@${result.mcpVersion} -> components@${result.expectedComponentsVersion}`
        );
      }
      if (Array.isArray(result.verifiedPackages) && result.verifiedPackages.length > 0) {
        for (const pkg of result.verifiedPackages) {
          // eslint-disable-next-line no-console
          console.log(`[published-release] VERIFIED ${pkg.name}@${pkg.version} (${pkg.integrity || 'no-integrity'})`);
        }
      }
    })
    .catch(error => {
      // eslint-disable-next-line no-console
      console.error(`[published-release] ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    });
}
