#!/usr/bin/env node

/**
 * Tier 2b Skills 确定性脚本回归测试运行器。
 *
 * 自动发现并运行 `packages/skills/evals/<skill>/test-*.mjs`，
 * 确保每个内置可执行脚本的 Skill 在隔离夹具上行为 100% 确定且可回归。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EVALS_DIR = path.resolve(__dirname, '../../packages/skills/evals');

function collectScriptTests(dir) {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const subDir = path.join(dir, entry.name);
    for (const file of fs.readdirSync(subDir).sort()) {
      if (/^test-.*\.mjs$/.test(file)) {
        files.push(path.join(subDir, file));
      }
    }
  }
  return files;
}

const testFiles = collectScriptTests(EVALS_DIR);
if (testFiles.length === 0) {
  console.log('[tier-2b] 未发现 Skill 脚本测试文件，跳过。');
  process.exit(0);
}

console.log(`[tier-2b] 运行 ${testFiles.length} 个 Skill 确定性脚本测试...`);
execFileSync(process.execPath, ['--test', ...testFiles], { stdio: 'inherit' });
