#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_ARTIFACTS = [
  path.join(PACKAGE_DIR, 'data/apps/yss-preview.html'),
  path.join(PACKAGE_DIR, 'data/index.json'),
];

/**
 * 在打包前确保 MCP 离线预览 HTML 与文档索引已生成。
 * 若上游发版流水线已通过 `build` 构建完成并设置 `YSS_MCP_PREBUILT=1`，
 * 且核心产物均已存在，则跳过重复构建以避免同一发布周期反复全量索引。
 *
 * @returns {void}
 */
const main = () => {
  const hasArtifacts = REQUIRED_ARTIFACTS.every(filePath => fs.existsSync(filePath));
  if (process.env.YSS_MCP_PREBUILT === '1' && hasArtifacts) {
    // eslint-disable-next-line no-console
    console.log('[mcp:prepack] 检测到 YSS_MCP_PREBUILT=1 且产物齐全，跳过重复构建');
    return;
  }

  execFileSync(process.execPath, [path.join(PACKAGE_DIR, 'scripts/build-app.mjs')], {
    cwd: PACKAGE_DIR,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, [path.join(PACKAGE_DIR, 'scripts/build-index.js')], {
    cwd: PACKAGE_DIR,
    stdio: 'inherit',
  });
};

main();
