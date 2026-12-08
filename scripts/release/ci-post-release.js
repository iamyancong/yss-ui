/**
 * GitHub Actions / CI 发版后置处理脚本：
 * 1. 读取 scripts/.release-summary.json
 * 2. 提交版本变更与生成物
 * 3. 自动打 Git Tag 并推送
 * 4. 为已推送 Tag 的包创建 GitHub Release
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, execSync, spawnSync } = require('child_process');
const { PACKAGES } = require('./release-packages');

function run(cmd, options = {}) {
  try {
    return execSync(cmd, { stdio: 'pipe', encoding: 'utf8', ...options }).trim();
  } catch (err) {
    console.error(`[ci-post-release] Command failed: ${cmd}`, err.stderr || err.message);
    throw err;
  }
}

/**
 * 以参数数组方式安全执行 git 命令（不经过 shell 拼接）。
 *
 * @param {string[]} args git 参数列表
 * @param {import('child_process').ExecFileSyncOptions} [options] 执行选项
 * @returns {string} 标准输出（trim）
 */
function runGit(args, options = {}) {
  try {
    return execFileSync('git', args, { stdio: 'pipe', encoding: 'utf8', ...options }).trim();
  } catch (err) {
    console.error(`[ci-post-release] Command failed: git ${args.join(' ')}`, err.stderr || err.message);
    throw err;
  }
}

/**
 * 收集发版后需要暂存的文件路径（自动跳过当前工作区不存在的可选文件）。
 *
 * @param {string} [rootDir] 仓库根目录
 * @returns {string[]} 相对路径列表
 */
function collectReleaseStagePaths(rootDir = process.cwd()) {
  const paths = [];
  const packagesDir = path.join(rootDir, 'packages');
  if (fs.existsSync(packagesDir)) {
    for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const relPkgJson = path.posix.join('packages', entry.name, 'package.json');
      if (fs.existsSync(path.join(rootDir, relPkgJson))) {
        paths.push(relPkgJson);
      }
    }
  }
  const optionalFiles = [
    'packages/mcp/index.hash',
    'docs/changelog/mcp.md',
    '.dumi/theme/slots/Features/generated-releases.json',
  ];
  for (const relFile of optionalFiles) {
    if (fs.existsSync(path.join(rootDir, relFile))) {
      paths.push(relFile);
    }
  }
  return paths;
}

/**
 * 调用 gh CLI（参数数组直传，不经过 shell）。
 *
 * @param {string[]} args gh 子命令参数数组
 * @returns {{ status: number | null, stdout: string, stderr: string, error?: Error }}
 */
function runGh(args) {
  return spawnSync('gh', args, { stdio: 'pipe', encoding: 'utf8' });
}

/**
 * 根据包名从 PACKAGES 元数据中查找对应的 changelog 路径。
 *
 * @param {string} name npm 包名
 * @returns {string | null}
 */
function getChangelogPathForPackage(name) {
  const meta = Object.values(PACKAGES).find(item => item.name === name);
  return meta && meta.changelog ? meta.changelog : null;
}

/**
 * 从 changelog Markdown 中截取指定版本小节正文（从 `## v<version>` 后到下一个 `## v` 标题前），
 * 去掉首尾空行与末尾的 `---` 分隔线。
 *
 * @param {string} markdown changelog 全文
 * @param {string} version 目标版本号（如 '1.2.3'）
 * @returns {string | null} 提取到的版本说明正文；未找到或内容为空时返回 null
 */
function extractChangelogSection(markdown, version) {
  if (typeof markdown !== 'string' || !markdown || typeof version !== 'string' || !version.trim()) {
    return null;
  }
  const normalizedVersion = version.trim().replace(/^v/, '');
  if (!normalizedVersion) return null;

  const normalizedMarkdown = markdown.replace(/\r\n/g, '\n');
  const escapedVersion = normalizedVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headerRegex = new RegExp(`^##[ \\t]+v${escapedVersion}(?:[ \\t]+[^\\n]*)?$`, 'm');
  const match = headerRegex.exec(normalizedMarkdown);
  if (!match) return null;

  const afterHeader = normalizedMarkdown.slice(match.index + match[0].length);
  const nextHeaderMatch = /^##[ \t]+v/m.exec(afterHeader);
  const rawSection = nextHeaderMatch ? afterHeader.slice(0, nextHeaderMatch.index) : afterHeader;

  const lines = rawSection.split('\n');
  while (lines.length > 0 && lines[0].trim() === '') {
    lines.shift();
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  if (lines.length > 0 && lines[lines.length - 1].trim() === '---') {
    lines.pop();
    while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
      lines.pop();
    }
  }

  const section = lines.join('\n');
  return section || null;
}

/**
 * 构建 GitHub Release 说明正文，并附带 npm 包版本链接。
 *
 * @param {{ name: string, version: string, changelogPath?: string | null }} params
 * @returns {string}
 */
function buildReleaseNotes({ name, version, changelogPath }) {
  const normalizedVersion = String(version || '')
    .trim()
    .replace(/^v/, '');
  const npmUrl = `https://www.npmjs.com/package/${name}/v/${normalizedVersion}`;
  let section = null;

  if (changelogPath && fs.existsSync(changelogPath)) {
    const markdown = fs.readFileSync(changelogPath, 'utf8');
    section = extractChangelogSection(markdown, normalizedVersion);
  }

  if (!section) {
    return `详见 npm 页面\n\n${npmUrl}`;
  }

  return `${section}\n\n${npmUrl}`;
}

/**
 * 为已成功推送 tag 的发布包创建 GitHub Release。
 * 失败仅打印 console.warn，不影响脚本退出码和其他包。
 *
 * @param {Array<{ name: string, newVersion: string, tag?: string }>} pushedPackages
 * @param {{ env?: NodeJS.ProcessEnv, execGh?: (args: string[]) => { status: number | null, stdout?: string, stderr?: string, error?: Error }, rootDir?: string }} [options]
 */
function createGithubReleases(pushedPackages, options = {}) {
  const env = options.env || process.env;
  if (env.YSS_RELEASE_SKIP_GH_RELEASE === '1') {
    console.log('[ci-post-release] 检测到 YSS_RELEASE_SKIP_GH_RELEASE=1，跳过创建 GitHub Release。');
    return;
  }

  if (!Array.isArray(pushedPackages) || pushedPackages.length === 0) {
    return;
  }

  const execGh = options.execGh || runGh;
  const rootDir = options.rootDir || process.cwd();

  for (const pkg of pushedPackages) {
    const tag = pkg.tag || `${pkg.name.replace('@yss-ui/', '')}@${pkg.newVersion}`;
    const title = `${pkg.name} v${pkg.newVersion}`;

    try {
      const viewRes = execGh(['release', 'view', tag]);
      if (viewRes.error) {
        console.warn(`[ci-post-release] 检查 GitHub Release ${tag} 失败: ${viewRes.error.message}`);
        continue;
      }
      if (viewRes.status === 0) {
        console.log(`[ci-post-release] GitHub Release ${tag} 已存在，跳过创建。`);
        continue;
      }

      const relChangelogPath = getChangelogPathForPackage(pkg.name);
      const changelogPath = relChangelogPath ? path.resolve(rootDir, relChangelogPath) : null;
      const notes = buildReleaseNotes({
        name: pkg.name,
        version: pkg.newVersion,
        changelogPath,
      });

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-gh-release-'));
      const notesFile = path.join(tmpDir, 'release-notes.md');
      try {
        fs.writeFileSync(notesFile, notes, 'utf8');
        const createRes = execGh([
          'release',
          'create',
          tag,
          '--title',
          title,
          '--notes-file',
          notesFile,
          '--verify-tag',
        ]);
        if (createRes.error || createRes.status !== 0) {
          const detail = (
            createRes.stderr ||
            (createRes.error && createRes.error.message) ||
            createRes.stdout ||
            `exit code ${createRes.status}`
          ).trim();
          console.warn(`[ci-post-release] 创建 GitHub Release ${tag} 失败: ${detail}`);
        } else {
          console.log(`[ci-post-release] 已创建 GitHub Release: ${tag}`);
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    } catch (err) {
      console.warn(`[ci-post-release] 创建 GitHub Release ${tag} 遇到警告: ${err.message}`);
    }
  }
}

function main() {
  const summaryFile = path.resolve('scripts/.release-summary.json');
  if (!fs.existsSync(summaryFile)) {
    console.log('[ci-post-release] 未找到发布摘要文件 scripts/.release-summary.json，跳过后置处理。');
    return;
  }

  let list = [];
  try {
    const obj = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
    list = Array.isArray(obj.packages) ? obj.packages : [];
  } catch (e) {
    console.error('[ci-post-release] 解析发布摘要失败:', e.message);
    return;
  }

  if (list.length === 0) {
    console.log('[ci-post-release] 没有需要发布的包，跳过。');
    return;
  }

  // 1. Stage changes（按实际存在文件安全暂存）
  const stagePaths = collectReleaseStagePaths();
  if (stagePaths.length > 0) {
    runGit(['add', '--', ...stagePaths]);
  }

  // Check diff（仅检查已暂存变更，避免工作区其他未跟踪文件干扰）
  const diff = runGit(['diff', '--cached', '--name-only']);
  if (!diff) {
    console.log('[ci-post-release] 工作区无版本相关变更需要提交。');
    return;
  }

  // 2. Commit version bump
  const bump = process.env.BUMP || 'patch';
  const commitSubj = `chore(release): ${bump} ${list.length} package(s) [skip ci]`;
  const commitBody = list.map(x => `- ${x.name}: ${x.oldVersion} -> ${x.newVersion}`).join('\n');

  console.log(`[ci-post-release] 提交发版记录: ${commitSubj}`);
  runGit(['commit', '-m', commitSubj, '-m', commitBody]);

  // 3. Push commit
  const ref = process.env.GITHUB_REF_NAME || 'main';
  console.log(`[ci-post-release] 推送提交到 origin/${ref}...`);
  runGit(['push', 'origin', `HEAD:${ref}`]);

  // 4. Create tags locally, then batch-push all tags in one network round-trip
  const createdPackages = [];
  for (const pkg of list) {
    const shortName = pkg.name.replace('@yss-ui/', '');
    const tag = `${shortName}@${pkg.newVersion}`;
    console.log(`[ci-post-release] 创建 tag: ${tag}`);
    try {
      runGit(['tag', tag]);
      createdPackages.push({ ...pkg, tag });
    } catch (e) {
      console.warn(`[ci-post-release] 创建 tag ${tag} 遇到警告: ${e.message}`);
    }
  }

  const pushedPackages = [];
  if (createdPackages.length > 0) {
    const tags = createdPackages.map(pkg => pkg.tag);
    console.log(`[ci-post-release] 批量推送 ${tags.length} 个 tag: ${tags.join(', ')}`);
    try {
      runGit(['push', 'origin', ...tags]);
      pushedPackages.push(...createdPackages);
    } catch (batchErr) {
      console.warn(`[ci-post-release] 批量推送 tag 失败，降级逐个推送: ${batchErr.message}`);
      for (const pkg of createdPackages) {
        try {
          runGit(['push', 'origin', pkg.tag]);
          pushedPackages.push(pkg);
        } catch (singleErr) {
          console.warn(`[ci-post-release] 推送 tag ${pkg.tag} 遇到警告: ${singleErr.message}`);
        }
      }
    }
  }

  // 5. Create GitHub Releases for successfully tagged packages
  createGithubReleases(pushedPackages);

  console.log('[ci-post-release] 发版后置处理全部完成！');
}

if (require.main === module) {
  main();
}

module.exports = {
  collectReleaseStagePaths,
  extractChangelogSection,
  buildReleaseNotes,
  getChangelogPathForPackage,
  createGithubReleases,
  main,
};
