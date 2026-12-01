#!/usr/bin/env node

/**
 * 构建 @yss-ui/mcp 离线单文件交互式预览 MCP App（data/apps/yss-preview.html）。
 *
 * 复用仓库已有的 esbuild + @vue/compiler-sfc，将 Vue 3 + @modelcontextprotocol/ext-apps
 * 完整编译并内联为单个零外链 HTML（符合 SEP-1865 / Antigravity 严苛默认 CSP）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';
import { parse, compileScript, compileTemplate, compileStyle } from '@vue/compiler-sfc';

const require = createRequire(import.meta.url);
const { normalizePreviewPayload } = require('../lib/preview-validator');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MCP_DIR = path.resolve(__dirname, '..');
const APP_ENTRY = path.join(MCP_DIR, 'app/src/main.ts');
const OUT_FILE = path.join(MCP_DIR, 'data/apps/yss-preview.html');

/** 轻量 Vue 3 SFC esbuild 插件（支持 <script setup lang="ts"> + <template> + <style>）。 */
function vueSfcPlugin(collectedStyles) {
  return {
    name: 'yss-vue-sfc',
    setup(build) {
      build.onLoad({ filter: /\.vue$/ }, async args => {
        const source = await fs.promises.readFile(args.path, 'utf8');
        const id = createHash('sha256').update(args.path).digest('hex').slice(0, 8);
        const { descriptor, errors } = parse(source, { filename: args.path });
        if (errors.length > 0) {
          throw new Error(`解析 Vue SFC 失败 (${args.path}): ${errors[0].message}`);
        }

        const hasScoped = descriptor.styles.some(s => s.scoped);
        const scopeId = `data-v-${id}`;

        let scriptCode = 'const __sfc__ = {};';
        let bindings;
        if (descriptor.script || descriptor.scriptSetup) {
          const compiled = compileScript(descriptor, {
            id,
            inlineTemplate: false,
          });
          bindings = compiled.bindings;
          scriptCode = compiled.content.replace(/export\s+default\s+/, 'const __sfc__ = ');
        }

        let renderCode = '';
        if (descriptor.template) {
          const tpl = compileTemplate({
            source: descriptor.template.content,
            filename: args.path,
            id,
            scoped: hasScoped,
            compilerOptions: {
              bindingMetadata: bindings,
              scopeId: hasScoped ? scopeId : undefined,
            },
          });
          if (tpl.errors.length > 0) {
            throw new Error(`编译模板失败 (${args.path}): ${String(tpl.errors[0])}`);
          }
          renderCode = tpl.code.replace(/export\s+function\s+render/, 'function render');
        }

        for (const style of descriptor.styles) {
          const styled = compileStyle({
            source: style.content,
            filename: args.path,
            id: scopeId,
            scoped: Boolean(style.scoped),
          });
          if (styled.errors.length > 0) {
            throw new Error(`编译样式失败 (${args.path}): ${String(styled.errors[0])}`);
          }
          collectedStyles.push(styled.code);
        }

        const finalCode = [
          scriptCode,
          renderCode,
          renderCode ? '__sfc__.render = render;' : '',
          hasScoped ? `__sfc__.__scopeId = ${JSON.stringify(scopeId)};` : '',
          'export default __sfc__;',
        ].join('\n');

        return {
          contents: finalCode,
          loader: 'ts',
          resolveDir: path.dirname(args.path),
        };
      });
    },
  };
}

async function buildPreviewApp() {
  const sfcStyles = [];
  const result = await esbuild.build({
    entryPoints: [APP_ENTRY],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    outdir: path.join(MCP_DIR, 'data/apps'),
    define: {
      __VUE_OPTIONS_API__: 'false',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      'process.env.NODE_ENV': '"production"',
    },
    plugins: [vueSfcPlugin(sfcStyles)],
  });

  const jsFile = result.outputFiles.find(f => f.path.endsWith('.js'));
  const cssFile = result.outputFiles.find(f => f.path.endsWith('.css'));
  if (!jsFile) {
    throw new Error('esbuild 未生成 JS 产物');
  }

  const allCss = [cssFile ? cssFile.text : '', ...sfcStyles].filter(Boolean).join('\n');
  const defaultPayload = normalizePreviewPayload({});
  // 防止内联脚本中出现 </script> 意外闭合标签
  const safeJson = JSON.stringify(defaultPayload).replace(/<\/script>/gi, '<\\/script>');
  const safeJs = jsFile.text.replace(/<\/script>/gi, '<\\/script>');
  const safeCss = allCss.replace(/<\/style>/gi, '<\\/style>');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YSS UI Live Preview</title>
  <style>${safeCss}</style>
</head>
<body>
  <div id="app"></div>
  <script>window.__YSS_PREVIEW_DEFAULT__ = ${safeJson};</script>
  <script>${safeJs}</script>
</body>
</html>
`;

  // 严苛离线 CSP 与体积自检
  if (/<script[^>]+src=/i.test(html) || /<link[^>]+href=/i.test(html)) {
    throw new Error('构建失败：MCP App 单文件产物不得包含外部 script/link 引用');
  }
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > 1024 * 1024) {
    throw new Error(`构建失败：单文件产物超过 1 MiB (${(bytes / 1024).toFixed(1)} KB)，请检查是否误打入重型依赖`);
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, html, 'utf8');
  console.log(
    `[build-app] ✅ 生成单文件离线 MCP App: ${path.relative(process.cwd(), OUT_FILE)} (${(bytes / 1024).toFixed(1)} KB)`
  );
}

buildPreviewApp().catch(err => {
  console.error('[build-app] ❌ 构建失败:', err);
  process.exit(1);
});
