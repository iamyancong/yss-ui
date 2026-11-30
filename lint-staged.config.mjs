/**
 * @fileoverview lint-staged 配置（由 .husky/pre-commit 中的 `pnpm lint-staged` 调用）。
 *
 * 旧配置用 `bash -c '... "$0"'` 包装命令，而 lint-staged 会把同一批暂存文件全部追加为参数，
 * `$0` 只能取到第一个文件，导致其余暂存文件既没有 ESLint 修复也没有 Prettier 格式化。
 * 这里改为函数形式：先按原有意图过滤文件，再把过滤后的全部文件一次性传给工具。
 *
 * - ESLint：跳过 Skill 示例目录 `packages/skills/<skill>/examples/`（示例代码保持原样）；
 * - Stylelint：跳过 `packages/skills/` 下的样式文件；
 * - Prettier：跳过符号链接（避免改写链接指向的源文件），未知类型由 --ignore-unknown 忽略。
 *
 * 三类任务放在同一个 glob 下顺序执行，避免 ESLint 与 Prettier 并发改写同一文件。
 */

import fs from 'node:fs';

/** 统一路径分隔符，便于在 Windows 上同样匹配目录规则。 */
const toPosix = file => file.replace(/\\/g, '/');

/** 给文件路径加双引号，lint-staged 会按 shell 风格拆分命令字符串，路径含空格时也能保持完整。 */
const quote = files => files.map(file => `"${file}"`).join(' ');

/** 判断文件是否为符号链接；读取失败时按非链接处理，交给后续工具报错。 */
const isSymlink = file => {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};

const SCRIPT_FILE = /\.(vue|js|ts|jsx|tsx)$/;
const STYLE_FILE = /\.(css|less|scss)$/;
const SKILL_EXAMPLE_DIR = /\/packages\/skills\/[^/]+\/examples\//;
const SKILLS_DIR = /\/packages\/skills\//;

export default {
  '*': files => {
    const commands = [];

    const scriptFiles = files.filter(file => SCRIPT_FILE.test(file) && !SKILL_EXAMPLE_DIR.test(toPosix(file)));
    if (scriptFiles.length > 0) commands.push(`eslint --fix ${quote(scriptFiles)}`);

    const styleFiles = files.filter(file => STYLE_FILE.test(file) && !SKILLS_DIR.test(toPosix(file)));
    if (styleFiles.length > 0) commands.push(`stylelint --fix ${quote(styleFiles)}`);

    const formatFiles = files.filter(file => !isSymlink(file));
    if (formatFiles.length > 0) commands.push(`prettier --write --ignore-unknown ${quote(formatFiles)}`);

    return commands;
  },
};
