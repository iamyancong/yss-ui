/**
 * @fileoverview 模板缓存拉取与同步模块。
 * 纯 Node 原生 child_process 与 fs 实现，零第三方依赖。
 */

import { execFile as execFileCallback } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { DEFAULT_TEMPLATE_URL, EXIT_CODES, GIT_NETWORK_TIMEOUT_MS } from './constants.mjs';
import { YssCreateError } from './errors.mjs';
import { redactUrl, redactUrlsInText } from './redact.mjs';
import { pathExists, resolveSafeCacheDir } from './validate.mjs';

const execFile = promisify(execFileCallback);

/** git clone 自身的进度行（如 "Cloning into ..."），不属于失败原因。 */
const GIT_PROGRESS_LINE = /^(Cloning into |正克隆到)/;

/** Git 网络限速保护配置（放在 git 子命令前），避免连接长时间无数据挂死。 */
const GIT_LOW_SPEED_FLAGS = ['-c', 'http.lowSpeedLimit=1', '-c', 'http.lowSpeedTime=30'];

/**
 * 解析 Git 网络操作超时时间（毫秒）。
 * 读取环境变量 `YSS_CREATE_GIT_TIMEOUT_MS`，非法值回退默认值。
 *
 * @param {Record<string, string | undefined>} [env=process.env] 环境变量对象
 * @returns {number} 超时毫秒数
 */
export const resolveGitNetworkTimeoutMs = (env = process.env) => {
  const raw = env?.YSS_CREATE_GIT_TIMEOUT_MS;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return GIT_NETWORK_TIMEOUT_MS;
  }
  const parsed = Number(String(raw).trim());
  if (!Number.isFinite(parsed) || parsed < 1) {
    return GIT_NETWORK_TIMEOUT_MS;
  }
  return Math.floor(parsed);
};

/**
 * 格式化超时秒数用于可读提示。
 *
 * @param {number} timeoutMs 超时毫秒数
 * @returns {string} 秒数文本
 */
const formatTimeoutSeconds = timeoutMs =>
  timeoutMs % 1000 === 0 ? String(timeoutMs / 1000) : (timeoutMs / 1000).toFixed(2).replace(/\.?0+$/, '');

/**
 * 从参数列表中提取 git 子命令名称（跳过 `-c key=val` 等前置全局选项）。
 *
 * @param {string[]} args Git 参数列表
 * @returns {string} 子命令名称
 */
const getGitSubcommand = args => {
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '-c') {
      index += 1;
      continue;
    }
    if (!args[index].startsWith('-')) {
      return args[index];
    }
  }
  return args[0] || 'unknown';
};

/**
 * 从 git 子进程异常中提取真实失败原因，去掉 Node 拼接的 "Command failed: ..." 与 clone 进度行，并对凭据打码。
 *
 * @param {unknown} error execFile 抛出的异常
 * @returns {string} 失败原因；无 stderr 时退回异常信息首行
 */
export const getGitErrorDetail = error => {
  const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr || '') : '';
  const lines = stderr
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !GIT_PROGRESS_LINE.test(line));
  if (lines.length > 0) return redactUrlsInText(lines.join('\n'));
  const message = error instanceof Error ? error.message : String(error);
  return redactUrlsInText(message.split('\n')[0]);
};

/**
 * 根据 git 失败原因给出一句话诊断。
 *
 * @param {string} detail getGitErrorDetail 的结果
 * @returns {string} 诊断文案；无法归类时返回空串
 */
export const diagnoseGitFailure = detail => {
  if (/could not read Username|Authentication failed|Access denied|HTTP Basic|\b40[13]\b/i.test(detail)) {
    return '认证失败：当前环境没有该仓库的访问凭据或权限';
  }
  if (/Remote branch .* not found|couldn't find remote ref/i.test(detail)) {
    return '模板仓库中不存在指定分支';
  }
  if (
    /Could not resolve host|Failed to connect|Couldn't connect|Connection (timed out|refused)|Empty reply|timed out/i.test(
      detail
    )
  ) {
    return '无法连接模板仓库所在服务器';
  }
  if (/Repository not found|not found|\b404\b|未找到/i.test(detail)) {
    return '模板仓库不存在，或当前账号无权访问';
  }
  return '';
};

/**
 * 根据模板地址生成拉取失败时的处置建议。
 * 仅默认模板地址提示 GitHub，自定义地址提示检查该地址的可访问性与仓库权限。
 *
 * @param {string} url 模板仓库地址
 * @returns {string} 处置建议文案
 */
export const getTemplateAccessHint = url => {
  if (url === DEFAULT_TEMPLATE_URL) {
    return '请检查能否访问 GitHub，或通过 --template-url / 环境变量 YSS_FRONTEND_TEMPLATE_URL 指定其他模板';
  }
  return `请检查模板地址 ${redactUrl(url)} 是否可访问、当前账号是否有该仓库权限（私有仓库请先配置 Git 凭据管理器或 SSH）`;
};

/**
 * 安全执行 Git 命令。
 *
 * @param {string[]} args Git 命令行参数数组
 * @param {string | undefined} cwd 工作目录
 * @param {{
 *   allowPrompt?: boolean,
 *   timeoutMs?: number,
 *   failure?: { url?: string, message: string, code: string, hint: string },
 *   execFileImpl?: typeof execFile
 * }} [options]
 *   allowPrompt 为 false 时禁用 git 终端与 GCM 凭据提示（无人值守场景快速失败而不是挂起）；
 *   timeoutMs 为正数时设置子进程执行超时（超时发送 SIGTERM 并抛 TEMPLATE_GIT_TIMEOUT）；
 *   failure 用于替换默认的报错文案
 * @returns {Promise<string>} 标准输出内容
 */
export const runGit = async (args, cwd, { allowPrompt = false, timeoutMs, failure, execFileImpl = execFile } = {}) => {
  const env = allowPrompt ? process.env : { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  const execOptions = { cwd, env, maxBuffer: 10 * 1024 * 1024 };
  if (typeof timeoutMs === 'number' && timeoutMs > 0) {
    execOptions.timeout = timeoutMs;
    execOptions.killSignal = 'SIGTERM';
  }

  try {
    const { stdout = '' } = await execFileImpl('git', args, execOptions);
    return stdout.trim();
  } catch (error) {
    const isTimeout = Boolean(execOptions.timeout) && (error?.killed === true || error?.signal === 'SIGTERM');
    if (isTimeout) {
      const seconds = formatTimeoutSeconds(execOptions.timeout);
      const targetLabel = failure?.url ? `: ${redactUrl(failure.url)}` : '';
      throw new YssCreateError(`模板仓库拉取超时（超过 ${seconds} 秒）${targetLabel}`, {
        code: 'TEMPLATE_GIT_TIMEOUT',
        exitCode: EXIT_CODES.TEMPLATE_SYNC_FAILED,
        hint: '请检查网络或代理设置后重试；如已有本地缓存可加 --prefer-offline；可通过环境变量 YSS_CREATE_GIT_TIMEOUT_MS 调整超时',
      });
    }

    const detail = getGitErrorDetail(error);
    const diagnosis = diagnoseGitFailure(detail);
    const reason = diagnosis ? `${diagnosis}\n${detail}` : detail;
    const subcommand = getGitSubcommand(args);
    throw new YssCreateError(
      redactUrlsInText(failure ? `${failure.message}\n${reason}` : `Git 操作失败 (git ${subcommand}): ${reason}`),
      {
        code: failure?.code || 'GIT_ERROR',
        exitCode: EXIT_CODES.TEMPLATE_SYNC_FAILED,
        hint: redactUrlsInText(failure?.hint || '请检查 Git 安装状态与模板缓存目录'),
      }
    );
  }
};

/**
 * 同步微应用模板并返回最新 commit 哈希。
 * 非交互模式（allowGitPrompt 为 false）下 clone/fetch 默认 120 秒超时（可用 YSS_CREATE_GIT_TIMEOUT_MS 覆盖）；
 * 交互模式（allowGitPrompt 为 true）不设硬超时，仅保留低速断链保护，用户可按 Ctrl+C 中止。
 *
 * @param {{ url: string, branch: string, cacheDir: string, offline?: boolean, preferOffline?: boolean, allowGitPrompt?: boolean }} params
 *   同步参数；allowGitPrompt 为 true 时允许 git 在终端询问账号密码（仅交互模式）
 * @param {((message: string) => void)} [onProgress] 进度回调函数
 * @returns {Promise<{ commit: string, cached: boolean }>}
 */
export const syncTemplate = async (
  { url, branch, cacheDir, offline = false, preferOffline = false, allowGitPrompt = false },
  onProgress = () => undefined
) => {
  const safeCacheDir = resolveSafeCacheDir(cacheDir);
  const cacheExists = await pathExists(safeCacheDir);
  const safeUrl = redactUrl(url);
  const accessHint = getTemplateAccessHint(url);
  const networkTimeoutMs = allowGitPrompt ? undefined : resolveGitNetworkTimeoutMs();

  if (!cacheExists) {
    if (offline) {
      throw new YssCreateError(`离线模式 (--offline) 下未找到本地模板缓存: ${safeCacheDir}`, {
        code: 'OFFLINE_NO_CACHE',
        exitCode: EXIT_CODES.TEMPLATE_SYNC_FAILED,
        hint: '请先在联网环境下执行一次以建立本地模板缓存，或移除 --offline 参数',
      });
    }

    onProgress(`正在克隆模板仓库到本地缓存: ${safeUrl} (分支: ${branch})`);
    try {
      await runGit(
        [...GIT_LOW_SPEED_FLAGS, 'clone', '--branch', branch, '--single-branch', '--', url, safeCacheDir],
        undefined,
        {
          allowPrompt: allowGitPrompt,
          timeoutMs: networkTimeoutMs,
          failure: {
            url,
            message: `模板仓库拉取失败: ${safeUrl} (分支: ${branch})`,
            code: 'TEMPLATE_CLONE_FAILED',
            hint: accessHint,
          },
        }
      );
      const commit = await runGit(['rev-parse', 'HEAD'], safeCacheDir);
      return { commit, cached: false };
    } catch (error) {
      await fs.rm(safeCacheDir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
  }

  const gitDir = path.join(safeCacheDir, '.git');
  if (!(await pathExists(gitDir))) {
    throw new YssCreateError(`模板缓存目录已存在但不是合法的 Git 仓库: ${safeCacheDir}`, {
      code: 'INVALID_CACHE_REPO',
      exitCode: EXIT_CODES.TEMPLATE_SYNC_FAILED,
      hint: `请手动删除已损坏的缓存目录: rm -rf "${safeCacheDir}"`,
    });
  }

  const currentRemote = await runGit(['config', '--get', 'remote.origin.url'], safeCacheDir);
  if (currentRemote !== url) {
    throw new YssCreateError(`模板缓存仓库 remote 不匹配，期望 ${safeUrl}，实际为 ${redactUrl(currentRemote)}`, {
      code: 'REMOTE_MISMATCH',
      exitCode: EXIT_CODES.TEMPLATE_SYNC_FAILED,
      hint: `请删除旧缓存或使用独立的 --cache-dir: rm -rf "${safeCacheDir}"`,
    });
  }

  if (offline || preferOffline) {
    onProgress('命中本地模板缓存，离线/优先离线模式跳过网络拉取');
    const commit = await runGit(['rev-parse', 'HEAD'], safeCacheDir);
    return { commit, cached: true };
  }

  onProgress(`正在更新本地模板缓存 (${branch})...`);
  await runGit([...GIT_LOW_SPEED_FLAGS, 'fetch', 'origin', branch], safeCacheDir, {
    allowPrompt: allowGitPrompt,
    timeoutMs: networkTimeoutMs,
    failure: {
      url,
      message: `模板仓库更新失败: ${safeUrl} (分支: ${branch})`,
      code: 'TEMPLATE_FETCH_FAILED',
      hint: `${accessHint}；如需直接使用已有本地缓存，可加 --prefer-offline`,
    },
  });
  await runGit(['reset', '--hard', `origin/${branch}`], safeCacheDir);
  await runGit(['clean', '-fd'], safeCacheDir);
  const commit = await runGit(['rev-parse', 'HEAD'], safeCacheDir);

  return { commit, cached: true };
};
