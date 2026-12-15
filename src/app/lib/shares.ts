import { getSupabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Ceriga links: a read-only snapshot of a drop or a design that anyone with the link can open at /s/<token>.
 * The owner chooses what goes in (prices or not). Updating a link re-takes the snapshot under the same address;
 * stopping it makes the address show "no longer shared".
 */
export type ShareKind = 'drop' | 'project';
export type SharePiece = {
  name: string;
  code?: string;
  type?: string;
  fabric?: string;
  colourways: { name: string; hex: string }[];
  sizes?: string;
  wholesale?: string;
  retail?: string;
  note?: string;
  image?: string;
  /** Back view, when the garment has one. */
  back?: string;
};
export type SharePayload = {
  v: 1;
  kind: ShareKind;
  brand?: string;
  title: string;
  meta: string[];
  terms?: string;
  pieces: SharePiece[];
};
export type ShareLink = { token: string; kind: ShareKind; refId: string; title: string; createdAt: string; updatedAt: string; views: number };

export const sharesAvailable = isSupabaseConfigured;

export const shareUrl = (token: string) => `${window.location.origin}/s/${token}`;

function newToken() {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

const unavailable = (error: unknown) => {
  const code = (error as { code?: string })?.code;
  return code === '42P01' || code === 'PGRST205' || code === 'PGRST204' || code === 'PGRST202' || code === '42883';
};
const friendly = (error: unknown) =>
  unavailable(error) ? new Error('Sharing isn’t switched on for this workspace yet.') : error instanceof Error ? error : new Error('The link couldn’t be saved. Try again in a moment.');

async function ownerId() {
  const { data } = await getSupabase().auth.getUser();
  if (!data.user) throw new Error('Sign in to share links.');
  return data.user.id;
}

const row = (r: { token: string; kind: ShareKind; ref_id: string; title: string; created_at: string; updated_at: string; views: number }): ShareLink =>
  ({ token: r.token, kind: r.kind, refId: r.ref_id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at, views: r.views });

export async function listShares(kind: ShareKind, refId: string): Promise<ShareLink[]> {
  if (!sharesAvailable) return [];
  const owner = await ownerId();
  const { data, error } = await getSupabase().from('shares').select('token,kind,ref_id,title,created_at,updated_at,views')
    .eq('owner_id', owner).eq('kind', kind).eq('ref_id', refId).eq('revoked', false).order('created_at', { ascending: false });
  if (error) { if (unavailable(error)) return []; throw friendly(error); }
  return (data ?? []).map(row);
}

export async function createShare(kind: ShareKind, refId: string, payload: SharePayload): Promise<ShareLink> {
  if (!sharesAvailable) throw new Error('Sign in to share links.');
  const owner = await ownerId();
  const token = newToken();
  const { data, error } = await getSupabase().from('shares')
    .insert({ token, owner_id: owner, kind, ref_id: refId, title: payload.title, payload })
    .select('token,kind,ref_id,title,created_at,updated_at,views').single();
  if (error) throw friendly(error);
  return row(data);
}

export async function updateShare(token: string, payload: SharePayload): Promise<void> {
  const { error } = await getSupabase().from('shares').update({ title: payload.title, payload, updated_at: new Date().toISOString() }).eq('token', token);
  if (error) throw friendly(error);
}

/** The address stops working. The row stays so the owner's history is intact. */
export async function stopShare(token: string): Promise<void> {
  const { error } = await getSupabase().from('shares').update({ revoked: true, updated_at: new Date().toISOString() }).eq('token', token);
  if (error) throw friendly(error);
}

/** Read one shared page. Works signed out. Null when the link is wrong or was stopped. */
export async function readShare(token: string): Promise<{ payload: SharePayload; updatedAt: string } | null> {
  if (!sharesAvailable) return null;
  const { data, error } = await getSupabase().rpc('get_share', { share_token: token });
  if (error) { if (unavailable(error)) return null; throw error; }
  const first = Array.isArray(data) ? data[0] : data;
  return first?.payload ? { payload: first.payload as SharePayload, updatedAt: first.updated_at as string } : null;
}
