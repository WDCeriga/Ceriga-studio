export type NotificationTask = 'quote' | 'revise_quote' | 'production_update' | 'submit_qc' | 'revise_qc' | 'dispatch' | 'reply';
export type ManufacturerNotification = {
  id: string;
  groupKey: string;
  title: string;
  body: string;
  href: string | null;
  category: string;
  orderId: string | null;
  product: string | null;
  read: boolean;
  at: string;
  repeats: number;
  task: NotificationTask | null;
};
export type ManufacturerNotificationPage = {
  rows: ManufacturerNotification[];
  total: number;
  unread: number;
  generatedAt: string;
};
const tasks = ['quote', 'revise_quote', 'production_update', 'submit_qc', 'revise_qc', 'dispatch', 'reply'];
export function parseManufacturerNotifications(value: unknown): ManufacturerNotificationPage {
  const p = value as ManufacturerNotificationPage;
  if (!p || !Array.isArray(p.rows) || !Number.isSafeInteger(p.total) || p.total < 0 || !Number.isSafeInteger(p.unread) || p.unread < 0 || !Number.isFinite(Date.parse(p.generatedAt)) || p.rows.some(n => !n || typeof n.id !== 'string' || typeof n.groupKey !== 'string' || typeof n.title !== 'string' || typeof n.body !== 'string' || typeof n.category !== 'string' || typeof n.read !== 'boolean' || !Number.isFinite(Date.parse(n.at)) || !Number.isSafeInteger(n.repeats) || n.repeats < 1 || n.task !== null && !tasks.includes(n.task) || n.href !== null && typeof n.href !== 'string')) throw Error('Invalid notification response');
  return p;
}
export function notificationDestination(href?: string | null) {
  if (!href || !/^\/manufacturer(?:\/|$)/.test(href) || href.includes('\\')) return null;
  return href.replace('/manufacturer/quality-control', '/manufacturer/quality');
}
