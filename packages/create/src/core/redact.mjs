/**
 * @fileoverview URL 凭据检测与脱敏（打码）纯函数模块。
 * 纯 ESM，零第三方依赖，供 CLI 与 Skill 共享。
 */

/** 匹配文本中带凭据段的 URL（scheme://user[:pass]@）。 */
const URL_CREDENTIALS_IN_TEXT_PATTERN = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/\s"'`<>?#\\]+)@/g;

/** 检测到模板地址包含账号凭据时的安全警告文案。 */
export const TEMPLATE_CREDENTIAL_WARNING =
  '模板地址包含账号凭据，输出中已打码；建议改用 Git 凭据管理器或 SSH，避免凭据留在 shell 历史与本地缓存的 .git/config 中';

/**
 * 将单个 URL 中的账号凭据（username / password）替换为 `***@`。
 * 无凭据或无法被 `new URL` 解析时原样返回。
 *
 * @param {string} url 原始 URL
 * @returns {string} 打码后的 URL
 */
export const redactUrl = url => {
  if (typeof url !== 'string' || !url) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (!parsed.username && !parsed.password) {
      return url;
    }
    parsed.username = '***';
    parsed.password = '';
    return parsed.toString();
  } catch {
    return url;
  }
};

/**
 * 将任意文本中所有 `scheme://user[:pass]@` 形式的 URL 凭据段替换为 `***@`。
 * 适用于 git stderr、异常堆栈等不受控文本。
 *
 * @param {string} text 原始文本
 * @returns {string} 打码后的文本
 */
export const redactUrlsInText = text => {
  if (typeof text !== 'string' || !text) {
    return text;
  }
  return text.replace(URL_CREDENTIALS_IN_TEXT_PATTERN, '$1***@');
};

/**
 * 判断 URL 是否包含账号凭据（username 或 password）。
 *
 * @param {string} url 待检查 URL
 * @returns {boolean} 是否包含凭据
 */
export const hasUrlCredentials = url => {
  if (typeof url !== 'string' || !url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return Boolean(parsed.username || parsed.password);
  } catch {
    return false;
  }
};

/**
 * 判断 URL 是否为已打码形式（含 `***@`）。
 *
 * @param {string} url 待检查 URL
 * @returns {boolean} 是否为打码后的地址
 */
export const isRedactedUrl = url => {
  if (typeof url !== 'string' || !url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.username === '***' && !parsed.password;
  } catch {
    return url.includes('***@');
  }
};
