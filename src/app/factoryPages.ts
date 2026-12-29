import type { ComponentType } from 'react';

/** Code of every factory page. The workspace fetches the rest once the first page is up, so later clicks open at once. */
export const factoryPages = {
  home: async () => (await import('./pages/manufacturer/ManufacturerDashboard')).ManufacturerDashboard,
  orders: async () => (await import('./pages/manufacturer/ManufacturerOrders')).ManufacturerOrders,
  order: async () => (await import('./pages/manufacturer/ManufacturerOrderDetail')).ManufacturerOrderDetail,
  schedule: async () => (await import('./pages/manufacturer/ManufacturerSchedule')).ManufacturerSchedule,
  materials: async () => (await import('./pages/manufacturer/MaterialsSettings')).MaterialsSettings,
  messages: async () => (await import('./pages/manufacturer/ManufacturerMessages')).ManufacturerMessages,
  notifications: async () => (await import('./pages/manufacturer/ManufacturerNotifications')).ManufacturerNotifications,
  team: async () => (await import('./pages/manufacturer/ManufacturerTeam')).ManufacturerTeam,
  statistics: async () => (await import('./pages/manufacturer/ManufacturerStatistics')).ManufacturerStatistics,
  settings: async () => (await import('./pages/manufacturer/ManufacturerSettings')).ManufacturerSettings,
  lines: async () => (await import('./pages/manufacturer/CapacityLinesSettings')).CapacityLinesSettings,
  quotations: async () => (await import('./pages/manufacturer/ManufacturerQuotations')).ManufacturerQuotations,
  fulfilment: async () => (await import('./pages/manufacturer/ManufacturerFulfilment')).ManufacturerFulfilment,
  client: async () => (await import('./components/manufacturer/FactoryHistoryOrders')).FactoryCustomerHistory,
  onboarding: async () => (await import('./pages/manufacturer/ManufacturerOnboarding')).ManufacturerOnboarding,
} satisfies Record<string, () => Promise<ComponentType<object>>>;
export type FactoryPage = keyof typeof factoryPages;

let started = false;
/** One page at a time, only while the browser is idle and not on a connection that asks to save data. */
export function preloadFactoryPages() {
  if (started || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  started = true;
  const queue: FactoryPage[] = ['orders', 'order', 'home', 'schedule', 'messages', 'notifications', 'materials', 'team', 'statistics', 'settings'];
  const idle = (run: () => void) => 'requestIdleCallback' in window ? window.requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 400);
  const next = () => { const page = queue.shift(); if (page) idle(() => void factoryPages[page]().catch(() => { /* Opened again when it is needed. */ }).then(next)); };
  setTimeout(next, 1200);
}
