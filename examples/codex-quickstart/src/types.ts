/** 表单三态：0 新增、1 编辑、2 查看（对齐 YFormily 的 mode 取值）。 */
export type FormMode = 0 | 1 | 2;

/** 订单状态。 */
export type OrderStatus = 'pending' | 'processing' | 'done' | 'cancelled';

/** 本地 Mock 订单记录；id 等标识字段按字符串透传，禁止数字转换。 */
export interface OrderRecord {
  id: string;
  orderNo: string;
  customer: string;
  amount: string;
  status: OrderStatus;
  owner: string;
  createdAt: string;
  remark: string;
}

/** 表单可写字段（不含由本地服务生成的 id 与 createdAt）。 */
export type OrderFormValues = Omit<OrderRecord, 'id' | 'createdAt'>;

/** YTable 分页对象，与组件默认结构保持一致。 */
export interface PaginationState {
  current: number;
  pageSize: number;
  total: number;
  showSizeChanger: boolean;
  showQuickJumper: boolean;
  pageSizeOptions: string[];
  remote: boolean;
}
