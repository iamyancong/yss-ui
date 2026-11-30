'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const tar = require('tar');
const test = require('node:test');
const zlib = require('zlib');
const {
  LOCAL_SKILLS_SOURCE,
  cleanupManagedSkillTarget,
  createIdeLinks,
  ensureGitIgnore,
  ensurePrettierIgnore,
  extractSkillsTarball,
  normalizeIgnoreEntries,
  resolveSkillsSource,
  syncSkillEntries,
  syncSkills,
  updateAntigravityRules,
  updateCursorRules,
} = require('./sync');
const { render } = require('./ai-rules');

/**
 * 创建最小可同步 Skill。
 *
 * @param {string} root Skills 根目录
 * @param {string} name Skill 名称
 */
async function createSkill(root, name) {
  const skillDir = path.join(root, name);
  await fs.ensureDir(skillDir);
  await fs.writeFile(path.join(skillDir, 'SKILL.md'), `---\nname: ${name}\ndescription: test\n---\n`, 'utf8');
}

const originalLog = console.log;
const originalWarn = console.warn;

test.beforeEach(() => {
  console.log = () => {};
  console.warn = () => {};
});

test.afterEach(() => {
  console.log = originalLog;
  console.warn = originalWarn;
});

test('用户级同步只替换 YSS 同名项并保留第三方 Skills', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-sync-'));
  const sourceRoot = path.join(tempRoot, 'source');
  const targetRoot = path.join(tempRoot, 'target');

  try {
    await createSkill(sourceRoot, 'frontend-commit');
    await createSkill(targetRoot, 'third-party-skill');
    await createSkill(targetRoot, 'microapp-commit');
    await createSkill(targetRoot, 'page-module-development');

    await syncSkillEntries(sourceRoot, targetRoot, ['frontend-commit'], {
      link: true,
      label: 'test',
      deprecatedSkills: ['microapp-commit', 'page-module-development'],
      writeManifest: true,
    });

    assert.equal(await fs.pathExists(path.join(targetRoot, 'third-party-skill/SKILL.md')), true);
    assert.equal(await fs.pathExists(path.join(targetRoot, 'microapp-commit')), false);
    assert.equal(await fs.pathExists(path.join(targetRoot, 'page-module-development')), false);
    assert.equal(await fs.pathExists(path.join(targetRoot, 'frontend-commit/SKILL.md')), true);

    const manifest = await fs.readJson(path.join(targetRoot, '.yss-skills-manifest.json'));
    assert.deepEqual(manifest.skills, ['frontend-commit']);
    assert.equal(manifest.mode, os.platform() === 'win32' ? 'copy' : 'link');
  } finally {
    await fs.remove(tempRoot);
  }
});

test('项目级 IDE 目录已有第三方 Skills 时不会被整目录覆盖', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-project-links-'));
  const primaryRoot = path.join(tempRoot, '.agents/skills');
  const legacyRoot = path.join(tempRoot, '.agent/skills');

  try {
    await createSkill(primaryRoot, 'frontend-commit');
    await createSkill(legacyRoot, 'third-party-skill');
    await createSkill(legacyRoot, 'page-module-development');

    const warnings = [];
    console.warn = message => warnings.push(String(message));
    await createIdeLinks(
      tempRoot,
      '.agents/skills',
      ['.agent/skills'],
      ['frontend-commit'],
      ['microapp-commit', 'page-module-development']
    );

    // 第三方 Skill 会随 .agent/skills 一起被 .gitignore 忽略，需提示迁移到主目录
    assert.equal(
      warnings.some(message => message.includes('third-party-skill') && message.includes('.agents/skills')),
      true
    );
    assert.equal(await fs.pathExists(path.join(legacyRoot, 'third-party-skill/SKILL.md')), true);
    assert.equal(await fs.pathExists(path.join(legacyRoot, 'page-module-development')), false);
    assert.equal(await fs.pathExists(path.join(legacyRoot, 'frontend-commit/SKILL.md')), true);
    assert.equal(
      await fs.realpath(path.join(legacyRoot, 'frontend-commit')),
      await fs.realpath(path.join(primaryRoot, 'frontend-commit'))
    );
    const manifest = await fs.readJson(path.join(legacyRoot, '.yss-skills-manifest.json'));
    assert.equal(manifest.source, os.platform() === 'win32' ? '@yss-ui/skills' : '../../.agents/skills');
    assert.equal(path.isAbsolute(manifest.source), false);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('旧版整目录链接通过 .agent/skills 间接到达主目录时保持兼容', { skip: os.platform() === 'win32' }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-legacy-root-link-'));
  const primaryRoot = path.join(tempRoot, '.agents/skills');
  const legacyRoot = path.join(tempRoot, '.agent/skills');
  const cursorRoot = path.join(tempRoot, '.cursor/skills');

  try {
    await createSkill(primaryRoot, 'frontend-commit');
    await fs.ensureDir(path.dirname(cursorRoot));
    await fs.symlink('../.agent/skills', cursorRoot, 'dir');

    await createIdeLinks(tempRoot, '.agents/skills', ['.agent/skills', '.cursor/skills'], ['frontend-commit'], []);

    assert.equal((await fs.lstat(cursorRoot)).isSymbolicLink(), true);
    assert.equal(
      await fs.realpath(path.join(cursorRoot, 'frontend-commit')),
      await fs.realpath(path.join(primaryRoot, 'frontend-commit'))
    );
    assert.equal((await fs.lstat(path.join(legacyRoot, 'frontend-commit'))).isSymbolicLink(), true);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('废弃用户级目录只清理清单中的 YSS Skills', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-legacy-global-'));
  const targetRoot = path.join(tempRoot, '.codex/skills');
  const outsideRoot = path.join(tempRoot, 'outside-skill');

  try {
    await createSkill(targetRoot, 'frontend-commit');
    await createSkill(targetRoot, 'microapp-commit');
    await createSkill(targetRoot, 'third-party-skill');
    await createSkill(tempRoot, 'outside-skill');
    await fs.writeJson(path.join(targetRoot, '.yss-skills-manifest.json'), {
      source: '@yss-ui/skills',
      mode: 'copy',
      skills: ['frontend-commit', 'microapp-commit', '../../outside-skill'],
    });

    const removed = await cleanupManagedSkillTarget(targetRoot, 'codexLegacy');

    assert.equal(removed, 2);
    assert.equal(await fs.pathExists(path.join(targetRoot, 'frontend-commit')), false);
    assert.equal(await fs.pathExists(path.join(targetRoot, 'microapp-commit')), false);
    assert.equal(await fs.pathExists(path.join(targetRoot, 'third-party-skill/SKILL.md')), true);
    assert.equal(await fs.pathExists(path.join(outsideRoot, 'SKILL.md')), true);
    assert.equal(await fs.pathExists(path.join(targetRoot, '.yss-skills-manifest.json')), false);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('生成的项目规则统一引用 .agents/skills 主目录', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-generated-rules-'));

  try {
    await updateCursorRules(tempRoot, ['frontend-commit'], '.agents/skills');
    await updateAntigravityRules(tempRoot, ['frontend-commit'], '.agents/skills');

    const cursorRules = await fs.readFile(path.join(tempRoot, '.cursorrules'), 'utf8');
    const agentRules = await fs.readFile(path.join(tempRoot, '.agents/rules/yss-ai-skills.md'), 'utf8');

    assert.match(cursorRules, /\.agents\/skills\/frontend-commit\/SKILL\.md/);
    assert.match(agentRules, /\.agents\/skills\/yss-ui-business-page-generation\/SKILL\.md/);
    assert.match(agentRules, /^---\s*\ntrigger:\s*always_on\s*\n---/);
    assert.equal(cursorRules.includes('.agent/skills/'), false);
    assert.equal(agentRules.includes('.agent/skills/'), false);
    assert.equal(agentRules.includes('{{'), false);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('--local 项目级主目录直接链接 monorepo 单一事实源', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-local-primary-'));
  const previousCwd = process.cwd();

  try {
    process.chdir(tempRoot);
    await syncSkills({ local: true, links: false });

    const skillPath = path.join(tempRoot, '.agents/skills/api-integration');
    const manifest = await fs.readJson(path.join(tempRoot, '.agents/skills/.yss-skills-manifest.json'));

    assert.equal((await fs.lstat(skillPath)).isSymbolicLink(), os.platform() !== 'win32');
    assert.equal(manifest.mode, os.platform() === 'win32' ? 'copy' : 'link');
    assert.equal(await fs.pathExists(path.join(skillPath, 'SKILL.md')), true);
  } finally {
    process.chdir(previousCwd);
    await fs.remove(tempRoot);
  }
});

test('--local 始终解析到 monorepo 的 packages/skills 单一事实源', async () => {
  const sourceInfo = await resolveSkillsSource({ local: true });

  assert.equal(sourceInfo.local, true);
  assert.equal(sourceInfo.temporary, false);
  assert.equal(path.basename(sourceInfo.source), 'skills');
  assert.equal(await fs.pathExists(path.join(sourceInfo.source, 'skills.config.json')), true);
});

test('ensurePrettierIgnore 自动为项目创建或补齐 .prettierignore 规则且保证幂等', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-prettierignore-'));
  const ignorePath = path.join(tempRoot, '.prettierignore');

  try {
    // 1. 不存在文件时自动创建
    await ensurePrettierIgnore(tempRoot);
    let content = await fs.readFile(ignorePath, 'utf8');
    assert.equal(content.includes('.agents/'), true);
    assert.equal(content.includes('.cursorrules'), true);

    // 2. 再次执行具有幂等性
    await ensurePrettierIgnore(tempRoot);
    const contentSecond = await fs.readFile(ignorePath, 'utf8');
    assert.equal(contentSecond, content);

    // 3. 原有文件已有其他内容但漏掉某些 AI 目录时，能安全补齐
    await fs.writeFile(ignorePath, 'dist/\nnode_modules/\n.agents/skills/\n', 'utf8');
    await ensurePrettierIgnore(tempRoot);
    content = await fs.readFile(ignorePath, 'utf8');
    assert.equal(content.includes('dist/'), true);
    assert.equal(content.includes('.cursorrules'), true);
    assert.match(content, /^\.cursor\/skills$/m);
    assert.match(content, /^\.codex\/skills$/m);
    assert.doesNotMatch(content, /^\.(?:agent|cursor|claude|trae|codex)\/$/m);

    // 4. 旧版整目录标记块自动迁移为只忽略 skills 兼容路径，保留 .cursor/mcp.json 等可被格式化
    await fs.writeFile(
      ignorePath,
      'dist/\n\n# --- YSS AI SKILLS IGNORE START ---\n# old\n.agents/\n.agent/\n.cursor/\n.claude/\n.trae/\n.codex/\n.cursorrules\n# --- YSS AI SKILLS IGNORE END ---\n',
      'utf8'
    );
    await ensurePrettierIgnore(tempRoot);
    content = await fs.readFile(ignorePath, 'utf8');
    assert.match(content, /^\.agents\/$/m);
    assert.match(content, /^\.claude\/skills$/m);
    assert.doesNotMatch(content, /^\.(?:agent|cursor|claude|trae|codex)\/$/m);
  } finally {
    await fs.remove(tempRoot);
  }
});

/**
 * 判断当前环境是否可用 git，用于真实验证 .gitignore 语义。
 *
 * @returns {boolean} 是否可用
 */
function hasGit() {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * 读取 git 视角下的未跟踪路径（已被忽略的路径不会出现）。
 *
 * @param {string} cwd 仓库目录
 * @returns {string[]} 未跟踪路径
 */
function listUntracked(cwd) {
  return execFileSync('git', ['-c', 'core.quotePath=false', 'status', '--porcelain', '--untracked-files=all'], {
    cwd,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(line => line.startsWith('?? '))
    .map(line => line.slice(3).trim());
}

/** 1.1.1 写入的整目录忽略标记块，用于迁移回归 */
const LEGACY_GITIGNORE_BLOCK = [
  '# --- YSS AI SKILLS GITIGNORE START ---',
  '# IDE Skills 软链接派生目录（主目录为 .agents/skills，软链接目录由 @yss-ui/skills-cli 本地派生请勿提交）',
  '.agent/',
  '.cursor/',
  '.claude/',
  '.trae/',
  '# --- YSS AI SKILLS GITIGNORE END ---',
].join('\n');

const canTestGitSymlinks = os.platform() !== 'win32' && hasGit();

test(
  'ensureGitIgnore 只忽略 IDE skills 兼容路径，团队共享配置仍纳入版本控制 (#60)',
  { skip: !canTestGitSymlinks },
  async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-gitignore-git-'));

    try {
      execFileSync('git', ['init', '-q'], { cwd: tempRoot });
      await createSkill(path.join(tempRoot, '.agents/skills'), 'frontend-commit');
      // 团队共享配置
      await fs.outputFile(path.join(tempRoot, '.cursor/rules/team.mdc'), 'x\n');
      await fs.outputFile(path.join(tempRoot, '.cursor/mcp.json'), '{}\n');
      await fs.outputFile(path.join(tempRoot, '.claude/settings.json'), '{}\n');
      await fs.outputFile(path.join(tempRoot, '.trae/rules/team.md'), 'x\n');
      await fs.outputFile(path.join(tempRoot, '.agent/workflows/release.md'), 'x\n');
      // 当前结构：真实目录 + 逐 Skill 软链接 + manifest
      await createIdeLinks(
        tempRoot,
        '.agents/skills',
        ['.cursor/skills', '.claude/skills', '.agent/skills'],
        ['frontend-commit'],
        []
      );
      // 旧结构：整个 skills 目录本身就是软链接
      await fs.symlink('../.agents/skills', path.join(tempRoot, '.trae/skills'), 'dir');

      await fs.writeFile(path.join(tempRoot, '.gitignore'), `node_modules/\n\n${LEGACY_GITIGNORE_BLOCK}\n`, 'utf8');
      assert.equal(await ensureGitIgnore(tempRoot), 'updated');

      const content = await fs.readFile(path.join(tempRoot, '.gitignore'), 'utf8');
      assert.match(content, /^node_modules\/$/m);
      for (const entry of ['.agent/skills', '.cursor/skills', '.claude/skills', '.trae/skills']) {
        assert.equal(content.split('\n').includes(entry), true, `${entry} 应写入且不带结尾斜杠`);
      }
      assert.doesNotMatch(content, /^\.(?:agent|cursor|claude|trae)\/\s*$/m);

      const untracked = listUntracked(tempRoot);
      for (const shared of [
        '.cursor/rules/team.mdc',
        '.cursor/mcp.json',
        '.claude/settings.json',
        '.trae/rules/team.md',
        '.agent/workflows/release.md',
        '.agents/skills/frontend-commit/SKILL.md',
      ]) {
        assert.equal(untracked.includes(shared), true, `${shared} 不应被忽略`);
      }
      assert.equal(
        untracked.some(file => /^\.(?:agent|cursor|claude|trae)\/skills/.test(file)),
        false,
        `skills 兼容路径应全部被忽略，实际未跟踪：${untracked.join(', ')}`
      );
    } finally {
      await fs.remove(tempRoot);
    }
  }
);

test('ensureGitIgnore 在 monorepo 子包执行时规则锚定到子包目录', { skip: !canTestGitSymlinks }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-gitignore-monorepo-'));
  const appRoot = path.join(tempRoot, 'packages/app');

  try {
    execFileSync('git', ['init', '-q'], { cwd: tempRoot });
    await createSkill(path.join(appRoot, '.agents/skills'), 'frontend-commit');
    await fs.outputFile(path.join(appRoot, '.cursor/rules/team.mdc'), 'x\n');
    await createIdeLinks(appRoot, '.agents/skills', ['.cursor/skills'], ['frontend-commit'], []);
    await fs.outputFile(path.join(tempRoot, '.cursor/skills/root-skill/SKILL.md'), 'x\n');

    await ensureGitIgnore(appRoot, ['.cursor/skills']);

    const untracked = listUntracked(tempRoot);
    assert.equal(untracked.includes('packages/app/.cursor/rules/team.mdc'), true);
    assert.equal(untracked.includes('.cursor/skills/root-skill/SKILL.md'), true);
    assert.equal(
      untracked.some(file => file.startsWith('packages/app/.cursor/skills')),
      false
    );
  } finally {
    await fs.remove(tempRoot);
  }
});

test('ensureGitIgnore 覆盖判断：尊重用户整目录规则，带斜杠或否定规则视为未覆盖', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-gitignore-cover-'));
  const ignorePath = path.join(tempRoot, '.gitignore');

  try {
    // 1. 不存在 .gitignore 时创建，再次执行保持幂等
    assert.equal(await ensureGitIgnore(tempRoot), 'added');
    const created = await fs.readFile(ignorePath, 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot), 'unchanged');
    assert.equal(await fs.readFile(ignorePath, 'utf8'), created);

    // 2. 用户主动整目录忽略：尊重现有配置，不追加
    const userWholeDirs = 'node_modules/\n.agent/\n.cursor\n/.claude/\n.trae/\n';
    await fs.writeFile(ignorePath, userWholeDirs, 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot), 'unchanged');
    assert.equal(await fs.readFile(ignorePath, 'utf8'), userWholeDirs);

    // 3. 精确路径（含根锚点）已覆盖
    const exact = '/.agent/skills\n.cursor/skills\n.claude/skills\n.trae/skills\n';
    await fs.writeFile(ignorePath, exact, 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot), 'unchanged');

    // 4. 带结尾斜杠匹配不到整目录软链接，需补齐标记块
    await fs.writeFile(ignorePath, '.agent/skills/\n.cursor/skills/\n.claude/skills/\n.trae/skills/\n', 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot), 'added');
    assert.match(await fs.readFile(ignorePath, 'utf8'), /^\.cursor\/skills$/m);

    // 5. 否定规则与注释不算覆盖
    await fs.writeFile(
      ignorePath,
      '# .cursor/skills\n!.agent/skills\n.cursor/skills\n.claude/skills\n.trae/skills\n',
      'utf8'
    );
    assert.equal(await ensureGitIgnore(tempRoot), 'added');

    // 6. 本仓库根 .gitignore 已按 */skills 配置，执行 --local 同步时不应追加标记块
    const repoIgnore = await fs.readFile(path.resolve(__dirname, '../../../.gitignore'), 'utf8');
    await fs.writeFile(ignorePath, repoIgnore, 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot), 'unchanged');
  } finally {
    await fs.remove(tempRoot);
  }
});

test('ensureGitIgnore 保留 CRLF 换行，并在无兼容目录时清理旧标记块', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-gitignore-eol-'));
  const ignorePath = path.join(tempRoot, '.gitignore');

  try {
    await fs.writeFile(ignorePath, 'node_modules/\r\ndist/\r\n', 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot), 'added');
    const content = await fs.readFile(ignorePath, 'utf8');
    assert.equal(content.replace(/\r\n/g, '').includes('\n'), false, '不应混入 LF');
    assert.match(content, /\r\n\.cursor\/skills\r\n/);

    // symbolicLinks 显式为空：移除 1.1.1 遗留的整目录标记块，保留用户规则
    await fs.writeFile(ignorePath, `node_modules/\n\n${LEGACY_GITIGNORE_BLOCK}\ndist/\n`, 'utf8');
    assert.equal(await ensureGitIgnore(tempRoot, []), 'removed');
    const stripped = await fs.readFile(ignorePath, 'utf8');
    assert.equal(stripped.includes('YSS AI SKILLS'), false);
    assert.doesNotMatch(stripped, /^\.cursor\/$/m);
    assert.match(stripped, /^node_modules\/$/m);
    assert.match(stripped, /^dist\/$/m);
    assert.equal(await ensureGitIgnore(tempRoot, []), 'unchanged');
  } finally {
    await fs.remove(tempRoot);
  }
});

test('ensureGitIgnore 存在多个重复标记块时只保留一份并维持原位置', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-gitignore-dup-'));
  const ignorePath = path.join(tempRoot, '.gitignore');

  try {
    await fs.writeFile(
      ignorePath,
      `node_modules/\n\n${LEGACY_GITIGNORE_BLOCK}\ndist/\n\n${LEGACY_GITIGNORE_BLOCK}\n\ncoverage/\n${LEGACY_GITIGNORE_BLOCK}\n`,
      'utf8'
    );
    assert.equal(await ensureGitIgnore(tempRoot), 'updated');

    const content = await fs.readFile(ignorePath, 'utf8');
    assert.equal(content.match(/# --- YSS AI SKILLS GITIGNORE START ---/g).length, 1);
    assert.equal(content.match(/# --- YSS AI SKILLS GITIGNORE END ---/g).length, 1);
    assert.doesNotMatch(content, /^\.cursor\/$/m);
    // 新标记块保留在第一个旧块的位置，用户规则顺序不变
    const order = ['node_modules/', '# --- YSS AI SKILLS GITIGNORE START ---', 'dist/', 'coverage/'].map(text =>
      content.indexOf(text)
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order
    );
    assert.equal(order.includes(-1), false);

    // 二次执行幂等
    assert.equal(await ensureGitIgnore(tempRoot), 'unchanged');
    assert.equal(await fs.readFile(ignorePath, 'utf8'), content);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('normalizeIgnoreEntries 规范化 symbolicLinks 并拒绝越界或通配路径', () => {
  assert.deepEqual(
    normalizeIgnoreEntries([
      './.cursor/skills/',
      '.claude\\skills',
      '.trae//skills',
      '.cursor/skills',
      '/abs/skills',
      'C:\\abs\\skills',
      '../escape/skills',
      '.agent/./skills',
      '.agent/*',
      '!.agent/skills',
      'has space/skills',
      '',
      1,
    ]),
    ['.cursor/skills', '.claude/skills', '.trae/skills']
  );
  assert.deepEqual(normalizeIgnoreEntries(undefined), [
    '.agent/skills',
    '.cursor/skills',
    '.claude/skills',
    '.trae/skills',
  ]);
  assert.deepEqual(normalizeIgnoreEntries([]), []);
});

test('默认同步（未指定 --all）包含 yss-create-microapp', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-default-sync-'));
  const previousCwd = process.cwd();

  try {
    process.chdir(tempRoot);
    await syncSkills({ local: true, links: false });

    const createSkillPath = path.join(tempRoot, '.agents/skills/yss-create-microapp/SKILL.md');
    assert.equal(await fs.pathExists(createSkillPath), true);

    const manifest = await fs.readJson(path.join(tempRoot, '.agents/skills/.yss-skills-manifest.json'));
    assert.equal(manifest.skills.includes('yss-create-microapp'), true);
  } finally {
    process.chdir(previousCwd);
    await fs.remove(tempRoot);
  }
});

test('含 AUTO-GENERATED 标记时 updateCursorRules 与 updateAntigravityRules 跳过更新保持内容不变', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-autogen-test-'));

  try {
    const cursorrulesPath = path.join(tempRoot, '.cursorrules');
    const autoGenCursorrules =
      '<!-- AUTO-GENERATED by scripts/build-ai-rules.mjs from packages/skills/rules/ — DO NOT EDIT. Run: pnpm build:ai-rules -->\n\n# Cursor Rules';
    await fs.writeFile(cursorrulesPath, autoGenCursorrules, 'utf8');

    await updateCursorRules(tempRoot, ['test-skill']);
    const afterCursorrules = await fs.readFile(cursorrulesPath, 'utf8');
    assert.equal(afterCursorrules, autoGenCursorrules);

    const agyRulesPath = path.join(tempRoot, '.agents/rules/yss-ai-skills.md');
    await fs.ensureDir(path.dirname(agyRulesPath));
    const autoGenAgy =
      '---\ntrigger: always_on\n---\n\n<!-- AUTO-GENERATED by scripts/build-ai-rules.mjs from packages/skills/rules/ — DO NOT EDIT. Run: pnpm build:ai-rules -->\n\n# AGY Rules';
    await fs.writeFile(agyRulesPath, autoGenAgy, 'utf8');

    await updateAntigravityRules(tempRoot, ['test-skill']);
    const afterAgy = await fs.readFile(agyRulesPath, 'utf8');
    assert.equal(afterAgy, autoGenAgy);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('updateAntigravityRules 生成内容与 render(antigravity-legacy) 一致且不含 AUTO-GENERATED/Available Skills', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-agy-legacy-test-'));

  try {
    await updateAntigravityRules(tempRoot, [], '.agents/skills', LOCAL_SKILLS_SOURCE);
    const agentRules = await fs.readFile(path.join(tempRoot, '.agents/rules/yss-ai-skills.md'), 'utf8');

    const expected = render('antigravity-legacy', {
      rulesDir: path.join(LOCAL_SKILLS_SOURCE, 'rules'),
      skillRoot: '.agents/skills',
    });

    assert.equal(agentRules, expected);
    assert.equal(agentRules.includes('AUTO-GENERATED by scripts/build-ai-rules.mjs'), false);
    assert.equal(agentRules.includes('Available Skills'), false);
    assert.match(agentRules, /^---\s*\ntrigger:\s*always_on\s*\n---/);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('updateAntigravityRules 支持自定义 primaryTarget 路径前缀', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-custom-primary-'));

  try {
    await updateAntigravityRules(tempRoot, [], 'custom/skills/', LOCAL_SKILLS_SOURCE);
    const agentRules = await fs.readFile(path.join(tempRoot, '.agents/rules/yss-ai-skills.md'), 'utf8');

    assert.match(agentRules, /custom\/skills\/yss-ui-business-page-generation\/SKILL\.md/);
    assert.equal(agentRules.includes('.agents/skills/'), false);
    assert.equal(agentRules.includes('{{'), false);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('旧版 skills 包回退：不含 rules/ 时保留原内容或不建文件，并给出警告且不抛错', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-legacy-fallback-'));
  const legacySkillsDir = path.join(tempRoot, 'legacy-skills');
  await fs.ensureDir(legacySkillsDir);

  const warnings = [];
  console.warn = message => warnings.push(String(message));

  try {
    const rulesPath = path.join(tempRoot, '.agents/rules/yss-ai-skills.md');

    // 1. 目标文件不存在时，不创建文件，并输出警告
    await updateAntigravityRules(tempRoot, [], '.agents/skills', legacySkillsDir);
    assert.equal(await fs.pathExists(rulesPath), false);
    assert.equal(
      warnings.some(msg => msg.includes('>= 1.12.0')),
      true
    );

    // 2. 目标文件已存在时，保留原内容，并输出警告
    warnings.length = 0;
    await fs.ensureDir(path.dirname(rulesPath));
    const oldContent = '# Legacy Custom Rule';
    await fs.writeFile(rulesPath, oldContent, 'utf8');

    await updateAntigravityRules(tempRoot, [], '.agents/skills', legacySkillsDir);
    assert.equal(await fs.readFile(rulesPath, 'utf8'), oldContent);
    assert.equal(
      warnings.some(msg => msg.includes('>= 1.12.0')),
      true
    );
  } finally {
    await fs.remove(tempRoot);
  }
});

test('targets.json 缺少 target 或 core.md 为空时安全回退并输出警告', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-bad-rules-'));
  const badSkillsDir = path.join(tempRoot, 'bad-skills');
  const badRulesDir = path.join(badSkillsDir, 'rules');
  await fs.ensureDir(badRulesDir);

  const warnings = [];
  console.warn = message => warnings.push(String(message));

  try {
    const rulesPath = path.join(tempRoot, '.agents/rules/yss-ai-skills.md');
    await fs.ensureDir(path.dirname(rulesPath));
    await fs.writeFile(rulesPath, '# Existing Content', 'utf8');

    // 1. targets.json 缺少 antigravity-legacy target
    await fs.writeJson(path.join(badRulesDir, 'targets.json'), {
      marker: { start: '/* a */', end: '/* b */' },
      targets: { other: { mode: 'file', sources: ['core.md'] } },
    });
    await fs.writeFile(path.join(badRulesDir, 'core.md'), '# Core', 'utf8');

    await updateAntigravityRules(tempRoot, [], '.agents/skills', badSkillsDir);
    assert.equal(await fs.readFile(rulesPath, 'utf8'), '# Existing Content');
    assert.equal(
      warnings.some(msg => msg.includes('>= 1.12.0')),
      true
    );

    // 2. targets.json 包含 target，但 core.md 为空（render 抛错）
    warnings.length = 0;
    await fs.writeJson(path.join(badRulesDir, 'targets.json'), {
      marker: { start: '/* a */', end: '/* b */' },
      targets: { 'antigravity-legacy': { mode: 'file', sources: ['core.md'] } },
    });
    await fs.writeFile(path.join(badRulesDir, 'core.md'), '   \n  \n', 'utf8');

    await updateAntigravityRules(tempRoot, [], '.agents/skills', badSkillsDir);
    assert.equal(await fs.readFile(rulesPath, 'utf8'), '# Existing Content');
    assert.equal(
      warnings.some(msg => msg.includes('渲染 Antigravity 规则失败') && msg.includes('>= 1.12.0')),
      true
    );
  } finally {
    await fs.remove(tempRoot);
  }
});

test('updateAntigravityRules 具有幂等性，内容不变时不重复写入', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-idempotent-'));
  const logs = [];
  console.log = message => logs.push(String(message));

  try {
    await updateAntigravityRules(tempRoot, [], '.agents/skills', LOCAL_SKILLS_SOURCE);
    const rulesPath = path.join(tempRoot, '.agents/rules/yss-ai-skills.md');
    const firstStat = await fs.stat(rulesPath);
    const firstContent = await fs.readFile(rulesPath, 'utf8');

    logs.length = 0;
    await updateAntigravityRules(tempRoot, [], '.agents/skills', LOCAL_SKILLS_SOURCE);
    const secondStat = await fs.stat(rulesPath);
    const secondContent = await fs.readFile(rulesPath, 'utf8');

    assert.equal(firstContent, secondContent);
    assert.equal(firstStat.mtimeMs, secondStat.mtimeMs);
    assert.equal(
      logs.some(msg => msg.includes('is unchanged')),
      true
    );
  } finally {
    await fs.remove(tempRoot);
  }
});

test('syncSkills({ local: true, links: false }) 端到端同步生成符合预期的 .agents/rules/yss-ai-skills.md', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-e2e-sync-'));
  const previousCwd = process.cwd();

  try {
    process.chdir(tempRoot);
    await syncSkills({ local: true, links: false });

    const rulesPath = path.join(tempRoot, '.agents/rules/yss-ai-skills.md');
    assert.equal(await fs.pathExists(rulesPath), true);
    const content = await fs.readFile(rulesPath, 'utf8');

    const expected = render('antigravity-legacy', {
      rulesDir: path.join(LOCAL_SKILLS_SOURCE, 'rules'),
      skillRoot: '.agents/skills',
    });
    assert.equal(content, expected);
  } finally {
    process.chdir(previousCwd);
    await fs.remove(tempRoot);
  }
});

test('AGENTS.md 含标记块时跳过 updateAntigravityRules，不创建新文件且保留已有内容', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-agents-md-skip-'));
  const originalLog = console.log;
  const logs = [];
  console.log = message => logs.push(String(message));

  try {
    const agentsMdPath = path.join(tempRoot, 'AGENTS.md');
    await fs.writeFile(agentsMdPath, '# My Project\n\n<!-- YSS-UI:START -->\n# Rules\n<!-- YSS-UI:END -->\n', 'utf8');

    const rulesPath = path.join(tempRoot, '.agents/rules/yss-ai-skills.md');

    // 1. .agents/rules 文件不存在时：跳过，不创建文件
    await updateAntigravityRules(tempRoot, [], '.agents/skills', LOCAL_SKILLS_SOURCE);
    assert.equal(await fs.pathExists(rulesPath), false);
    assert.equal(
      logs.some(msg => msg.includes('YSS-UI rules are managed in AGENTS.md')),
      true
    );

    // 2. .agents/rules 文件已存在时：跳过，保留原有内容
    logs.length = 0;
    await fs.ensureDir(path.dirname(rulesPath));
    const existingRules = '# Existing Antigravity Rules';
    await fs.writeFile(rulesPath, existingRules, 'utf8');

    await updateAntigravityRules(tempRoot, [], '.agents/skills', LOCAL_SKILLS_SOURCE);
    assert.equal(await fs.readFile(rulesPath, 'utf8'), existingRules);
    assert.equal(
      logs.some(msg => msg.includes('YSS-UI rules are managed in AGENTS.md')),
      true
    );
  } finally {
    console.log = originalLog;
    await fs.remove(tempRoot);
  }
});

/**
 * 构造原始 ustar gzip 压缩包，用于测试路径穿越、绝对路径、符号链接逃逸与损坏校验和等边界场景。
 *
 * @param {Array<{ name: string, content?: string, type?: string, linkname?: string, mode?: string, corruptChecksum?: boolean }>} entries 条目列表
 * @returns {Buffer} gzip 压缩后的 tar 数据
 */
function buildRawTarGz(entries) {
  const blocks = [];
  for (const entry of entries) {
    const body = Buffer.from(entry.content || '', 'utf8');
    const header = Buffer.alloc(512, 0);
    header.write(entry.name, 0, 100, 'utf8');
    header.write(`${entry.mode || '0000644'}\0`, 100, 8, 'utf8');
    header.write('0000000\0', 108, 8, 'utf8');
    header.write('0000000\0', 116, 8, 'utf8');
    header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'utf8');
    header.write(
      `${Math.floor(Date.now() / 1000)
        .toString(8)
        .padStart(11, '0')}\0`,
      136,
      12,
      'utf8'
    );
    header.write('        ', 148, 8, 'utf8');
    header.write(entry.type || '0', 156, 1, 'utf8');
    if (entry.linkname) {
      header.write(entry.linkname, 157, 100, 'utf8');
    }
    header.write('ustar\0', 257, 6, 'utf8');
    header.write('00', 263, 2, 'utf8');

    let checksum = 0;
    for (let i = 0; i < 512; i += 1) {
      checksum += header[i];
    }
    if (entry.corruptChecksum) {
      checksum += 123;
    }
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'utf8');

    blocks.push(header);
    if (body.length > 0) {
      const padding = (512 - (body.length % 512)) % 512;
      blocks.push(body, Buffer.alloc(padding, 0));
    }
  }
  blocks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(blocks));
}

test('extractSkillsTarball 正常解压 tarball，保留目录结构、权限并支持 strip 与 filter', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-tar-ok-'));
  const srcRoot = path.join(tempRoot, 'src');
  const tarballPath = path.join(tempRoot, 'skills.tgz');
  const extractDir = path.join(tempRoot, 'extract');
  const strippedDir = path.join(tempRoot, 'stripped');

  try {
    await createSkill(path.join(srcRoot, 'package'), 'api-integration');
    await fs.writeJson(path.join(srcRoot, 'package/skills.config.json'), { primaryTarget: '.agents/skills' });
    const scriptPath = path.join(srcRoot, 'package/api-integration/run.sh');
    await fs.writeFile(scriptPath, '#!/bin/sh\necho ok\n', 'utf8');
    if (os.platform() !== 'win32') {
      await fs.chmod(scriptPath, 0o755);
    }

    await tar.create({ gzip: true, file: tarballPath, cwd: srcRoot }, ['package']);

    // 默认解压（保留 package/ 根目录）
    await extractSkillsTarball(tarballPath, extractDir);
    assert.equal(await fs.pathExists(path.join(extractDir, 'package/api-integration/SKILL.md')), true);
    const config = await fs.readJson(path.join(extractDir, 'package/skills.config.json'));
    assert.equal(config.primaryTarget, '.agents/skills');
    if (os.platform() !== 'win32') {
      const stat = await fs.stat(path.join(extractDir, 'package/api-integration/run.sh'));
      assert.equal(Boolean(stat.mode & 0o111), true, '可执行权限应保持');
    }

    // 支持 strip 与 filter 选项
    await extractSkillsTarball(tarballPath, strippedDir, {
      strip: 1,
      filter: entryPath => !entryPath.endsWith('run.sh'),
    });
    assert.equal(await fs.pathExists(path.join(strippedDir, 'api-integration/SKILL.md')), true);
    assert.equal(await fs.pathExists(path.join(strippedDir, 'api-integration/run.sh')), false);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('extractSkillsTarball 拦截路径穿越、绝对路径与符号链接逃逸，不向目标目录外写入文件', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-tar-traversal-'));

  try {
    // 1. 相对路径穿越（..）
    const relTarget = path.join(tempRoot, 'rel/inner');
    const relTarball = path.join(tempRoot, 'rel-traversal.tgz');
    await fs.writeFile(
      relTarball,
      buildRawTarGz([
        { name: 'package/ok.txt', content: 'ok' },
        { name: '../escape.txt', content: 'evil' },
        { name: 'package/../../escape2.txt', content: 'evil2' },
      ])
    );
    await assert.rejects(() => extractSkillsTarball(relTarball, relTarget), /TAR_ENTRY_ERROR|\.\./);
    assert.equal(await fs.pathExists(path.join(tempRoot, 'rel/escape.txt')), false);
    assert.equal(await fs.pathExists(path.join(tempRoot, 'escape2.txt')), false);

    // 2. 绝对路径条目
    const absProbe = path.join(tempRoot, 'abs-should-not-exist.txt');
    const absTarget = path.join(tempRoot, 'abs/inner');
    const absTarball = path.join(tempRoot, 'abs-path.tgz');
    await fs.writeFile(absTarball, buildRawTarGz([{ name: absProbe.replace(/\\/g, '/'), content: 'evil' }]));
    await assert.rejects(() => extractSkillsTarball(absTarball, absTarget), /TAR_ENTRY_INFO|absolute/);
    assert.equal(await fs.pathExists(absProbe), false);

    // 3. 符号链接逃逸
    const symTarget = path.join(tempRoot, 'sym/a/b');
    const symTarball = path.join(tempRoot, 'sym-escape.tgz');
    await fs.writeFile(
      symTarball,
      buildRawTarGz([
        { name: 'package/link', type: '2', linkname: '../..' },
        { name: 'package/link/pwn.txt', content: 'pwn' },
      ])
    );
    await assert.rejects(() => extractSkillsTarball(symTarball, symTarget), /TAR_ENTRY_ERROR|escapes/);
    assert.equal(await fs.pathExists(path.join(tempRoot, 'sym/pwn.txt')), false);
    assert.equal(await fs.pathExists(path.join(tempRoot, 'sym/a/pwn.txt')), false);
  } finally {
    await fs.remove(tempRoot);
  }
});

test('extractSkillsTarball 对损坏、截断或校验和错误的 tarball 立即报错', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-skills-tar-corrupt-'));

  try {
    // 1. 非法的非 tar/gzip 数据
    const garbageTarball = path.join(tempRoot, 'garbage.tgz');
    await fs.writeFile(garbageTarball, 'this is not a valid tarball', 'utf8');
    await assert.rejects(() => extractSkillsTarball(garbageTarball, path.join(tempRoot, 'out-garbage')));

    // 2. 截断的 gzip 压缩包
    const validGz = buildRawTarGz([{ name: 'package/hello.txt', content: 'hello world'.repeat(20) }]);
    const truncatedTarball = path.join(tempRoot, 'truncated.tgz');
    await fs.writeFile(truncatedTarball, validGz.subarray(0, 20));
    await assert.rejects(() => extractSkillsTarball(truncatedTarball, path.join(tempRoot, 'out-truncated')));

    // 3. header checksum 损坏的 tar 包
    const badChecksumTarball = path.join(tempRoot, 'bad-checksum.tgz');
    await fs.writeFile(
      badChecksumTarball,
      buildRawTarGz([{ name: 'package/bad.txt', content: 'bad', corruptChecksum: true }])
    );
    await assert.rejects(
      () => extractSkillsTarball(badChecksumTarball, path.join(tempRoot, 'out-checksum')),
      /TAR_ENTRY_INVALID|TAR_BAD_ARCHIVE|checksum/
    );
  } finally {
    await fs.remove(tempRoot);
  }
});
