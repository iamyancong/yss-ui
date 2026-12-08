import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertPublishedMcpContract,
  buildExactVersionUrl,
  computeTarballIntegrity,
  readReleaseSummary,
  resolveExpectedComponentsVersion,
  verifyLocalMcpTarball,
  verifyLocalTarballManifest,
  verifyPublishedMcpTarball,
  verifyPublishedRelease,
  waitForExactVersionMetadata,
} from './verify-published-release.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const createIndex = (componentsVersion = '1.7.1') => ({
  componentsVersion,
  consumptionContract: {
    componentsVersion,
    plugin: { vitePeer: '^5.4.10 || ^6.0.0' },
    peerDependencies: { vite: '^5.4.10 || ^6.0.0' },
  },
});

const createMockMcpTarball = ({
  tempRoot,
  mcpVersion = '0.3.2',
  componentsVersion = '1.7.1',
  dependencies = { '@modelcontextprotocol/sdk': '^1.32.0' },
}) => {
  const sourceRoot = path.join(tempRoot, 'source/package');
  const packRoot = path.join(tempRoot, 'pack');
  fs.mkdirSync(path.join(sourceRoot, 'data'), { recursive: true });
  fs.mkdirSync(packRoot, { recursive: true });
  fs.writeFileSync(
    path.join(sourceRoot, 'package.json'),
    JSON.stringify({ name: '@yss-ui/mcp', version: mcpVersion, dependencies })
  );
  fs.writeFileSync(path.join(sourceRoot, 'data/index.json'), JSON.stringify(createIndex(componentsVersion)));
  const tgzPath = path.join(packRoot, `mcp-${mcpVersion}.tgz`);
  execFileSync('tar', ['-czf', tgzPath, '-C', path.dirname(sourceRoot), 'package']);
  return tgzPath;
};

test('以本批 components 目标版本优先于 fallback', () => {
  assert.equal(
    resolveExpectedComponentsVersion(
      [
        { name: '@yss-ui/mcp', newVersion: '0.3.2' },
        { name: '@yss-ui/components', newVersion: '1.7.2' },
      ],
      '1.7.1'
    ),
    '1.7.2'
  );
  assert.equal(resolveExpectedComponentsVersion([{ name: '@yss-ui/mcp', newVersion: '0.3.2' }], '1.7.1'), '1.7.1');
});

test('发布 MCP tarball 的索引版本与 peer 契约一致时通过', () => {
  assert.doesNotThrow(() =>
    assertPublishedMcpContract({
      manifest: { name: '@yss-ui/mcp', version: '0.3.2' },
      index: createIndex(),
      mcpVersion: '0.3.2',
      expectedComponentsVersion: '1.7.1',
    })
  );
});

test('发布 MCP tarball 的索引版本漂移时失败', () => {
  assert.throws(
    () =>
      assertPublishedMcpContract({
        manifest: { name: '@yss-ui/mcp', version: '0.3.2' },
        index: createIndex('1.7.0'),
        mcpVersion: '0.3.2',
        expectedComponentsVersion: '1.7.1',
      }),
    /componentsVersion 未对齐发布目标/
  );
});

test('buildExactVersionUrl 构造编码后的精确版本端点（绕过 Cloudflare 300s packument 缓存）', () => {
  assert.equal(
    buildExactVersionUrl({ name: '@yss-ui/mcp', version: '0.16.1', registry: 'https://registry.npmjs.org' }),
    'https://registry.npmjs.org/%40yss-ui%2Fmcp/0.16.1'
  );
});

test('verifyLocalMcpTarball 与 verifyLocalTarballManifest 可在发布前拦截契约与 workspace 协议错误', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-local-verify-test-'));
  try {
    const validTgz = createMockMcpTarball({ tempRoot, mcpVersion: '0.16.2', componentsVersion: '1.13.2' });
    const manifestRes = verifyLocalTarballManifest({
      tarballPath: validTgz,
      expectedName: '@yss-ui/mcp',
      expectedVersion: '0.16.2',
      tempParent: tempRoot,
    });
    assert.match(manifestRes.integrity, /^sha512-/);
    assert.equal(manifestRes.shasum.length, 40);

    const mcpRes = verifyLocalMcpTarball({
      tarballPath: validTgz,
      mcpVersion: '0.16.2',
      expectedComponentsVersion: '1.13.2',
      tempParent: tempRoot,
    });
    assert.equal(mcpRes.integrity, manifestRes.integrity);

    const badRoot = fs.mkdtempSync(path.join(tempRoot, 'bad-ws-'));
    const badWsTgz = createMockMcpTarball({
      tempRoot: badRoot,
      mcpVersion: '0.16.2',
      componentsVersion: '1.13.2',
      dependencies: { '@yss-ui/utils': 'workspace:^' },
    });
    assert.throws(
      () =>
        verifyLocalTarballManifest({
          tarballPath: badWsTgz,
          expectedName: '@yss-ui/mcp',
          expectedVersion: '0.16.2',
          tempParent: tempRoot,
        }),
      /仍残留 workspace 协议/
    );
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('waitForExactVersionMetadata 支持 DYNAMIC 端点短暂 404 重试并强校验 SHA-512 一致性', async () => {
  const sleepCalls = [];
  let calls = 0;
  const mockFetch = async url => {
    calls += 1;
    assert.equal(url, 'https://registry.npmjs.org/%40yss-ui%2Fmcp/0.16.1');
    if (calls === 1) {
      return { ok: false, status: 404, headers: new Headers({ 'cf-cache-status': 'DYNAMIC' }), body: { cancel() {} } };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'cf-cache-status': 'DYNAMIC' }),
      json: async () => ({
        name: '@yss-ui/mcp',
        version: '0.16.1',
        dist: {
          integrity: 'sha512-expectedHash==',
          tarball: 'https://registry.npmjs.org/@yss-ui/mcp/-/mcp-0.16.1.tgz',
        },
      }),
    };
  };

  const res = await waitForExactVersionMetadata({
    name: '@yss-ui/mcp',
    version: '0.16.1',
    expectedIntegrity: 'sha512-expectedHash==',
    initialDelayMs: 5000,
    backoffScheduleMs: [1000, 2000],
    fetchImpl: mockFetch,
    sleep: async ms => sleepCalls.push(ms),
    log: () => {},
  });

  assert.equal(res.attempts, 2);
  assert.equal(res.cacheStatus, 'DYNAMIC');
  assert.deepEqual(sleepCalls, [5000, 1000]);

  // SHA-512 不一致应立即报错不重试
  let mismatchCalls = 0;
  await assert.rejects(async () => {
    await waitForExactVersionMetadata({
      name: '@yss-ui/mcp',
      version: '0.16.1',
      expectedIntegrity: 'sha512-differentHash==',
      initialDelayMs: 0,
      fetchImpl: async () => {
        mismatchCalls += 1;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            name: '@yss-ui/mcp',
            version: '0.16.1',
            dist: { integrity: 'sha512-actualHash==' },
          }),
        };
      },
      sleep: async () => {},
      log: () => {},
    });
  }, /dist\.integrity 与本地发布前 tarball SHA-512 不一致/);
  assert.equal(mismatchCalls, 1);
});

test('verifyPublishedMcpTarball 双阶段原生 fetch 模式：先等元数据、再宽限期防负缓存、再下载并校验 SHA-512 与契约', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-published-fetch-test-'));
  try {
    const tgzPath = createMockMcpTarball({ tempRoot, mcpVersion: '0.16.1', componentsVersion: '1.13.1' });
    const tgzBuffer = fs.readFileSync(tgzPath);
    const { integrity } = computeTarballIntegrity(tgzPath);

    const sleepCalls = [];
    const requestedUrls = [];
    let tgzAttempts = 0;

    const mockFetch = async url => {
      requestedUrls.push(url);
      if (url.endsWith('/0.16.1')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'cf-cache-status': 'DYNAMIC' }),
          json: async () => ({
            name: '@yss-ui/mcp',
            version: '0.16.1',
            dist: {
              integrity,
              tarball: 'https://registry.npmjs.org/@yss-ui/mcp/-/mcp-0.16.1.tgz',
            },
          }),
        };
      }
      if (url.endsWith('.tgz')) {
        tgzAttempts += 1;
        if (tgzAttempts === 1) {
          return {
            ok: false,
            status: 404,
            headers: new Headers({ 'cf-cache-status': 'MISS' }),
            body: { cancel() {} },
          };
        }
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'cf-cache-status': 'HIT' }),
          arrayBuffer: async () =>
            tgzBuffer.buffer.slice(tgzBuffer.byteOffset, tgzBuffer.byteOffset + tgzBuffer.byteLength),
        };
      }
      throw new Error(`unexpected url: ${url}`);
    };

    const result = await verifyPublishedMcpTarball({
      mcpVersion: '0.16.1',
      expectedComponentsVersion: '1.13.1',
      expectedIntegrity: integrity,
      initialDelayMs: 5000,
      tarballGraceMs: 15000,
      tarballBackoffMs: [15000, 30000],
      tempParent: tempRoot,
      fetchImpl: mockFetch,
      sleep: async ms => sleepCalls.push(ms),
      log: () => {},
    });

    assert.equal(result.expectedComponentsVersion, '1.13.1');
    assert.equal(result.integrity, integrity);
    assert.equal(result.metadataAttempts, 1);
    assert.equal(result.tarballAttempts, 2);
    // 顺序：初始等待 5s -> 元数据成功 -> 宽限期 15s -> 第一次 tgz 404 -> 退避 15s -> 第二次成功
    assert.deepEqual(sleepCalls, [5000, 15000, 15000]);
    assert.equal(requestedUrls.length, 3);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('registry tarball 验证在注入自定义 pack 时兼容旧重试契约', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-published-release-test-'));
  try {
    const tgzPath = createMockMcpTarball({ tempRoot, mcpVersion: '0.3.2', componentsVersion: '1.7.1' });

    let attempts = 0;
    const result = await verifyPublishedMcpTarball({
      mcpVersion: '0.3.2',
      expectedComponentsVersion: '1.7.1',
      retries: 2,
      delayMs: 0,
      tempParent: tempRoot,
      pack: ({ destination }) => {
        attempts += 1;
        if (attempts === 1) throw new Error('registry propagation');
        fs.copyFileSync(tgzPath, path.join(destination, 'mcp.tgz'));
        return path.join(destination, 'mcp.tgz');
      },
      log: () => {},
    });
    assert.equal(result.expectedComponentsVersion, '1.7.1');
    assert.equal(attempts, 2);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('verifyPublishedRelease 开启 verifyAllPackages 时并发校验全批次包元数据与 integrity', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-release-verify-all-test-'));
  try {
    const summaryPath = path.join(tempRoot, 'summary.json');
    fs.writeFileSync(
      summaryPath,
      JSON.stringify({
        packages: [
          { name: '@yss-ui/hooks', newVersion: '1.3.1', integrity: 'sha512-hooks==' },
          { name: '@yss-ui/utils', newVersion: '1.1.0', integrity: 'sha512-utils==' },
        ],
      })
    );
    const seen = [];
    const result = await verifyPublishedRelease({
      summaryPath,
      verifyAllPackages: true,
      initialDelayMs: 0,
      tarballGraceMs: 0,
      fetchImpl: async url => {
        seen.push(url);
        if (url.includes('hooks')) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'cf-cache-status': 'DYNAMIC' }),
            json: async () => ({ name: '@yss-ui/hooks', version: '1.3.1', dist: { integrity: 'sha512-hooks==' } }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'cf-cache-status': 'DYNAMIC' }),
          json: async () => ({ name: '@yss-ui/utils', version: '1.1.0', dist: { integrity: 'sha512-utils==' } }),
        };
      },
      sleep: async () => {},
      log: () => {},
    });
    assert.equal(result.skipped, false);
    assert.equal(result.mcpVerified, false);
    assert.equal(result.verifiedPackages.length, 2);
    assert.equal(seen.length, 2);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('发版摘要必须包含有效的 packages 列表', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-release-summary-test-'));
  const summaryPath = path.join(tempRoot, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify({ packages: [{ name: '@yss-ui/mcp', newVersion: '0.3.2' }] }));
  assert.deepEqual(readReleaseSummary(summaryPath), [{ name: '@yss-ui/mcp', newVersion: '0.3.2' }]);
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('发布 components 但未发布 MCP 时拒绝放行并抛错', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-release-summary-reject-test-'));
  const summaryPath = path.join(tempRoot, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify({ packages: [{ name: '@yss-ui/components', newVersion: '1.7.2' }] }));
  await assert.rejects(async () => {
    await verifyPublishedRelease({ summaryPath });
  }, /本批次发布了 @yss-ui\/components@1\.7\.2 但未发布 @yss-ui\/mcp；MCP 索引会落后，拒绝放行/);
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('发布其他包（如 hooks）且未发布 MCP 时正常跳过', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-release-summary-skip-test-'));
  const summaryPath = path.join(tempRoot, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify({ packages: [{ name: '@yss-ui/hooks', newVersion: '1.2.0' }] }));
  const result = await verifyPublishedRelease({ summaryPath });
  assert.deepEqual(result, { skipped: true, reason: '本批次未发布 @yss-ui/mcp' });
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('发版摘要缺失时跳过 MCP registry 校验', async () => {
  const result = await verifyPublishedRelease({ summaryPath: path.join(os.tmpdir(), 'missing-yss-summary.json') });
  assert.equal(result.skipped, true);
});
