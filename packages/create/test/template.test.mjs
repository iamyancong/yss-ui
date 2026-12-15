import { execFile as execFileCallback } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEMPLATE_BRANCH,
  DEFAULT_TEMPLATE_URL,
  EXIT_CODES,
  GIT_NETWORK_TIMEOUT_MS,
  diagnoseGitFailure,
  getGitErrorDetail,
  getTemplateAccessHint,
  resolveGitNetworkTimeoutMs,
  runGit,
  syncTemplate,
} from '../src/core/index.mjs';

const execFile = promisify(execFileCallback);

/**
 * 构造临时目录并在 PATH 最前注入假 git 可执行脚本，运行回调后自动恢复 PATH 并清理。
 *
 * @param {string} scriptContent shell 脚本正文（不含 shebang）
 * @param {(ctx: { binDir: string }) => Promise<void>} fn 测试逻辑
 */
const withFakeGit = async (scriptContent, fn) => {
  const binDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-fake-git-'));
  const gitBin = path.join(binDir, 'git');
  const originalPath = process.env.PATH || '';
  try {
    await fs.writeFile(gitBin, `#!/bin/sh\n${scriptContent}\n`, { mode: 0o755 });
    process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;
    await fn({ binDir });
  } finally {
    process.env.PATH = originalPath;
    await fs.rm(binDir, { recursive: true, force: true });
  }
};

describe('模板仓库拉取', () => {
  it('默认模板为 GitHub 公开仓库，分支 main', () => {
    expect(DEFAULT_TEMPLATE_URL).toBe('https://github.com/iamyancong/microapp-template-vue3.git');
    expect(DEFAULT_TEMPLATE_BRANCH).toBe('main');
    expect(GIT_NETWORK_TIMEOUT_MS).toBe(120_000);
  });

  it('getGitErrorDetail 只保留 git 的失败原因，去掉 Command failed 与 clone 进度行，并打码凭据', () => {
    const error = Object.assign(new Error('Command failed: git clone --branch template -- https://x/y.git /tmp/c'), {
      stderr:
        "正克隆到 '/tmp/c'...\nremote: Repository not found.\nfatal: repository 'https://u:tok@x/y.git/' not found\n",
    });
    expect(getGitErrorDetail(error)).toBe(
      "remote: Repository not found.\nfatal: repository 'https://***@x/y.git/' not found"
    );
    expect(getGitErrorDetail(new Error('spawn git ENOENT\nmore'))).toBe('spawn git ENOENT');
  });

  it.each([
    ["fatal: could not read Username for 'https://github.com': terminal prompts disabled", '认证失败'],
    ['remote: HTTP Basic: Access denied', '认证失败'],
    ['fatal: Remote branch template not found in upstream origin', '不存在指定分支'],
    ['remote: Repository not found.', '模板仓库不存在'],
    ["fatal: unable to access 'https://github.com/x/y.git/': Failed to connect to github.com port 443", '无法连接'],
    [
      "fatal: unable to access 'https://git.example.com/not-found.git/': Could not resolve host: git.example.com",
      '无法连接',
    ],
    ['fatal: something else', ''],
  ])('diagnoseGitFailure(%s)', (detail, expected) => {
    if (expected) expect(diagnoseGitFailure(detail)).toContain(expected);
    else expect(diagnoseGitFailure(detail)).toBe('');
  });

  it('getTemplateAccessHint 仅默认地址提示 GitHub，自定义地址提示可访问性与权限并打码', () => {
    const defaultHint = getTemplateAccessHint(DEFAULT_TEMPLATE_URL);
    expect(defaultHint).toContain('GitHub');
    expect(defaultHint).toContain('--template-url');
    expect(defaultHint).toContain('YSS_FRONTEND_TEMPLATE_URL');

    const customHint = getTemplateAccessHint('https://user:secret-tok@git.example.com/fe/tpl.git');
    expect(customHint).not.toContain('GitHub');
    expect(customHint).not.toContain('secret-tok');
    expect(customHint).toContain('https://***@git.example.com/fe/tpl.git');
    expect(customHint).toContain('Git 凭据管理器或 SSH');
  });

  it('clone 失败：退出码 5，报错只出现一次仓库信息，自定义地址不提示 GitHub', async () => {
    const missingRepo = `file://${path.join(os.tmpdir(), `yss-missing-repo-${Date.now()}`)}`;
    const cacheDir = path.join(os.tmpdir(), `yss-frontend-template-cache-missing-${Date.now()}`);
    const progress = [];

    const error = await syncTemplate({ url: missingRepo, branch: 'template', cacheDir }, msg =>
      progress.push(msg)
    ).catch(err => err);

    expect(error.code).toBe('TEMPLATE_CLONE_FAILED');
    expect(error.exitCode).toBe(EXIT_CODES.TEMPLATE_SYNC_FAILED);
    expect(error.message).toContain(`模板仓库拉取失败: ${missingRepo} (分支: template)`);
    expect(error.message).not.toContain('Command failed');
    expect(error.message).not.toMatch(/Cloning into|正克隆到/);
    expect(error.message.split(missingRepo).length - 1).toBeLessThanOrEqual(2);
    expect(error.hint).not.toContain('GitHub');
    expect(error.hint).not.toMatch(/内网|VPN|GitLab/);
    expect(error.hint).toContain(missingRepo);
    expect(error.hint).toContain('Git 凭据管理器或 SSH');
    expect(progress.filter(msg => msg.includes('正在克隆模板仓库'))).toHaveLength(1);
    await expect(fs.access(cacheDir)).rejects.toThrow();
  });

  it.skipIf(process.platform === 'win32')(
    '带凭据地址 clone 失败与 REMOTE_MISMATCH 报错及 onProgress 均不含明文凭据',
    async () => {
      const credUrl = 'https://alice:top-secret-token@git.example.com/fe/tpl.git';
      const cacheDir = path.join(os.tmpdir(), `yss-frontend-template-cache-cred-${Date.now()}`);
      const progress = [];

      await withFakeGit(
        `
echo "fatal: unable to access '$6': Could not resolve host: git.example.com" >&2
exit 128
`,
        async () => {
          const error = await syncTemplate({ url: credUrl, branch: 'main', cacheDir }, msg => progress.push(msg)).catch(
            err => err
          );

          expect(error.code).toBe('TEMPLATE_CLONE_FAILED');
          expect(error.message).not.toContain('top-secret-token');
          expect(error.message).toContain('https://***@git.example.com/fe/tpl.git');
          expect(error.hint).not.toContain('top-secret-token');
          expect(error.hint).toContain('https://***@git.example.com/fe/tpl.git');
          expect(progress.join('\n')).not.toContain('top-secret-token');
          expect(progress.join('\n')).toContain('https://***@git.example.com/fe/tpl.git');
        }
      );

      // REMOTE_MISMATCH 测试：真实 git 仓库 remote 含旧凭据，期望含新凭据
      const mismatchCache = path.join(os.tmpdir(), `yss-frontend-template-cache-mismatch-${Date.now()}`);
      try {
        await fs.mkdir(mismatchCache, { recursive: true });
        await execFile('git', ['init'], { cwd: mismatchCache });
        await execFile('git', ['remote', 'add', 'origin', 'https://olduser:old-secret@git.example.com/fe/old.git'], {
          cwd: mismatchCache,
        });

        const mismatchErr = await syncTemplate({
          url: 'https://newuser:new-secret@git.example.com/fe/new.git',
          branch: 'main',
          cacheDir: mismatchCache,
        }).catch(err => err);

        expect(mismatchErr.code).toBe('REMOTE_MISMATCH');
        expect(mismatchErr.exitCode).toBe(EXIT_CODES.TEMPLATE_SYNC_FAILED);
        expect(mismatchErr.message).not.toContain('old-secret');
        expect(mismatchErr.message).not.toContain('new-secret');
        expect(mismatchErr.message).toContain('https://***@git.example.com/fe/new.git');
        expect(mismatchErr.message).toContain('https://***@git.example.com/fe/old.git');
      } finally {
        await fs.rm(mismatchCache, { recursive: true, force: true });
      }
    }
  );

  it('resolveGitNetworkTimeoutMs 支持环境变量覆盖并回退非法值', () => {
    expect(resolveGitNetworkTimeoutMs({})).toBe(120_000);
    expect(resolveGitNetworkTimeoutMs({ YSS_CREATE_GIT_TIMEOUT_MS: '5000' })).toBe(5000);
    expect(resolveGitNetworkTimeoutMs({ YSS_CREATE_GIT_TIMEOUT_MS: '0' })).toBe(120_000);
    expect(resolveGitNetworkTimeoutMs({ YSS_CREATE_GIT_TIMEOUT_MS: '-100' })).toBe(120_000);
    expect(resolveGitNetworkTimeoutMs({ YSS_CREATE_GIT_TIMEOUT_MS: 'invalid' })).toBe(120_000);
    expect(resolveGitNetworkTimeoutMs({ YSS_CREATE_GIT_TIMEOUT_MS: '' })).toBe(120_000);
  });

  it.skipIf(process.platform === 'win32')(
    '非交互 runGit 设置 GIT_TERMINAL_PROMPT=0 与 GCM_INTERACTIVE=never；clone/fetch 传 lowSpeed 参数且超时清理半成品目录',
    async () => {
      const cacheDir = path.join(os.tmpdir(), `yss-frontend-template-cache-timeout-${Date.now()}`);
      const captureFile = path.join(os.tmpdir(), `yss-git-capture-${Date.now()}.txt`);
      const originalTimeoutEnv = process.env.YSS_CREATE_GIT_TIMEOUT_MS;

      try {
        // 1. 验证非交互环境变量与 lowSpeed 参数
        await withFakeGit(
          `
{
  echo "ARGS:$*"
  echo "GIT_TERMINAL_PROMPT=$GIT_TERMINAL_PROMPT"
  echo "GCM_INTERACTIVE=$GCM_INTERACTIVE"
} > "${captureFile}"
exit 1
`,
          async () => {
            await runGit(['status'], undefined, { allowPrompt: false }).catch(() => undefined);
            const captured = await fs.readFile(captureFile, 'utf8');
            expect(captured).toContain('GIT_TERMINAL_PROMPT=0');
            expect(captured).toContain('GCM_INTERACTIVE=never');
          }
        );

        // 2. 验证 clone 超时：创建半成品目录并 sleep，验证 TEMPLATE_GIT_TIMEOUT、退出码 5 与半成品清理
        // 超时值不能过小：在较慢的 CI / 沙箱环境中，spawn 子进程本身的开销就可能超过百毫秒，
        // 导致假 git 还没来得及写捕获文件就被 SIGTERM，断言会误读上一步残留（曾稳定失败于 120ms）。
        process.env.YSS_CREATE_GIT_TIMEOUT_MS = '1000';
        const credUrl = 'https://user:secret-tok@git.example.com/fe/slow.git';
        // 捕获文件在多步骤间复用，先清理上一步残留，确保断言只基于本步骤的真实输出。
        await fs.rm(captureFile, { force: true });
        await withFakeGit(
          `
{
  echo "ARGS:$*"
  echo "GIT_TERMINAL_PROMPT=$GIT_TERMINAL_PROMPT"
  echo "GCM_INTERACTIVE=$GCM_INTERACTIVE"
} > "${captureFile}"
mkdir -p "${cacheDir}/.git"
sleep 5
`,
          async () => {
            const startedAt = Date.now();
            const err = await syncTemplate({ url: credUrl, branch: 'main', cacheDir }).catch(e => e);
            const elapsed = Date.now() - startedAt;

            expect(elapsed).toBeLessThan(3000);
            expect(err.code).toBe('TEMPLATE_GIT_TIMEOUT');
            expect(err.exitCode).toBe(EXIT_CODES.TEMPLATE_SYNC_FAILED);
            expect(err.message).toMatch(/^模板仓库拉取超时/);
            expect(err.message).toContain('https://***@git.example.com/fe/slow.git');
            expect(err.message).not.toContain('secret-tok');
            expect(err.message).toContain('秒');
            expect(err.hint).toContain('YSS_CREATE_GIT_TIMEOUT_MS');
            expect(err.hint).toContain('--prefer-offline');
            await expect(fs.access(cacheDir)).rejects.toThrow();

            const captured = await fs.readFile(captureFile, 'utf8');
            expect(captured).toContain('ARGS:-c http.lowSpeedLimit=1 -c http.lowSpeedTime=30 clone');
            expect(captured).toContain('GIT_TERMINAL_PROMPT=0');
            expect(captured).toContain('GCM_INTERACTIVE=never');
          }
        );

        // 3. 验证 fetch 超时：已有缓存存在时，fetch 携带 lowSpeed 参数并超时抛出 TEMPLATE_GIT_TIMEOUT，且保留已有缓存目录
        const existingCache = path.join(os.tmpdir(), `yss-frontend-template-cache-fetch-${Date.now()}`);
        try {
          await fs.mkdir(path.join(existingCache, '.git'), { recursive: true });
          await execFile('git', ['init'], { cwd: existingCache });
          await execFile('git', ['remote', 'add', 'origin', credUrl], { cwd: existingCache });

          await withFakeGit(
            `
if [ "$1" = "config" ]; then
  echo "${credUrl}"
  exit 0
fi
echo "ARGS:$*" > "${captureFile}"
sleep 5
`,
            async () => {
              const err = await syncTemplate({ url: credUrl, branch: 'main', cacheDir: existingCache }).catch(e => e);
              expect(err.code).toBe('TEMPLATE_GIT_TIMEOUT');
              expect(err.exitCode).toBe(EXIT_CODES.TEMPLATE_SYNC_FAILED);
              await expect(fs.access(existingCache)).resolves.toBeUndefined();
              const captured = await fs.readFile(captureFile, 'utf8');
              expect(captured).toContain('ARGS:-c http.lowSpeedLimit=1 -c http.lowSpeedTime=30 fetch origin main');
            }
          );
        } finally {
          await fs.rm(existingCache, { recursive: true, force: true });
        }
      } finally {
        if (originalTimeoutEnv === undefined) delete process.env.YSS_CREATE_GIT_TIMEOUT_MS;
        else process.env.YSS_CREATE_GIT_TIMEOUT_MS = originalTimeoutEnv;
        await fs.rm(cacheDir, { recursive: true, force: true });
        await fs.rm(captureFile, { force: true });
      }
    }
  );

  it.skipIf(process.platform === 'win32')(
    '交互模式 (allowGitPrompt: true) clone 不设硬超时，即使耗时超过 YSS_CREATE_GIT_TIMEOUT_MS 仍正常返回 commit',
    async () => {
      const cacheDir = path.join(os.tmpdir(), `yss-frontend-template-cache-interactive-${Date.now()}`);
      const originalTimeoutEnv = process.env.YSS_CREATE_GIT_TIMEOUT_MS;
      const fakeCommit = 'deadbeef0123456789abcdef0123456789abcdef';

      try {
        process.env.YSS_CREATE_GIT_TIMEOUT_MS = '120';
        await withFakeGit(
          `
case "$*" in
  *" clone "*)
    sleep 1
    mkdir -p "${cacheDir}/.git"
    exit 0
    ;;
  *"rev-parse"*)
    echo "${fakeCommit}"
    exit 0
    ;;
esac
exit 1
`,
          async () => {
            const result = await syncTemplate({
              url: 'https://git.example.com/fe/interactive.git',
              branch: 'main',
              cacheDir,
              allowGitPrompt: true,
            });
            expect(result).toEqual({ commit: fakeCommit, cached: false });
          }
        );
      } finally {
        if (originalTimeoutEnv === undefined) delete process.env.YSS_CREATE_GIT_TIMEOUT_MS;
        else process.env.YSS_CREATE_GIT_TIMEOUT_MS = originalTimeoutEnv;
        await fs.rm(cacheDir, { recursive: true, force: true });
      }
    }
  );
});
