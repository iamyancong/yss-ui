import test from 'node:test';
import assert from 'node:assert/strict';
import { filterOrders, mockOrders, statusText } from '../src/mock/orders.ts';

test('Mock 数据为离线固定数据且标识字段为字符串', () => {
  assert.equal(mockOrders.length, 8);
  for (const item of mockOrders) {
    assert.equal(typeof item.id, 'string');
    assert.equal(typeof item.amount, 'string');
    assert.ok(item.id.length > 0);
    assert.ok(item.orderNo.startsWith('YS-2026-'));
  }
});

test('关键字过滤支持订单号与客户名，且忽略大小写与空白', () => {
  assert.equal(filterOrders('').length, 8);
  assert.equal(filterOrders('  ').length, 8);
  assert.equal(filterOrders('YS-2026-0003').length, 1);
  assert.equal(filterOrders('ys-2026-0003')[0].customer, '远山数据');
  assert.equal(filterOrders('青松')[0].orderNo, 'YS-2026-0001');
  assert.equal(filterOrders('不存在的客户').length, 0);
});

test('过滤可基于传入的当前数据源（列表增删改后生效）', () => {
  const next = [...mockOrders, { ...mockOrders[0], id: 'local-1', orderNo: 'YS-2026-9999', customer: '新增客户' }];
  assert.equal(filterOrders('新增客户', next).length, 1);
  assert.equal(filterOrders('', next).length, 9);
});

test('状态文案覆盖全部枚举值', () => {
  const statuses = new Set(mockOrders.map(item => item.status));
  for (const status of statuses) assert.ok(statusText[status]);
});
