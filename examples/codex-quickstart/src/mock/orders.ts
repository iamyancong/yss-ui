import type { OrderRecord } from '../types';

/**
 * 本地 Mock 数据：完全离线，不依赖任何企业内部 GitLab、私有 npm 源或内部 API。
 * 数值型字段（amount）按字符串保存，遵守「接口 number 字段按字符串透传」硬规则。
 */
export const mockOrders: OrderRecord[] = [
  {
    id: '1001',
    orderNo: 'YS-2026-0001',
    customer: '青松科技',
    amount: '12800.00',
    status: 'pending',
    owner: '林一',
    createdAt: '2026-12-01 09:12:00',
    remark: '首次试单',
  },
  {
    id: '1002',
    orderNo: 'YS-2026-0002',
    customer: '海风网络',
    amount: '36500.50',
    status: 'processing',
    owner: '陈二',
    createdAt: '2026-12-02 14:30:00',
    remark: '',
  },
  {
    id: '1003',
    orderNo: 'YS-2026-0003',
    customer: '远山数据',
    amount: '8900.00',
    status: 'done',
    owner: '林一',
    createdAt: '2026-12-03 10:05:00',
    remark: '已验收',
  },
  {
    id: '1004',
    orderNo: 'YS-2026-0004',
    customer: '北辰信息',
    amount: '52100.00',
    status: 'cancelled',
    owner: '周三',
    createdAt: '2026-12-04 16:48:00',
    remark: '客户撤回',
  },
  {
    id: '1005',
    orderNo: 'YS-2026-0005',
    customer: '云谷软件',
    amount: '7600.80',
    status: 'pending',
    owner: '陈二',
    createdAt: '2026-12-05 08:20:00',
    remark: '',
  },
  {
    id: '1006',
    orderNo: 'YS-2026-0006',
    customer: '星河智能',
    amount: '24300.00',
    status: 'processing',
    owner: '吴四',
    createdAt: '2026-12-06 11:36:00',
    remark: '需要加急',
  },
  {
    id: '1007',
    orderNo: 'YS-2026-0007',
    customer: '临川传媒',
    amount: '15800.00',
    status: 'done',
    owner: '周三',
    createdAt: '2026-12-07 13:02:00',
    remark: '',
  },
  {
    id: '1008',
    orderNo: 'YS-2026-0008',
    customer: '白鹭物联',
    amount: '49900.00',
    status: 'pending',
    owner: '吴四',
    createdAt: '2026-12-08 15:44:00',
    remark: '等待合同',
  },
];

/** 状态文案映射，避免在模板里散落魔法字符串。 */
export const statusText: Record<OrderRecord['status'], string> = {
  pending: '待处理',
  processing: '处理中',
  done: '已完成',
  cancelled: '已取消',
};

/**
 * 按订单号或客户名做本地关键字过滤（纯函数，便于单元测试）。
 * @param keyword 关键字
 * @param source 数据源，默认内置 Mock，可由业务列表传入当前数据
 * @returns 过滤后的记录
 */
export const filterOrders = (keyword: string, source: OrderRecord[] = mockOrders): OrderRecord[] => {
  const key = keyword.trim().toLowerCase();
  if (!key) return [...source];
  return source.filter(item => item.orderNo.toLowerCase().includes(key) || item.customer.toLowerCase().includes(key));
};
