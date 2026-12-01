const test = require('node:test');
const assert = require('node:assert/strict');
const { encodeToon, formatToonValue, extractTabularColumns } = require('./toon');

test('TOON 均匀对象数组编码为紧凑表且显著压缩体积', () => {
  const payload = {
    component: 'YTable',
    props: [
      { name: 'columns', tsType: 'YTableColumn[]', required: true, default: '-', desc: '列定义数组' },
      { name: 'dataSource', tsType: 'Record<string, any>[]', required: false, default: '[]', desc: '表格数据源' },
      {
        name: 'actionConfig',
        tsType: 'YTableActionConfig',
        required: false,
        default: '-',
        desc: '操作列配置，支持确认弹窗',
      },
      { name: 'pagination', tsType: 'YTablePagination | false', required: false, default: '-', desc: '分页配置' },
    ],
  };

  const jsonLen = JSON.stringify(payload, null, 2).length;
  const toon = encodeToon(payload);

  assert.match(toon, /component: YTable/);
  assert.match(toon, /props\[4\]\{name,tsType,required,default,desc\}:/);
  assert.ok(toon.includes('"操作列配置，支持确认弹窗"') || toon.includes('操作列配置，支持确认弹窗'));
  assert.ok(toon.length < jsonLen * 0.65, `期望 TOON(${toon.length}) 比格式化 JSON(${jsonLen}) 节省 35% 以上体积`);
});

test('TOON 正确转义逗号、换行、引号与数字字符串', () => {
  assert.equal(formatToonValue('hello,world'), '"hello,world"');
  assert.equal(formatToonValue('line1\nline2'), '"line1\\nline2"');
  assert.equal(formatToonValue('12345'), '"12345"');
  assert.equal(formatToonValue(12345), '12345');
  assert.equal(formatToonValue(''), '""');
  assert.equal(formatToonValue(null), 'null');
});

test('TOON 处理空数组、标量数组与嵌套非均匀数组不报错', () => {
  const result = encodeToon({
    empty: [],
    tags: ['table', 'formily', 'tree'],
    mixed: [{ a: 1, nested: { b: 2 } }, 'raw'],
  });
  assert.match(result, /empty\[0\]:/);
  assert.match(result, /tags\[3\]: table,formily,tree/);
  assert.match(result, /mixed\[2\]:/);
  assert.equal(extractTabularColumns([{ a: { nested: true } }]), null);
});
