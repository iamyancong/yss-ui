'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  collectReleaseStagePaths,
  extractChangelogSection,
  buildReleaseNotes,
  getChangelogPathForPackage,
  createGithubReleases,
} = require('./ci-post-release');

const SAMPLE_CHANGELOG = `# 组件库更新日志

---

## v1.2.10

\`2026-11-30\`

### ✨ Features

- 新增 1.2.10 特性

---

## v1.2.1 (2026-11-20) 热修复

\`2026-11-20\`

### 🐛 Bug Fixes

- 修复 1.2.1 问题

---

## v1.2.0

\`2026-11-01\`

### 🚀 Features

- 最后一个版本小节，位于文件末尾且无分隔线
`;

test('extractChangelogSection 正确截取带日期行与 --- 分隔的标准格式', () => {
  const section = extractChangelogSection(SAMPLE_CHANGELOG, '1.2.10');
  assert.equal(section, ['`2026-11-30`', '', '### ✨ Features', '', '- 新增 1.2.10 特性'].join('\n'));
});

test('extractChangelogSection 正确截取文件末尾的最后一个版本小节', () => {
  const section = extractChangelogSection(SAMPLE_CHANGELOG, '1.2.0');
  assert.equal(
    section,
    ['`2026-11-01`', '', '### 🚀 Features', '', '- 最后一个版本小节，位于文件末尾且无分隔线'].join('\n')
  );
});

test('extractChangelogSection 在版本不存在时返回 null', () => {
  assert.equal(extractChangelogSection(SAMPLE_CHANGELOG, '9.9.9'), null);
  assert.equal(extractChangelogSection('', '1.2.0'), null);
});

test('extractChangelogSection 精确匹配版本号：v1.2.10 不应匹配 v1.2.1，且支持标题后附带空格或文字', () => {
  const only1210 = `
## v1.2.10

\`2026-11-30\`

- only 1.2.10
`;
  assert.equal(extractChangelogSection(only1210, '1.2.1'), null);

  const section121 = extractChangelogSection(SAMPLE_CHANGELOG, '1.2.1');
  assert.equal(section121, ['`2026-11-20`', '', '### 🐛 Bug Fixes', '', '- 修复 1.2.1 问题'].join('\n'));
});

test('buildReleaseNotes 在命中 changelog 小节时末尾追加 npm 链接', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-post-release-test-'));
  try {
    const changelogPath = path.join(tmpDir, 'components.md');
    fs.writeFileSync(changelogPath, SAMPLE_CHANGELOG, 'utf8');

    const notes = buildReleaseNotes({
      name: '@yss-ui/components',
      version: '1.2.10',
      changelogPath,
    });

    assert.equal(
      notes,
      [
        '`2026-11-30`',
        '',
        '### ✨ Features',
        '',
        '- 新增 1.2.10 特性',
        '',
        'https://www.npmjs.com/package/@yss-ui/components/v/1.2.10',
      ].join('\n')
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('buildReleaseNotes 在无 changelog、文件不存在或找不到版本时使用兜底文案与 npm 链接', () => {
  const expectedTheme = '详见 npm 页面\n\nhttps://www.npmjs.com/package/@yss-ui/theme/v/1.0.5';
  assert.equal(buildReleaseNotes({ name: '@yss-ui/theme', version: '1.0.5', changelogPath: null }), expectedTheme);
  assert.equal(
    buildReleaseNotes({
      name: '@yss-ui/theme',
      version: '1.0.5',
      changelogPath: path.join(os.tmpdir(), 'definitely-missing-changelog.md'),
    }),
    expectedTheme
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-post-release-fallback-'));
  try {
    const changelogPath = path.join(tmpDir, 'utils.md');
    fs.writeFileSync(changelogPath, SAMPLE_CHANGELOG, 'utf8');

    const notes = buildReleaseNotes({
      name: '@yss-ui/utils',
      version: '9.9.9',
      changelogPath,
    });
    assert.equal(notes, '详见 npm 页面\n\nhttps://www.npmjs.com/package/@yss-ui/utils/v/9.9.9');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('getChangelogPathForPackage 从 release-packages 读取元数据且 create-yss-app 共用 create.md', () => {
  assert.equal(getChangelogPathForPackage('@yss-ui/create'), 'docs/changelog/create.md');
  assert.equal(getChangelogPathForPackage('create-yss-app'), 'docs/changelog/create.md');
  assert.equal(getChangelogPathForPackage('@yss-ui/theme'), null);
});

test('createGithubReleases 在 YSS_RELEASE_SKIP_GH_RELEASE=1 时跳过所有 gh 调用', () => {
  let called = 0;
  createGithubReleases([{ name: '@yss-ui/utils', newVersion: '1.0.7', tag: 'utils@1.0.7' }], {
    env: { YSS_RELEASE_SKIP_GH_RELEASE: '1' },
    execGh: () => {
      called += 1;
      return { status: 0, stdout: '', stderr: '' };
    },
  });
  assert.equal(called, 0);
});

test('createGithubReleases 调用 gh release create 参数正确、跳过已存在 Release、失败不影响后续包', () => {
  const calls = [];
  const capturedNotes = [];
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-post-release-gh-'));

  try {
    const changelogDir = path.join(tmpRoot, 'docs', 'changelog');
    fs.mkdirSync(changelogDir, { recursive: true });
    fs.writeFileSync(path.join(changelogDir, 'utils.md'), SAMPLE_CHANGELOG, 'utf8');

    const packages = [
      { name: '@yss-ui/utils', newVersion: '1.2.10', tag: 'utils@1.2.10' },
      { name: '@yss-ui/hooks', newVersion: '1.2.2', tag: 'hooks@1.2.2' },
      { name: '@yss-ui/theme', newVersion: '1.0.3', tag: 'theme@1.0.3' },
    ];

    createGithubReleases(packages, {
      env: {},
      rootDir: tmpRoot,
      execGh: args => {
        calls.push(args);
        if (args[0] === 'release' && args[1] === 'view') {
          if (args[2] === 'hooks@1.2.2') {
            return { status: 0, stdout: 'release exists', stderr: '' };
          }
          return { status: 1, stdout: '', stderr: 'release not found' };
        }
        if (args[0] === 'release' && args[1] === 'create') {
          const notesFileIdx = args.indexOf('--notes-file') + 1;
          const notesFilePath = args[notesFileIdx];
          capturedNotes.push({
            tag: args[2],
            title: args[args.indexOf('--title') + 1],
            notes: fs.readFileSync(notesFilePath, 'utf8'),
            notesFilePath,
          });
          if (args[2] === 'utils@1.2.10') {
            return { status: 1, stdout: '', stderr: 'network timeout' };
          }
          return { status: 0, stdout: 'https://github.com/org/repo/releases/tag/theme@1.0.3', stderr: '' };
        }
        return { status: 0, stdout: '', stderr: '' };
      },
    });

    // utils: view + create (failed with warning); hooks: view only (skipped); theme: view + create (succeeded)
    assert.deepEqual(
      calls.map(c => `${c[0]} ${c[1]} ${c[2]}`),
      [
        'release view utils@1.2.10',
        'release create utils@1.2.10',
        'release view hooks@1.2.2',
        'release view theme@1.0.3',
        'release create theme@1.0.3',
      ]
    );

    assert.equal(capturedNotes[0].title, '@yss-ui/utils v1.2.10');
    assert.match(capturedNotes[0].notes, /新增 1\.2\.10 特性/);
    assert.match(capturedNotes[0].notes, /https:\/\/www\.npmjs\.com\/package\/@yss-ui\/utils\/v\/1\.2\.10/);
    assert.equal(fs.existsSync(capturedNotes[0].notesFilePath), false);

    assert.equal(capturedNotes[1].title, '@yss-ui/theme v1.0.3');
    assert.equal(capturedNotes[1].notes, '详见 npm 页面\n\nhttps://www.npmjs.com/package/@yss-ui/theme/v/1.0.3');
    assert.equal(fs.existsSync(capturedNotes[1].notesFilePath), false);

    // 验证 gh 不存在（ENOENT）时不抛异常
    assert.doesNotThrow(() => {
      createGithubReleases([{ name: '@yss-ui/theme', newVersion: '1.0.3', tag: 'theme@1.0.3' }], {
        env: {},
        execGh: () => ({
          status: null,
          stdout: null,
          stderr: null,
          error: Object.assign(new Error('spawnSync gh ENOENT'), { code: 'ENOENT' }),
        }),
      });
    });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('collectReleaseStagePaths 仅收集工作区实际存在的版本与发版产物文件', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yss-stage-paths-test-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'packages/components'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'packages/mcp'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'packages/empty-dir'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'packages/components/package.json'), '{}');
    fs.writeFileSync(path.join(tmpRoot, 'packages/mcp/package.json'), '{}');
    fs.writeFileSync(path.join(tmpRoot, 'packages/mcp/index.hash'), 'abc\n');

    const paths = collectReleaseStagePaths(tmpRoot).sort();
    assert.deepEqual(paths, [
      'packages/components/package.json',
      'packages/mcp/index.hash',
      'packages/mcp/package.json',
    ]);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
