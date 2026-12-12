export type MessageOrder = {
  id: string;
  title: string;
  garment: string;
  phase: 'quotation' | 'production';
};
export type MessageOrderPage = {
  rows: MessageOrder[];
  total: number;
  page: number;
  pageSize: 20;
};
export function parseMessageOrders(value: unknown): MessageOrderPage {
  const p = value as MessageOrderPage;
  if (!p || !Array.isArray(p.rows) || !Number.isSafeInteger(p.total) || p.total < 0 || !Number.isSafeInteger(p.page) || p.page < 1 || p.pageSize !== 20 || p.rows.length > 20 || p.rows.some(o => !o || typeof o.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.id) || typeof o.title !== 'string' || typeof o.garment !== 'string' || !['quotation', 'production'].includes(o.phase))) throw Error('Invalid order lookup response');
  return p;
}
export function messageOrderDestination(order: MessageOrder) {
  return (order.phase === 'quotation' ? '/manufacturer/quotations/' : '/manufacturer/orders/') + order.id + '?section=requests';
}
