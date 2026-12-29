import type { BoardOrder } from './ordersBoard';
import { getSupabase } from './supabaseClient';

/** Pictures and people for the factory's order pages (supabase/migrations/202612290006_factory_floor.sql). */
export type Teammate = { id: string; name: string; role: string; me: boolean };
export type FloorData = { covers: Record<string, string>; /** Artwork of orders that came without a garment picture. */ art?: Record<string, string>; people: Record<string, string[]>; team: Teammate[]; canAssign: boolean };

export async function loadFloor(): Promise<FloorData> {
  const { data, error } = await getSupabase().rpc('factory_floor');
  if (error) throw error;
  const floor = data as FloorData | null;
  if (!floor || typeof floor.covers !== 'object' || typeof floor.people !== 'object' || !Array.isArray(floor.team)) throw new Error('Unexpected answer from factory_floor');
  return floor;
}
export async function assignTeammate(userId: string, orderId: string, on: boolean) {
  const { error } = await getSupabase().rpc('factory_team_assign_order', { p_user: userId, p_order: orderId, p_enabled: on });
  if (error) throw error;
}

// ---------------------------------------------------------------- Pictures
/** One download per picture for as long as the page is open, a few at a time so lists stay quick on factory wifi. */
const covers = new Map<string, Promise<string | null>>();
const waiting: (() => void)[] = [];
let running = 0;
const slot = () => new Promise<void>(resolve => { if (running < 4) { running++; resolve(); } else waiting.push(resolve); });
const free = () => { const next = waiting.shift(); if (next) next(); else running--; };

export function loadCover(orderId: string, factoryId: string, documentId: string): Promise<string | null> {
  const key = factoryId + documentId, known = covers.get(key);
  if (known) return known;
  const picture = (async () => {
    await slot();
    try {
      const { data, error, response } = await getSupabase().functions.invoke('factory-order-document', { body: { orderId, factoryId, documentId, cover: true } });
      const type = response?.headers.get('x-ceriga-file-type');
      if (error || !(data instanceof Blob) || !type?.startsWith('image/')) { covers.delete(key); return null; }
      return URL.createObjectURL(data.slice(0, data.size, type));
    } catch { covers.delete(key); return null; } finally { free(); }
  })();
  covers.set(key, picture);
  return picture;
}

// ---------------------------------------------------------------- The board
/** Columns of the floor, left to right as work moves through the factory. */
export const FLOOR_COLUMNS = ['request', 'waiting', 'preparation', 'cutting_sewing', 'finishing', 'qc', 'shipping'] as const;
export type FloorColumn = typeof FLOOR_COLUMNS[number];
export function floorColumn(order: BoardOrder): FloorColumn | null {
  if (order.group === 'delivered' || order.group === 'declined') return null;
  if (order.group === 'quote' || order.group === 'approval') return order.owner === 'factory' ? 'request' : 'waiting';
  if (order.group === 'qc' || order.group === 'shipping') return order.group;
  return order.where === 'cutting_sewing' || order.where === 'finishing' ? order.where : 'preparation';
}
export const pieces = (orders: Pick<BoardOrder, 'units'>[]) => orders.reduce((total, order) => total + (Number(order.units) > 0 ? Number(order.units) : 0), 0);
export const initials = (name: string) => name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(part => part[0]!.toUpperCase()).join('') || '?';
