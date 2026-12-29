import { getSupabase } from './supabaseClient';
import type { CardLanguage, JobCard, PhotoCheck } from '../../../shared/factoryAi';

type Asked = { orderId: string; factoryId: string; language: CardLanguage };
async function ask<T>(body: Record<string, unknown>): Promise<T | null> {
  const { data, error, response } = await getSupabase().functions.invoke('factory-ai', { body });
  if (error) {
    const said = await response?.json().catch(() => null) as { error?: string } | null | undefined;
    throw new Error(said?.error || 'Ceriga AI could not finish this. Try again in a minute.');
  }
  return (data as { result?: T | null } | null)?.result ?? null;
}
/** The saved steps for this order and language, if the team already asked for them. Never costs anything. */
export const savedJobCard = (asked: Asked) => ask<JobCard>({ ...asked, action: 'card', start: false });
export const writeJobCard = (asked: Asked) => ask<JobCard>({ ...asked, action: 'card', start: true });
export const checkPhotos = (asked: Asked, photoIds: string[]) => ask<PhotoCheck>({ ...asked, action: 'photos', photoIds, start: true });
