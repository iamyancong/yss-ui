/**
 * @file ooxml-writer.mjs
 * @description 零外部依赖的纯 Node.js OOXML（.docx / .xlsx）生成器。
 *              严格遵循 ECMA-376 规范与标准 ZIP（CRC-32 + DEFLATE），
 *              确保生成的文件可被企业微信知识库（本地文件 / 微盘 / 智能表格问答对）、
 *              Microsoft Office、WPS 与 macOS textutil 正常解析。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

/** 预计算 IEEE 802.3 CRC-32 查找表。 */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * 计算 Buffer 的 CRC-32 校验值。
 *
 * @param {Buffer} buf 输入字节缓冲
 * @returns {number} 无符号 32 位 CRC
 */
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * 将条目数组打包为标准 ZIP Buffer（UTF-8 文件名 + DEFLATE 压缩）。
 *
 * @param {Array<{ name: string, data: string | Buffer }>} entries ZIP 文件条目列表
 * @returns {Buffer} ZIP 二进制数据
 */
export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf, { level: 6 });
    const useDeflate = compressedBuf.length < rawBuf.length;
    const payload = useDeflate ? compressedBuf : rawBuf;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawBuf);

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed: 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date (2022-01-01)
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

/**
 * 清洗 XML 1.0 非法控制字符并做实体转义。
 *
 * @param {string} value 原始字符串
 * @returns {string} 可安全写入 XML 的文本
 */
export function escapeXml(value) {
  return (
    String(value ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
  );
}

/**
 * 将行内 Markdown（粗体、行内代码、链接）解析为纯文本或富文本 Run 数组。
 *
 * @param {string} text 行内文本
 * @returns {Array<{ text: string, bold?: boolean, code?: boolean }>} Run 列表
 */
function parseInlineRuns(text) {
  // 先把 Markdown 链接 [label](url) 转为可读文本，确保企微 RAG 可提取完整链接
  const expanded = String(text || '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt) => (alt ? `[图片：${alt}]` : ''))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
      const cleanLabel = label.replace(/`/g, '').trim();
      const cleanUrl = url.trim();
      if (!cleanUrl || cleanLabel === cleanUrl) return cleanLabel;
      return `${cleanLabel}（${cleanUrl}）`;
    });

  const runs = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match = tokenRe.exec(expanded);

  while (match) {
    if (match.index > lastIndex) {
      runs.push({ text: expanded.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ text: token.slice(1, -1), code: true });
    }
    lastIndex = match.index + token.length;
    match = tokenRe.exec(expanded);
  }

  if (lastIndex < expanded.length) {
    runs.push({ text: expanded.slice(lastIndex) });
  }

  return runs.length > 0 ? runs : [{ text: '' }];
}

/**
 * 渲染 Word Run 列表 XML。
 *
 * @param {Array<{ text: string, bold?: boolean, code?: boolean }>} runs Run 数组
 * @returns {string} `<w:r>` XML 片段
 */
function renderDocxRuns(runs) {
  return runs
    .map(run => {
      const rPrParts = [];
      if (run.bold) rPrParts.push('<w:b/>');
      if (run.code) {
        rPrParts.push(
          '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>',
          '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>'
        );
      }
      const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(run.text)}</w:t></w:r>`;
    })
    .join('');
}

/**
 * 渲染普通/标题/引用段落 XML。
 *
 * @param {string} text 文本内容
 * @param {object} [options] 样式选项
 * @param {string} [options.style] 段落样式 ID
 * @param {boolean} [options.isCode] 是否等宽代码块行
 * @returns {string} `<w:p>` XML
 */
function renderDocxParagraph(text, options = {}) {
  const pPrParts = [];
  if (options.style) {
    pPrParts.push(`<w:pStyle w:val="${options.style}"/>`);
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';
  if (options.isCode) {
    return `<w:p>${pPr}<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
  }
  return `<w:p>${pPr}${renderDocxRuns(parseInlineRuns(text))}</w:p>`;
}

/**
 * 渲染 Word 表格 XML（从 Markdown 表格转换）。
 *
 * @param {string[][]} rows 表格二维数组（首行为表头）
 * @returns {string} `<w:tbl>` XML
 */
function renderDocxTable(rows) {
  if (!rows.length) return '';
  const colCount = Math.max(...rows.map(r => r.length), 1);
  const colWidth = Math.floor(9000 / colCount);
  const gridCols = Array.from({ length: colCount }, () => `<w:gridCol w:w="${colWidth}"/>`).join('');

  const tblPr =
    '<w:tblPr>' +
    '<w:tblW w:w="9000" w:type="dxa"/>' +
    '<w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>' +
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>' +
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>' +
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>' +
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>' +
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>' +
    '</w:tblBorders>' +
    '<w:tblCellMar>' +
    '<w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/>' +
    '<w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/>' +
    '</w:tblCellMar>' +
    '</w:tblPr>';

  const trXml = rows
    .map((row, rowIdx) => {
      const isHeader = rowIdx === 0;
      const cells = Array.from({ length: colCount }, (_, colIdx) => {
        const cellText = (row[colIdx] || '').replace(/<br\s*\/?>/gi, ' / ').trim();
        const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF4FF"/>' : '';
        const runs = isHeader
          ? [{ text: cellText.replace(/\*\*/g, '').replace(/`/g, ''), bold: true }]
          : parseInlineRuns(cellText);
        return (
          `<w:tc>` +
          `<w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/>${shd}</w:tcPr>` +
          `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${renderDocxRuns(runs)}</w:p>` +
          `</w:tc>`
        );
      }).join('');
      return `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells}</w:tr>`;
    })
    .join('');

  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${trXml}</w:tbl>`;
}

/**
 * 切分 Markdown 表格行单元格。
 *
 * @param {string} line 表格行
 * @returns {string[]} 单元格数组
 */
function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map(cell => cell.trim());
}

/**
 * 将 Markdown 文档内容转换为 WordprocessingML `<w:body>` 内部块列表。
 *
 * @param {string} markdown Markdown 文本
 * @returns {string} WordprocessingML XML 片段
 */
function markdownToDocxBlocks(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const blocks = [];
  let inCodeFence = false;
  let codeLines = [];

  const flushCode = () => {
    if (codeLines.length === 0) return;
    for (const codeLine of codeLines) {
      blocks.push(renderDocxParagraph(codeLine || ' ', { style: 'CodeBlock', isCode: true }));
    }
    codeLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      if (inCodeFence) {
        flushCode();
        inCodeFence = false;
      } else {
        inCodeFence = true;
      }
      continue;
    }

    if (inCodeFence) {
      codeLines.push(rawLine);
      continue;
    }

    // 跳过 Dumi Demo 嵌入标签与纯分割线
    if (/^<code\b[^>]*>.*<\/code>$/i.test(trimmed)) {
      blocks.push(
        renderDocxParagraph('（交互示例请查看在线文档站，或调用 MCP 工具 get_demo 获取完整源码）', { style: 'Quote' })
      );
      continue;
    }
    if (!trimmed || /^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) {
      continue;
    }

    // 标题
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(headingMatch[1].length, 3);
      blocks.push(renderDocxParagraph(headingMatch[2].trim(), { style: `Heading${level}` }));
      continue;
    }

    // Markdown 表格
    if (trimmed.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())) {
      const tableRows = [splitTableRow(trimmed)];
      i += 2; // 跳过分隔行
      while (i < lines.length && lines[i].trim().includes('|')) {
        tableRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      i -= 1;
      blocks.push(renderDocxTable(tableRows));
      continue;
    }

    // 引用块
    if (trimmed.startsWith('>')) {
      const quoteText = trimmed.replace(/^>+\s?/, '');
      if (quoteText) {
        blocks.push(renderDocxParagraph(quoteText, { style: 'Quote' }));
      }
      continue;
    }

    // 无序/有序列表
    const bulletMatch = rawLine.match(/^(\s*)[-*+]\s+(.+)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].length >= 2 ? '    ◦ ' : '• ';
      blocks.push(renderDocxParagraph(`${indent}${bulletMatch[2].trim()}`, { style: 'ListItem' }));
      continue;
    }

    const orderedMatch = rawLine.match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (orderedMatch) {
      const indent = orderedMatch[1].length >= 2 ? '    ' : '';
      blocks.push(renderDocxParagraph(`${indent}${orderedMatch[2]}. ${orderedMatch[3].trim()}`, { style: 'ListItem' }));
      continue;
    }

    // 清理残余 HTML 锚点/注释
    const cleanText = trimmed
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/?(?:div|span|details|summary)[^>]*>/gi, '')
      .trim();
    if (cleanText) {
      blocks.push(renderDocxParagraph(cleanText, { style: 'Normal' }));
    }
  }

  if (inCodeFence) flushCode();
  return blocks.join('\n');
}

/**
 * 将结构化章节数组生成合规的 Word `.docx` 文件并写入磁盘。
 *
 * @param {string} outputPath 输出 .docx 路径
 * @param {object} doc 文档配置
 * @param {string} doc.title 文档主标题
 * @param {string} [doc.subtitle] 文档副标题/版本摘要
 * @param {Array<{ title?: string, markdown: string }>} doc.sections 章节数组
 * @returns {Promise<{ path: string, bytes: number }>} 写入结果
 */
export async function writeDocxFile(outputPath, { title, subtitle = '', sections = [] }) {
  const nowIso = new Date().toISOString();
  const bodyChunks = [renderDocxParagraph(title, { style: 'DocTitle' })];
  if (subtitle) {
    bodyChunks.push(renderDocxParagraph(subtitle, { style: 'Quote' }));
  }

  for (const section of sections) {
    if (section.title) {
      bodyChunks.push(renderDocxParagraph(section.title, { style: 'Heading1' }));
    }
    bodyChunks.push(markdownToDocxBlocks(section.markdown));
  }

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n' +
    '  <w:body>\n' +
    bodyChunks.join('\n') +
    '\n    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>\n' +
    '  </w:body>\n' +
    '</w:document>\n';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n' +
    '  <w:docDefaults>\n' +
    '    <w:rPrDefault><w:rPr><w:rFonts w:ascii="PingFang SC" w:eastAsia="PingFang SC" w:hAnsi="PingFang SC"/><w:sz w:val="21"/><w:color w:val="1F2937"/></w:rPr></w:rPrDefault>\n' +
    '    <w:pPrDefault><w:pPr><w:spacing w:before="60" w:after="100" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault>\n' +
    '  </w:docDefaults>\n' +
    '  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="DocTitle"><w:name w:val="Title"/><w:pPr><w:spacing w:before="120" w:after="180"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="0F172A"/></w:rPr></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="1677FF"/></w:rPr></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="90"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="1E293B"/></w:rPr></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="70"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/><w:color w:val="334155"/></w:rPr></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="ListItem"><w:name w:val="List Paragraph"/><w:pPr><w:ind w:left="280"/><w:spacing w:before="30" w:after="60" w:line="300" w:lineRule="auto"/></w:pPr></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="93C5FD"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/><w:ind w:left="200"/><w:spacing w:before="80" w:after="80"/></w:pPr><w:rPr><w:color w:val="475569"/></w:rPr></w:style>\n' +
    '  <w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/><w:ind w:left="160" w:right="160"/><w:spacing w:before="0" w:after="0" w:line="260" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/><w:color w:val="111827"/></w:rPr></w:style>\n' +
    '</w:styles>\n';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
    '  <Default Extension="xml" ContentType="application/xml"/>\n' +
    '  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n' +
    '  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>\n' +
    '  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>\n' +
    '  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>\n' +
    '</Types>\n';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>\n' +
    '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>\n' +
    '  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>\n' +
    '</Relationships>\n';

  const docRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>\n' +
    '</Relationships>\n';

  const coreXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n' +
    `  <dc:title>${escapeXml(title)}</dc:title>\n` +
    '  <dc:creator>YSS UI Team</dc:creator>\n' +
    `  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>\n` +
    `  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>\n` +
    '</cp:coreProperties>\n';

  const appXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">\n' +
    '  <Application>YSS UI WeCom Knowledge Packer</Application>\n' +
    '</Properties>\n';

  const zipBuf = buildZipBuffer([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    { name: 'docProps/core.xml', data: coreXml },
    { name: 'docProps/app.xml', data: appXml },
  ]);

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, zipBuf);
  return { path: outputPath, bytes: zipBuf.length };
}

/**
 * 将 1-based 列号转为 Excel 列名（1 -> A, 2 -> B, 27 -> AA）。
 *
 * @param {number} index 1-based 列号
 * @returns {string} Excel 列字母
 */
function colIndexToLetter(index) {
  let n = index;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * 将二维字符串表格写入合规的 Excel `.xlsx` 文件（采用 sharedStrings 与自动换行样式）。
 *
 * @param {string} outputPath 输出 .xlsx 路径
 * @param {object} config 工作表配置
 * @param {string} [config.sheetName='标准问答对'] 工作表名称
 * @param {string[]} config.headers 表头数组
 * @param {string[][]} config.rows 数据行数组
 * @param {number[]} [config.colWidths] 列宽数组
 * @returns {Promise<{ path: string, bytes: number, rowCount: number }>} 写入结果
 */
export async function writeXlsxFile(outputPath, { sheetName = '标准问答对', headers, rows, colWidths = [] }) {
  const nowIso = new Date().toISOString();
  const allRows = [headers, ...rows];

  // 共享字符串去重池
  const sharedStrings = [];
  const stringMap = new Map();
  const intern = val => {
    const str = String(val ?? '');
    if (stringMap.has(str)) return stringMap.get(str);
    const idx = sharedStrings.length;
    sharedStrings.push(str);
    stringMap.set(str, idx);
    return idx;
  };

  const colCount = Math.max(headers.length, 1);
  const lastColLetter = colIndexToLetter(colCount);
  const dimensionRef = `A1:${lastColLetter}${allRows.length}`;

  const colsXml =
    '<cols>' +
    Array.from({ length: colCount }, (_, i) => {
      const width = colWidths[i] || 32;
      return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`;
    }).join('') +
    '</cols>';

  const sheetDataXml = allRows
    .map((row, rowIdx) => {
      const rowNum = rowIdx + 1;
      const styleIdx = rowIdx === 0 ? 1 : 2;
      const cellsXml = Array.from({ length: colCount }, (_, colIdx) => {
        const ref = `${colIndexToLetter(colIdx + 1)}${rowNum}`;
        const ssIdx = intern(row[colIdx] ?? '');
        return `<c r="${ref}" t="s" s="${styleIdx}"><v>${ssIdx}</v></c>`;
      }).join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('\n      ');

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n' +
    `  <dimension ref="${dimensionRef}"/>\n` +
    '  <sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>\n' +
    '  <sheetFormatPr defaultRowHeight="24"/>\n' +
    `  ${colsXml}\n` +
    `  <sheetData>\n      ${sheetDataXml}\n  </sheetData>\n` +
    '</worksheet>\n';

  const sharedStringsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">\n` +
    sharedStrings.map(str => `  <si><t xml:space="preserve">${escapeXml(str)}</t></si>`).join('\n') +
    '\n</sst>\n';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n' +
    '  <fonts count="2">\n' +
    '    <font><sz val="11"/><name val="PingFang SC"/></font>\n' +
    '    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="PingFang SC"/></font>\n' +
    '  </fonts>\n' +
    '  <fills count="3">\n' +
    '    <fill><patternFill patternType="none"/></fill>\n' +
    '    <fill><patternFill patternType="gray125"/></fill>\n' +
    '    <fill><patternFill patternType="solid"><fgColor rgb="FFE6F4FF"/><bgColor indexed="64"/></patternFill></fill>\n' +
    '  </fills>\n' +
    '  <borders count="2">\n' +
    '    <border><left/><right/><top/><bottom/><diagonal/></border>\n' +
    '    <border><left style="thin"><color rgb="FFD1D5DB"/></left><right style="thin"><color rgb="FFD1D5DB"/></right><top style="thin"><color rgb="FFD1D5DB"/></top><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>\n' +
    '  </borders>\n' +
    '  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>\n' +
    '  <cellXfs count="3">\n' +
    '    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>\n' +
    '    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>\n' +
    '    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>\n' +
    '  </cellXfs>\n' +
    '</styleSheet>\n';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\n' +
    `  <sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>\n` +
    '</workbook>\n';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>\n' +
    '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>\n' +
    '  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>\n' +
    '</Relationships>\n';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
    '  <Default Extension="xml" ContentType="application/xml"/>\n' +
    '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>\n' +
    '  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>\n' +
    '  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>\n' +
    '  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>\n' +
    '  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>\n' +
    '  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>\n' +
    '</Types>\n';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>\n' +
    '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>\n' +
    '  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>\n' +
    '</Relationships>\n';

  const coreXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n' +
    `  <dc:title>${escapeXml(sheetName)}</dc:title>\n` +
    '  <dc:creator>YSS UI Team</dc:creator>\n' +
    `  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>\n` +
    `  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>\n` +
    '</cp:coreProperties>\n';

  const appXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">\n' +
    '  <Application>YSS UI WeCom Knowledge Packer</Application>\n' +
    '</Properties>\n';

  const zipBuf = buildZipBuffer([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml },
    { name: 'docProps/core.xml', data: coreXml },
    { name: 'docProps/app.xml', data: appXml },
  ]);

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, zipBuf);
  return { path: outputPath, bytes: zipBuf.length, rowCount: rows.length };
}
