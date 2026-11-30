const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');
const { execSync } = require('child_process');
const os = require('os');
const tar = require('tar');
const { render } = require('./ai-rules');

// Registry configuration
const REGISTRY = process.env.YSS_SKILLS_REGISTRY || 'https://registry.npmjs.org/';
const LOCAL_SKILLS_SOURCE = path.resolve(__dirname, '../../skills');
const SYNC_MANIFEST = '.yss-skills-manifest.json';
const DEFAULT_PRIMARY_TARGET = '.agents/skills';
/** 未配置 symbolicLinks 时使用的项目级 IDE Skills 兼容目录 */
const DEFAULT_SYMBOLIC_LINKS = ['.agent/skills', '.cursor/skills', '.claude/skills', '.trae/skills'];
/** 旧版 Codex 项目级 Skills 目录，仅用于 Prettier 忽略兼容 */
const LEGACY_CODEX_SKILLS = '.codex/skills';

/**
 * 安全解压 @yss-ui/skills 的 tarball 到目标目录。
 * 显式禁用 preservePaths 并开启 strict 模式，确保路径穿越、绝对路径、符号链接逃逸或损坏压缩包立即失败。
 *
 * @param {string} tarballPath tarball 压缩包路径
 * @param {string} targetDir 解压目标目录
 * @param {{ strip?: number, filter?: (entryPath: string, entry: unknown) => boolean }} [options] 可选解压选项
 * @returns {Promise<void>}
 */
async function extractSkillsTarball(tarballPath, targetDir, options = {}) {
  await fs.ensureDir(targetDir);
  await tar.extract({
    file: tarballPath,
    cwd: targetDir,
    preservePaths: false,
    strict: true,
    ...(typeof options.strip === 'number' ? { strip: options.strip } : {}),
    ...(typeof options.filter === 'function' ? { filter: options.filter } : {}),
  });
}

/**
 * Download and extract the latest @yss-ui/skills package
 */
async function downloadLatestSkills() {
  const tmpDir = path.join(os.tmpdir(), 'yss-skills-update', Date.now().toString());
  await fs.ensureDir(tmpDir);

  console.log(chalk.blue(`🔍 Checking for latest @yss-ui/skills...`));

  try {
    // 1. Download tarball using npm pack
    // Using npm pack because it handles auth tokens in .npmrc automatically
    // We specify registry explicitly to be safe, or rely on user config
    // Note: 'npm pack' downloads to current directory, so we change cwd
    const cmd = REGISTRY ? `npm pack @yss-ui/skills --registry=${REGISTRY}` : `npm pack @yss-ui/skills`;

    // Check if npm is available
    try {
      execSync('npm --version', { stdio: 'ignore' });
    } catch (e) {
      throw new Error('npm is required to download skills. Please install npm.');
    }

    if (REGISTRY) {
      console.log(chalk.dim(`Downloading from ${REGISTRY}...`));
    }

    // Execute pack in temp dir
    const fileName = execSync(cmd, { cwd: tmpDir, encoding: 'utf8' }).trim();
    const tarballPath = path.join(tmpDir, fileName);

    if (!fs.existsSync(tarballPath)) {
      throw new Error('Download failed: Tarball not found');
    }

    console.log(chalk.green(`✅ Downloaded: ${fileName}`));

    // 2. Extract tarball
    const extractDir = path.join(tmpDir, 'package'); // npm pack extracts to 'package' folder usually
    await fs.ensureDir(extractDir);

    await extractSkillsTarball(tarballPath, tmpDir);

    const finalSource = path.join(tmpDir, 'package');
    return finalSource;
  } catch (err) {
    // Clean up on error
    await fs.remove(tmpDir);
    throw err;
  }
}

/**
 * 读取路径状态，并兼容不存在或失效的符号链接。
 *
 * @param {string} targetPath 目标路径
 * @returns {Promise<import('fs').Stats | null>} 路径状态
 */
async function lstatOrNull(targetPath) {
  try {
    return await fs.lstat(targetPath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * 将 Skill 根目录转为可写入 Markdown 与规则文件的跨平台路径。
 *
 * @param {string} skillRoot Skill 根目录
 * @returns {string} 使用正斜杠且无末尾斜杠的路径
 */
function normalizeSkillRoot(skillRoot) {
  return skillRoot.replace(/\\/g, '/').replace(/\/+$/, '');
}

/**
 * 判断清单中的 Skill 名称是否可安全拼接到目标目录。
 *
 * @param {unknown} skill Skill 名称
 * @returns {skill is string} 是否为安全的小写短横线名称
 */
function isSafeSkillName(skill) {
  return typeof skill === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(skill);
}

/**
 * 判断兼容目录是否已经能够解析到主 Skills 目录中的全部托管项。
 *
 * @param {string} sourceRoot 主 Skills 目录
 * @param {string} targetRoot 待检查的兼容目录
 * @param {string[]} skills 托管 Skill 名称
 * @returns {Promise<boolean>} 是否全部解析到主目录
 */
async function resolvesManagedSkillsFrom(sourceRoot, targetRoot, skills) {
  if (skills.length === 0) return false;

  for (const skill of skills) {
    try {
      const [sourceSkill, targetSkill] = await Promise.all([
        fs.realpath(path.join(sourceRoot, skill)),
        fs.realpath(path.join(targetRoot, skill)),
      ]);
      if (sourceSkill !== targetSkill) return false;
    } catch (_) {
      return false;
    }
  }

  return true;
}

/**
 * 清理由旧版 CLI 清单管理的 Skills，保留目标目录中的第三方内容。
 *
 * @param {string} targetRoot 已废弃的用户级 Skills 目录
 * @param {string} label 日志标签
 * @returns {Promise<number>} 删除的托管 Skill 数量
 */
async function cleanupManagedSkillTarget(targetRoot, label) {
  const manifestPath = path.join(targetRoot, SYNC_MANIFEST);
  if (!(await lstatOrNull(manifestPath))) return 0;

  let manifest;
  try {
    manifest = await fs.readJson(manifestPath);
  } catch (error) {
    console.warn(chalk.yellow(`  ⚠ ${label}: invalid ${SYNC_MANIFEST}; skipped cleanup.`));
    return 0;
  }

  const managedSkills = Array.isArray(manifest.skills) ? manifest.skills.filter(isSafeSkillName) : [];
  let removed = 0;
  for (const skill of managedSkills) {
    const targetSkill = path.join(targetRoot, skill);
    if (!(await lstatOrNull(targetSkill))) continue;
    await fs.remove(targetSkill);
    removed += 1;
    console.log(chalk.dim(`  - ${label}: removed legacy managed ${skill}`));
  }

  await fs.remove(manifestPath);
  return removed;
}

/**
 * 将指定 Skills 安全同步到目标目录，只更新同名项并保留其他来源的 Skills。
 *
 * @param {string} sourceRoot Skills 源目录
 * @param {string} targetRoot 目标 Skills 目录
 * @param {string[]} skills 要同步的 Skill 名称
 * @param {{ link?: boolean, label?: string, deprecatedSkills?: string[], writeManifest?: boolean, manifestSource?: string }} [options] 同步选项
 */
async function syncSkillEntries(sourceRoot, targetRoot, skills, options = {}) {
  const useLinks = Boolean(options.link) && os.platform() !== 'win32';
  const label = options.label || targetRoot;
  const deprecatedSkills = options.deprecatedSkills || [];
  const manifestPath = path.join(targetRoot, SYNC_MANIFEST);
  let previouslyManaged = [];

  await fs.ensureDir(targetRoot);

  if (options.writeManifest) {
    try {
      const manifest = await fs.readJson(manifestPath);
      previouslyManaged = Array.isArray(manifest.skills) ? manifest.skills.filter(isSafeSkillName) : [];
    } catch (_) {}
  }

  const staleSkills = Array.from(new Set([...deprecatedSkills, ...previouslyManaged]))
    .filter(isSafeSkillName)
    .filter(skill => !skills.includes(skill));
  for (const skill of staleSkills) {
    const stalePath = path.join(targetRoot, skill);
    if (await lstatOrNull(stalePath)) {
      await fs.remove(stalePath);
      console.log(chalk.dim(`  - ${label}: removed deprecated ${skill}`));
    }
  }

  for (const skill of skills) {
    const sourceSkill = path.join(sourceRoot, skill);
    const targetSkill = path.join(targetRoot, skill);
    const targetStats = await lstatOrNull(targetSkill);

    if (useLinks) {
      const expectedTarget = path.resolve(sourceSkill);
      if (targetStats?.isSymbolicLink()) {
        const currentLink = await fs.readlink(targetSkill);
        const currentTarget = path.resolve(path.dirname(targetSkill), currentLink);
        if (currentTarget === expectedTarget) {
          console.log(chalk.dim(`  ✓ ${label}: ${skill} (already linked)`));
          continue;
        }
      }

      if (targetStats) await fs.remove(targetSkill);
      const relativeTarget = path.relative(path.dirname(targetSkill), sourceSkill);
      await fs.symlink(relativeTarget, targetSkill, 'dir');
      console.log(chalk.green(`  ✓ ${label}: ${skill} -> ${relativeTarget}`));
      continue;
    }

    if (targetStats) await fs.remove(targetSkill);
    await fs.copy(sourceSkill, targetSkill, { overwrite: true });
    console.log(chalk.green(`  ✓ ${label}: ${skill} (copied)`));
  }

  if (options.writeManifest) {
    const manifestSource =
      options.manifestSource ||
      (useLinks ? normalizeSkillRoot(path.relative(targetRoot, sourceRoot)) || '.' : '@yss-ui/skills');
    await fs.writeJson(
      manifestPath,
      {
        source: manifestSource,
        mode: useLinks ? 'link' : 'copy',
        skills,
      },
      { spaces: 2 }
    );
  }
}

/**
 * 提示 IDE 兼容目录中存在非 YSS 托管的条目。
 * 兼容目录（如 .claude/skills）由 ensureGitIgnore 整体忽略，团队自研 Skill 放在这里不会进入版本控制。
 *
 * @param {string} targetRoot IDE 兼容 Skills 目录
 * @param {string} label 日志标签
 * @param {string[]} skills 托管 Skill 名称
 * @param {string} primaryTarget 项目级 Skills 主目录
 */
async function warnUnmanagedEntries(targetRoot, label, skills, primaryTarget) {
  let entries = [];
  try {
    entries = await fs.readdir(targetRoot);
  } catch (_) {
    return;
  }
  const unmanaged = entries.filter(entry => !entry.startsWith('.') && !skills.includes(entry));
  if (unmanaged.length === 0) return;
  console.warn(
    chalk.yellow(
      `  ⚠ ${label} contains non-YSS entries (${unmanaged.join(', ')}). ` +
        `${label} is ignored by .gitignore; move team-shared skills to ${primaryTarget} to keep them in version control.`
    )
  );
}

/**
 * 为项目内不同 AI IDE 建立按 Skill 粒度的链接，不覆盖目标目录中的第三方 Skills。
 *
 * @param {string} projectRoot 项目根目录
 * @param {string} primaryTarget 主目录路径（如 .agents/skills）
 * @param {string[]} links IDE Skills 目录列表
 * @param {string[]} skills 要同步的 Skill 名称
 * @param {string[]} deprecatedSkills 已废弃的 YSS Skill 名称
 */
async function createIdeLinks(projectRoot, primaryTarget, links, skills, deprecatedSkills) {
  if (!links || links.length === 0) return;

  console.log(chalk.blue('\n🔗 Creating project links for AI IDEs...'));
  const sourceRoot = path.join(projectRoot, primaryTarget);

  for (const link of links) {
    const targetRoot = path.join(projectRoot, link);
    const targetStats = await lstatOrNull(targetRoot);

    try {
      if (targetStats?.isSymbolicLink()) {
        const currentLink = await fs.readlink(targetRoot);
        const currentTarget = path.resolve(path.dirname(targetRoot), currentLink);
        if (currentTarget === path.resolve(sourceRoot)) {
          console.log(chalk.dim(`  ✓ ${link} (already linked to ${primaryTarget})`));
          continue;
        }
        if (await resolvesManagedSkillsFrom(sourceRoot, targetRoot, skills)) {
          console.log(chalk.dim(`  ✓ ${link} (resolves to ${primaryTarget} through a compatibility link)`));
          continue;
        }
        console.warn(chalk.yellow(`  ⚠ ${link} points elsewhere; skipped to avoid overwriting it.`));
        continue;
      }
      if (targetStats && !targetStats.isDirectory()) {
        console.warn(chalk.yellow(`  ⚠ ${link} is not a directory; skipped.`));
        continue;
      }

      await syncSkillEntries(sourceRoot, targetRoot, skills, {
        link: true,
        label: link,
        deprecatedSkills,
        writeManifest: true,
      });
      await warnUnmanagedEntries(targetRoot, link, skills, primaryTarget);
    } catch (error) {
      console.warn(chalk.yellow(`  ⚠ Failed to sync ${link}: ${error.message}`));
    }
  }
}

/**
 * 解析本次同步的 Skills 来源。
 *
 * @param {{ local?: boolean }} options CLI 选项
 * @returns {Promise<{ source: string, temporary: boolean, local: boolean }>} 来源信息
 */
async function resolveSkillsSource(options) {
  if (options.local) {
    if (!(await fs.pathExists(path.join(LOCAL_SKILLS_SOURCE, 'skills.config.json')))) {
      throw new Error(`Local skills source not found: ${LOCAL_SKILLS_SOURCE}`);
    }
    console.log(chalk.blue('Using local monorepo skills (single source of truth).'));
    return { source: LOCAL_SKILLS_SOURCE, temporary: false, local: true };
  }

  try {
    const source = await downloadLatestSkills();
    return { source, temporary: true, local: false };
  } catch (error) {
    console.warn(chalk.yellow(`⚠️  Failed to download latest skills: ${error.message}`));
    if (await fs.pathExists(path.join(LOCAL_SKILLS_SOURCE, 'skills.config.json'))) {
      console.log(chalk.yellow('Falling back to local monorepo skills.'));
      return { source: LOCAL_SKILLS_SOURCE, temporary: false, local: true };
    }
    throw new Error('Could not resolve skills source. Download failed and no local fallback found.');
  }
}

/**
 * 读取源目录中有效的 Skill 列表。
 *
 * @param {string} skillsSource Skills 源目录
 * @returns {Promise<string[]>} Skill 名称列表
 */
async function listSkills(skillsSource) {
  const items = await fs.readdir(skillsSource);
  const skills = [];
  for (const item of items) {
    if (item === 'package.json' || item.startsWith('.')) continue;
    const fullPath = path.join(skillsSource, item);
    try {
      const stat = await fs.stat(fullPath);
      if (stat.isDirectory() && (await fs.pathExists(path.join(fullPath, 'SKILL.md')))) {
        skills.push(item);
      }
    } catch (_) {}
  }
  return skills.sort();
}

/**
 * 同步 Skills 到项目目录和可选的用户级 AI IDE 目录。
 *
 * @param {{ all?: boolean, local?: boolean, global?: boolean, globalOnly?: boolean, links?: boolean }} [options] CLI 选项
 * @returns {Promise<{ source: string, skills: string[] }>} 同步结果
 */
async function syncSkills(options = {}) {
  const cwd = process.cwd();
  const sourceInfo = await resolveSkillsSource(options);
  const skillsSource = sourceInfo.source;

  try {
    const skills = await listSkills(skillsSource);
    if (skills.length === 0) {
      throw new Error('No skills found in the source package.');
    }
    console.log(chalk.green(`Found ${skills.length} skills: ${skills.join(', ')}`));

    let skillsConfig = { excludeFromDefaultSync: [] };
    try {
      skillsConfig = await fs.readJson(path.join(skillsSource, 'skills.config.json'));
    } catch (_) {
      console.warn(chalk.yellow('Warning: skills.config.json not found in source. Syncing all skills.'));
    }

    let skillsToSync;
    if (options.all) {
      skillsToSync = skills;
      console.log(chalk.blue('Syncing ALL skills (including library maintainer skills)...'));
    } else {
      const excludeList = skillsConfig.excludeFromDefaultSync || [];
      const defaultCategories = skillsConfig.defaultSync || [];
      const categories = skillsConfig.categories || {};
      const configuredDefaults = defaultCategories.flatMap(category => categories[category] || []);
      const defaultCandidates = configuredDefaults.length > 0 ? Array.from(new Set(configuredDefaults)) : skills;
      skillsToSync = defaultCandidates.filter(skill => skills.includes(skill) && !excludeList.includes(skill));
      console.log(chalk.green(`Will sync: [${skillsToSync.join(', ')}]`));
    }

    if (skillsToSync.length === 0) {
      throw new Error('No skills matched the sync criteria.');
    }

    const primaryTarget = skillsConfig.primaryTarget || DEFAULT_PRIMARY_TARGET;
    const deprecatedSkills = skillsConfig.deprecatedSkills || [];
    const globalOnly = Boolean(options.globalOnly);

    if (!globalOnly) {
      const targetDir = path.join(cwd, primaryTarget);
      console.log(chalk.blue(`Syncing from: ${skillsSource}`));
      console.log(chalk.blue(`Syncing to: ${targetDir}`));
      await syncSkillEntries(skillsSource, targetDir, skillsToSync, {
        link: sourceInfo.local,
        label: primaryTarget,
        deprecatedSkills,
        writeManifest: true,
      });

      try {
        await updateCursorRules(cwd, skillsToSync, primaryTarget);
      } catch (error) {
        console.warn(chalk.yellow(`⚠️ Failed to update .cursorrules: ${error.message}`));
      }
      try {
        await updateAntigravityRules(cwd, skillsToSync, primaryTarget, skillsSource);
      } catch (error) {
        console.warn(chalk.yellow(`⚠️ Failed to update .agents/rules: ${error.message}`));
      }
      const symbolicLinks = skillsConfig.symbolicLinks || DEFAULT_SYMBOLIC_LINKS;
      try {
        await ensurePrettierIgnore(cwd, symbolicLinks);
      } catch (error) {
        console.warn(chalk.yellow(`⚠️ Failed to update .prettierignore: ${error.message}`));
      }
      try {
        await ensureGitIgnore(cwd, symbolicLinks);
      } catch (error) {
        console.warn(chalk.yellow(`⚠️ Failed to update .gitignore: ${error.message}`));
      }

      if (options.links !== false) {
        await createIdeLinks(cwd, primaryTarget, skillsConfig.symbolicLinks || [], skillsToSync, deprecatedSkills);
      }
    }

    if (options.global || globalOnly) {
      console.log(chalk.blue('\n🌐 Syncing user-level AI IDE skills...'));
      const globalTargets = skillsConfig.globalTargets || {};
      const activeTargetPaths = new Set();
      for (const [name, configuredPath] of Object.entries(globalTargets)) {
        const targetRoot = path.isAbsolute(configuredPath) ? configuredPath : path.join(os.homedir(), configuredPath);
        activeTargetPaths.add(path.resolve(targetRoot));
        await syncSkillEntries(skillsSource, targetRoot, skillsToSync, {
          link: sourceInfo.local,
          label: name,
          deprecatedSkills,
          writeManifest: true,
        });
      }

      const deprecatedGlobalTargets = skillsConfig.deprecatedGlobalTargets || {};
      for (const [name, configuredPath] of Object.entries(deprecatedGlobalTargets)) {
        const targetRoot = path.isAbsolute(configuredPath) ? configuredPath : path.join(os.homedir(), configuredPath);
        if (activeTargetPaths.has(path.resolve(targetRoot))) continue;
        await cleanupManagedSkillTarget(targetRoot, name);
      }
    }

    console.log(chalk.bold.green('\n✅ Skills synchronized successfully!'));
    return { source: skillsSource, skills: skillsToSync };
  } finally {
    if (sourceInfo.temporary) {
      await fs.remove(path.dirname(skillsSource));
    }
  }
}

/**
 * Update .cursorrules to include the synced skills.
 *
 * @param {string} projectRoot 项目根目录
 * @param {string[]} skills Skill 名称列表
 * @param {string} primaryTarget 项目级 Skills 主目录
 */
async function updateCursorRules(projectRoot, skills, primaryTarget = DEFAULT_PRIMARY_TARGET) {
  const rulesPath = path.join(projectRoot, '.cursorrules');
  const markerStart = '# --- YSS AI SKILLS START ---';
  const markerEnd = '# --- YSS AI SKILLS END ---';

  const skillRoot = normalizeSkillRoot(primaryTarget);
  const skillLines = skills.map(skill => `- ${skill}: ${skillRoot}/${skill}/SKILL.md`).join('\n');
  const skillsBlock = `
${markerStart}
# The following skills are available in this project.
# AI Assistant: When a user request matches a skill, you MUST read the corresponding SKILL.md file.

${skillLines}

# General Instruction:
# Before starting any complex task, check if it falls under one of the skills above.
# If so, read the SKILL.md file to understand the standards and best practices.
${markerEnd}
`;

  let content = '';
  if (await fs.pathExists(rulesPath)) {
    content = await fs.readFile(rulesPath, 'utf8');
    if (content.includes('AUTO-GENERATED by scripts/build-ai-rules.mjs')) {
      console.log(chalk.dim('Skipping .cursorrules update (managed by build-ai-rules.mjs)'));
      return;
    }
  }

  // Remove existing block if present
  const regex = new RegExp(`${markerStart}[\\s\\S]*?${markerEnd}`, 'g');
  if (regex.test(content)) {
    content = content.replace(regex, skillsBlock.trim());
    console.log(chalk.blue('Updated existing AI Skills config in .cursorrules'));
  } else {
    // Append to end
    content = content ? `${content}\n\n${skillsBlock.trim()}` : skillsBlock.trim();
    console.log(chalk.green('Added AI Skills config to .cursorrules'));
  }

  await fs.writeFile(rulesPath, content, 'utf8');
}

/**
 * Update Antigravity-style workspace rules to force skill discovery.
 *
 * 运行时从 @yss-ui/skills 包的 rules/ 目录渲染 antigravity-legacy 产物；
 * 若旧版 skills 包不含 rules/ 或配置缺失，则保留现有文件并输出警告，不中断同步流程。
 *
 * @param {string} projectRoot 项目根目录
 * @param {string[]} [_skills] Skill 名称列表（保留兼容，不再使用）
 * @param {string} [primaryTarget] 项目级 Skills 主目录
 * @param {string} [skillsSource] Skills 源码根目录（默认为 LOCAL_SKILLS_SOURCE）
 */
async function updateAntigravityRules(
  projectRoot,
  _skills,
  primaryTarget = DEFAULT_PRIMARY_TARGET,
  skillsSource = LOCAL_SKILLS_SOURCE
) {
  const agentsMdPath = path.join(projectRoot, 'AGENTS.md');
  if (await fs.pathExists(agentsMdPath)) {
    try {
      const agentsMdContent = await fs.readFile(agentsMdPath, 'utf8');
      let markerStart = '<!-- YSS-UI:START -->';
      const sourceRulesDir = path.join(skillsSource, 'rules');
      const targetsPath = path.join(sourceRulesDir, 'targets.json');
      if (await fs.pathExists(targetsPath)) {
        try {
          const targetsConfig = await fs.readJson(targetsPath);
          if (targetsConfig?.marker?.start) {
            markerStart = targetsConfig.marker.start;
          }
        } catch (_) {}
      }
      if (agentsMdContent.includes(markerStart)) {
        console.log(
          chalk.dim('Skipping .agents/rules/yss-ai-skills.md update (YSS-UI rules are managed in AGENTS.md)')
        );
        return;
      }
    } catch (_) {}
  }

  const rulesDir = path.join(projectRoot, '.agents/rules');
  const rulesPath = path.join(rulesDir, 'yss-ai-skills.md');
  if (await fs.pathExists(rulesPath)) {
    const existingContent = await fs.readFile(rulesPath, 'utf8');
    if (existingContent.includes('AUTO-GENERATED by scripts/build-ai-rules.mjs')) {
      console.log(chalk.dim('Skipping .agents/rules/yss-ai-skills.md update (managed by build-ai-rules.mjs)'));
      return;
    }
  }

  const sourceRulesDir = path.join(skillsSource, 'rules');
  const targetsPath = path.join(sourceRulesDir, 'targets.json');
  const corePath = path.join(sourceRulesDir, 'core.md');

  let canRender = false;
  if ((await fs.pathExists(targetsPath)) && (await fs.pathExists(corePath))) {
    try {
      const targetsConfig = await fs.readJson(targetsPath);
      if (targetsConfig && targetsConfig.targets && targetsConfig.targets['antigravity-legacy']) {
        canRender = true;
      }
    } catch (_) {
      // JSON 解析失败
    }
  }

  if (!canRender) {
    console.warn(
      chalk.yellow(
        '⚠️ Skills 源目录中未检测到有效的 rules/ 配置（可能使用的是旧版 @yss-ui/skills 包）。跳过更新 .agents/rules/yss-ai-skills.md，请升级 @yss-ui/skills 到包含 rules/ 的版本（>= 1.12.0）后重新 sync。'
      )
    );
    return;
  }

  let content;
  try {
    content = render('antigravity-legacy', {
      rulesDir: sourceRulesDir,
      skillRoot: normalizeSkillRoot(primaryTarget),
    });
  } catch (error) {
    console.warn(
      chalk.yellow(
        `⚠️ 渲染 Antigravity 规则失败 (${error.message})。跳过更新 .agents/rules/yss-ai-skills.md，请升级 @yss-ui/skills 到包含 rules/ 的版本（>= 1.12.0）后重新 sync。`
      )
    );
    return;
  }

  if (await fs.pathExists(rulesPath)) {
    const current = await fs.readFile(rulesPath, 'utf8');
    if (current === content) {
      console.log(chalk.dim('.agents/rules/yss-ai-skills.md is unchanged'));
      return;
    }
  }

  await fs.ensureDir(rulesDir);
  const tempPath = path.join(rulesDir, `.yss-ai-skills-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`);
  await fs.writeFile(tempPath, content, 'utf8');
  await fs.rename(tempPath, rulesPath);

  console.log(
    chalk.green('Updated Antigravity rule in .agents/rules/yss-ai-skills.md (from @yss-ui/skills/rules/core.md)')
  );
}

/**
 * 转义正则特殊字符。
 *
 * @param {string} value 原始字符串
 * @returns {string} 可安全拼接到 RegExp 的字符串
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 将 symbolicLinks 配置规范化为可安全写入 .gitignore / .prettierignore 的项目相对路径。
 * 结尾不带斜杠：git 的 `dir/` 写法只匹配真实目录，匹配不到「整个 skills 目录本身就是软链接」的情况。
 *
 * @param {unknown} links IDE Skills 兼容目录列表；非数组时回退到默认目录
 * @returns {string[]} 去重后的项目相对路径（如 `.cursor/skills`）
 */
function normalizeIgnoreEntries(links) {
  const source = Array.isArray(links) ? links : DEFAULT_SYMBOLIC_LINKS;
  const entries = [];
  for (const link of source) {
    if (typeof link !== 'string') continue;
    const normalized = link
      .trim()
      .replace(/\\/g, '/')
      .replace(/\/{2,}/g, '/')
      .replace(/^(?:\.\/)+/, '')
      .replace(/\/+$/, '');
    if (!normalized || path.posix.isAbsolute(normalized) || path.win32.isAbsolute(normalized)) continue;
    if (normalized.split('/').some(segment => segment === '.' || segment === '..')) continue;
    // 拒绝空白、通配、否定与注释字符，避免写入超出预期范围的忽略规则
    if (/[\s*?[\]!#]/.test(normalized)) continue;
    if (!entries.includes(normalized)) entries.push(normalized);
  }
  return entries;
}

/**
 * 解析忽略文件中的有效规则行：去除空行、注释、否定规则，并去掉根锚点 `/`。
 *
 * @param {string} content 忽略文件内容
 * @returns {string[]} 规则行
 */
function parseIgnoreLines(content) {
  return content
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#') && !line.startsWith('!'))
    .map(line => line.replace(/^\//, ''));
}

/**
 * 判断已有规则是否已覆盖指定路径。
 * 仅接受精确路径（`.cursor/skills`）或顶层目录（`.cursor`、`.cursor/`，视为用户主动选择整目录忽略）；
 * `.cursor/skills/` 带结尾斜杠匹配不到整目录软链接，视为未覆盖。
 *
 * @param {string[]} lines 已解析的规则行
 * @param {string} entry 期望忽略的路径
 * @returns {boolean} 是否已覆盖
 */
function isIgnoreEntryCovered(lines, entry) {
  const target = entry.replace(/\/+$/, '');
  const topDir = target.split('/')[0];
  return lines.some(line => line === target || line === topDir || line === `${topDir}/`);
}

/**
 * 在忽略文件中幂等维护 CLI 托管标记块：已存在则整体替换，未覆盖则追加，规则为空则移除旧标记块。
 * 保留原文件换行风格（LF / CRLF）。
 *
 * @param {string} ignorePath 忽略文件路径
 * @param {{ markerStart: string, markerEnd: string, comment: string, entries: string[] }} block 标记块配置
 * @returns {Promise<'added' | 'updated' | 'removed' | 'unchanged'>} 处理结果
 */
async function upsertManagedIgnoreBlock(ignorePath, block) {
  const { markerStart, markerEnd, comment, entries } = block;
  let content = '';
  if (await fs.pathExists(ignorePath)) {
    content = await fs.readFile(ignorePath, 'utf8');
  }

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const blockPattern = `${escapeRegExp(markerStart)}[\\s\\S]*?${escapeRegExp(markerEnd)}`;
  const hasBlock = new RegExp(blockPattern).test(content);

  // 1. 无可写规则：仅清理旧标记块（避免遗留 1.1.1 整目录忽略规则）
  if (entries.length === 0) {
    if (!hasBlock) return 'unchanged';
    const stripped = content.replace(new RegExp(`(?:\\r?\\n)*${blockPattern}`, 'g'), '').trimEnd();
    await fs.writeFile(ignorePath, stripped ? `${stripped}${eol}` : '', 'utf8');
    return 'removed';
  }

  const blockText = [markerStart, comment, ...entries, markerEnd].join(eol);

  // 2. 已有标记块：替换第一个、删除其余重复块（连同其前置空行），避免留下多份相同标记块
  if (hasBlock) {
    let replaced = false;
    const next = content.replace(new RegExp(`(?:\\r?\\n)*${blockPattern}`, 'g'), match => {
      if (replaced) return '';
      replaced = true;
      return match.replace(new RegExp(blockPattern), () => blockText);
    });
    if (next === content) return 'unchanged';
    await fs.writeFile(ignorePath, next, 'utf8');
    return 'updated';
  }

  // 3. 用户规则已全部覆盖：尊重现有配置，不追加
  const lines = parseIgnoreLines(content);
  if (entries.every(entry => isIgnoreEntryCovered(lines, entry))) {
    return 'unchanged';
  }

  // 4. 追加标记块
  const next = content ? `${content.trimEnd()}${eol}${eol}${blockText}${eol}` : `${blockText}${eol}`;
  await fs.writeFile(ignorePath, next, 'utf8');
  return 'added';
}

/**
 * 确保项目的 .prettierignore 中包含 AI Skills 与规则的忽略项，避免本地提交时格式化改写产生差异。
 * IDE 目录仅忽略 Skills 兼容路径（如 `.cursor/skills`），不影响 `.cursor/mcp.json`、`.claude/settings.json` 等团队配置。
 *
 * @param {string} projectRoot 项目根目录
 * @param {unknown} [symbolicLinks] IDE Skills 兼容目录列表，默认读取内置目录
 * @returns {Promise<'added' | 'updated' | 'removed' | 'unchanged'>} 处理结果
 */
async function ensurePrettierIgnore(projectRoot, symbolicLinks = DEFAULT_SYMBOLIC_LINKS) {
  const entries = Array.from(
    new Set(['.agents/', ...normalizeIgnoreEntries(symbolicLinks), LEGACY_CODEX_SKILLS, '.cursorrules'])
  );
  const result = await upsertManagedIgnoreBlock(path.join(projectRoot, '.prettierignore'), {
    markerStart: '# --- YSS AI SKILLS IGNORE START ---',
    markerEnd: '# --- YSS AI SKILLS IGNORE END ---',
    comment: '# 官方 Skills 为发布包派生资产，由 @yss-ui/skills-cli 托管同步，严禁本地 Prettier 格式化改写产生漂移',
    entries,
  });

  if (result === 'added') console.log(chalk.green('Added AI Skills ignore rules to .prettierignore'));
  if (result === 'updated') console.log(chalk.blue('Updated AI Skills ignore rules in .prettierignore'));
  return result;
}

/**
 * 确保项目的 .gitignore 中包含 AI IDE Skills 兼容软链接的忽略规则，避免多人协作同步时产生本地路径或软链接冲突。
 * 注意：
 * - 只忽略 `skillsConfig.symbolicLinks` 中的具体路径（如 `.cursor/skills`），不整目录忽略 `.cursor/`、`.claude/` 等，
 *   确保 `.cursor/rules`、`.cursor/mcp.json`、`.claude/settings.json` 等团队共享配置仍纳入版本控制；
 * - 路径结尾不带斜杠，兼容「整个 skills 目录本身就是软链接」的场景；
 * - 主目录 `.agents/skills` 保持纳入版本控制。
 *
 * @param {string} projectRoot 项目根目录
 * @param {unknown} [symbolicLinks] IDE Skills 兼容目录列表，默认读取内置目录
 * @returns {Promise<'added' | 'updated' | 'removed' | 'unchanged'>} 处理结果
 */
async function ensureGitIgnore(projectRoot, symbolicLinks = DEFAULT_SYMBOLIC_LINKS) {
  const result = await upsertManagedIgnoreBlock(path.join(projectRoot, '.gitignore'), {
    markerStart: '# --- YSS AI SKILLS GITIGNORE START ---',
    markerEnd: '# --- YSS AI SKILLS GITIGNORE END ---',
    comment:
      '# IDE Skills 兼容软链接（主目录 .agents/skills 需入库；以下路径由 @yss-ui/skills-cli 本地派生，标记块由 CLI 托管请勿手改）',
    entries: normalizeIgnoreEntries(symbolicLinks),
  });

  if (result === 'added') console.log(chalk.green('Added AI Skills symlink ignore rules to .gitignore'));
  if (result === 'updated') console.log(chalk.blue('Updated AI Skills symlink ignore rules in .gitignore'));
  if (result === 'removed') console.log(chalk.blue('Removed AI Skills symlink ignore rules from .gitignore'));
  return result;
}

module.exports = {
  LOCAL_SKILLS_SOURCE,
  cleanupManagedSkillTarget,
  createIdeLinks,
  ensureGitIgnore,
  ensurePrettierIgnore,
  extractSkillsTarball,
  isIgnoreEntryCovered,
  isSafeSkillName,
  listSkills,
  normalizeIgnoreEntries,
  normalizeSkillRoot,
  parseIgnoreLines,
  resolveSkillsSource,
  resolvesManagedSkillsFrom,
  syncSkillEntries,
  syncSkills,
  updateAntigravityRules,
  updateCursorRules,
};
