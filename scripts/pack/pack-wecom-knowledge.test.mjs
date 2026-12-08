/**
 * @file pack-wecom-knowledge.test.mjs
 * @description 验证企微知识库打包脚本生成的 .docx / .xlsx / Markdown 文件结构、XML 合法性与核心内容。
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { packWecomKnowledge } from './pack-wecom-knowledge.mjs';

describe('pack:wecom 企业微信知识库资产包', () => {
  let tmpDir;
  let result;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yss-wecom-pack-'));
    result = await packWecomKnowledge({ outDir: tmpDir, env: {} });
  });

  after(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('产出全部 6 个预期文件且体积非空、零占位符', async () => {
    const names = result.files.map(f => f.name);
    assert.ok(names.includes('01-YSS-UI-快速接入与工程指南.docx'));
    assert.ok(names.includes('02-YSS-UI-性能优化-AI集成与排障手册.docx'));
    assert.ok(names.includes('03-YSS-UI-版本更新日志与升级说明.docx'));
    assert.ok(names.includes('YSS-UI-标准问答对.xlsx'));
    assert.ok(names.includes('角色设定与欢迎语.md'));
    assert.ok(names.includes('README.md'));
    assert.equal(result.files.length, 6);
    assert.ok(result.qaCount >= 25, `标准问答对应不少于 25 条，实际 ${result.qaCount}`);

    for (const file of result.files) {
      assert.ok(file.bytes > 500, `${file.name} 体积异常偏小: ${file.bytes}`);
    }
  });

  it('生成的 .docx 与 .xlsx 均通过 ZIP 完整性与 XML 解析校验', () => {
    const ooxmlFiles = result.files.filter(f => f.name.endsWith('.docx') || f.name.endsWith('.xlsx'));
    for (const file of ooxmlFiles) {
      // 1. unzip -t 校验 ZIP CRC-32 与目录结构
      const testOut = execFileSync('unzip', ['-t', file.path], { encoding: 'utf8' });
      assert.match(testOut, /No errors detected/, `${file.name} ZIP 校验失败`);

      // 2. Python 标准库解析包内全部 XML，验证无非法字符或标签闭合错误
      const pyScript = [
        'import sys, zipfile, xml.etree.ElementTree as ET',
        'with zipfile.ZipFile(sys.argv[1]) as zf:',
        '    names = zf.namelist()',
        '    assert "[Content_Types].xml" in names',
        '    for n in names:',
        '        if n.endswith(".xml") or n.endswith(".rels"):',
        '            ET.fromstring(zf.read(n))',
        'print("OK", len(names))',
      ].join('\n');
      const xmlOut = execFileSync('python3', ['-c', pyScript, file.path], { encoding: 'utf8' });
      assert.match(xmlOut, /^OK \d+/, `${file.name} XML 解析失败`);
    }
  });

  it('标准问答对 .xlsx 列头严格对齐企微模板、包含真实开源地址且无任何占位符', () => {
    const xlsxPath = path.join(tmpDir, 'YSS-UI-标准问答对.xlsx');
    const pyScript = [
      'import sys, zipfile, xml.etree.ElementTree as ET',
      'ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}',
      'with zipfile.ZipFile(sys.argv[1]) as zf:',
      '    ss = ["".join(si.itertext()) for si in ET.fromstring(zf.read("xl/sharedStrings.xml")).findall("m:si", ns)]',
      '    sheet = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))',
      '    rows = []',
      '    for row in sheet.findall(".//m:sheetData/m:row", ns):',
      '        vals = [ss[int(c.find("m:v", ns).text)] for c in row.findall("m:c", ns)]',
      '        rows.append(vals)',
      'import json; print(json.dumps(rows, ensure_ascii=False))',
    ].join('\n');
    const rows = JSON.parse(execFileSync('python3', ['-c', pyScript, xlsxPath], { encoding: 'utf8' }));
    assert.deepEqual(rows[0], ['问题', '相似问法', '答案-文字部分']);
    assert.equal(rows.length, result.qaCount + 1);

    const allText = rows.flat().join('\n');
    assert.ok(allText.includes('https://iamyancong.github.io/yss-ui/'), '应包含公网文档地址');
    assert.ok(allText.includes('https://github.com/iamyancong/yss-ui'), '应包含 GitHub 开源仓库地址');
    assert.ok(!allText.includes('【待补充'), '开源默认产物不得残留任何【待补充】占位符');
    assert.ok(allText.includes('pnpm dev'), '应写明正确本地启动命令 pnpm dev');
    assert.ok(allText.includes('没有 YModal'), '应包含防臆造组件说明');
  });

  it('角色设定字数低于企微 3000 字上限且包含防幻觉红线', async () => {
    const md = await fs.readFile(path.join(tmpDir, '角色设定与欢迎语.md'), 'utf8');
    const promptMatch = md.match(/## 一、角色设定[\s\S]*?```text\n([\s\S]*?)\n```/);
    assert.ok(promptMatch, '应提取到角色设定代码块');
    const promptText = promptMatch[1];
    assert.ok([...promptText].length < 2000, `角色设定应精炼，当前 ${[...promptText].length} 字`);
    assert.ok(promptText.includes('严禁编造'), '角色设定应含防幻觉红线');
    assert.ok(promptText.includes('YModal'), '角色设定应含禁臆造组件红线');
  });
});
