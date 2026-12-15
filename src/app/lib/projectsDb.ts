import { getSupabase, isSupabaseConfigured } from './supabaseClient';
import type { ProjectFlowType } from './projectFlow';
import { deleteLocalProject, getLocalProject, saveLocalProject } from './localProjects';
import { migrateProjectState, packProjectState, unpackProjectState, type ImageStore } from './projectDocument';

/* Cloud saves use the same format as local ones: a version number, and large images moved out of the row into
   the private `project-images` bucket (<user>/<hash>), swapped back on load. Rows saved before this keep their
   inline images and are packed on their next save. */
const BUCKET = 'project-images';
/** Tells the shared project list (useProjects) that a save happened elsewhere, so it refetches on next view. */
const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event('ceriga:projects-changed')); };
const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
export async function cloudImageStore(): Promise<ImageStore> {
  const supabase = getSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be signed in to save a project');
  const storage = supabase.storage.from(BUCKET);
  const path = (id: string) => `${user.id}/${id}`;
  return {
    async has(id) {
      const { data } = await storage.list(user.id, { search: id, limit: 1 });
      return Boolean(data?.some(file => file.name === id));
    },
    async put(id, dataUrl) {
      const blob = await (await fetch(dataUrl)).blob();
      const { error } = await storage.upload(path(id), blob, { contentType: blob.type, upsert: false });
      if (error && !/exists|duplicate/i.test(error.message)) throw error;
    },
    async get(id) {
      // Superadmins open other people's projects: the image lives under the owner's folder.
      const { data } = await storage.download(path(id));
      return data ? toDataUrl(data) : undefined;
    },
    async keys() {
      const { data } = await storage.list(user.id, { limit: 1000 });
      return (data ?? []).map(file => file.name);
    },
    async remove(ids) { if (ids.length) await storage.remove(ids.map(path)); },
  };
}
/** Read store for one owner's images (their own projects, or a superadmin viewing a customer's). */
function ownerImageStore(ownerId: string): ImageStore {
  const storage = getSupabase().storage.from(BUCKET);
  return {
    async has() { return true; },
    async put() { throw new Error('Read only'); },
    async get(id) { const { data } = await storage.download(`${ownerId}/${id}`); return data ? toDataUrl(data) : undefined; },
    async keys() { return []; },
    async remove() { /* read only */ },
  };
}
const fromCloud = async <T extends { state: Record<string, unknown>; user_id: string }>(row: T): Promise<T> =>
  ({ ...row, state: await unpackProjectState(row.state ?? {}, ownerImageStore(row.user_id)) });

export type ProjectRow = {
  id: string;
  user_id: string;
  product_id: string;
  name: string;
  garment_type: string;
  flow_type: ProjectFlowType;
  progress: number;
  current_step: number;
  state: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type ProjectListItem = Pick<
  ProjectRow,
  | 'id'
  | 'product_id'
  | 'name'
  | 'garment_type'
  | 'flow_type'
  | 'progress'
  | 'current_step'
  | 'updated_at'
  | 'created_at'
  | 'state'
>;

export type UpsertProjectInput = {
  id?: string;
  productId: string;
  name: string;
  garmentType: string;
  flowType: ProjectFlowType;
  progress: number;
  currentStep: number;
  state: Record<string, unknown>;
};

function requireConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error('Database is not configured. Add Supabase keys to .env');
  }
}

/* Lists show pictures, they don't edit them. So instead of downloading every image of every project (slow, and
   it ran on every page with a project list), image references become signed links the browser loads as each
   thumbnail appears. Opening a project still restores full images (getProject). Never save a listed state back. */
const IMAGE_REF = 'ceriga-image:';
const LINK_HOURS = 12;
const signed = new Map<string, { url: string; until: number }>();

function collectRefs(value: unknown, into: Set<string>) {
  if (typeof value === 'string') { if (value.startsWith(IMAGE_REF)) into.add(value.slice(IMAGE_REF.length)); return; }
  if (Array.isArray(value)) { for (const item of value) collectRefs(item, into); return; }
  if (value && typeof value === 'object') for (const item of Object.values(value)) collectRefs(item, into);
}
function swapRefs(value: unknown, link: (id: string) => string | undefined): unknown {
  if (typeof value === 'string') return value.startsWith(IMAGE_REF) ? link(value.slice(IMAGE_REF.length)) ?? value : value;
  if (Array.isArray(value)) return value.map(item => swapRefs(item, link));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, swapRefs(item, link)]));
  return value;
}

type ListRow = ProjectListItem & { user_id: string };
const META_COLUMNS = 'id, user_id, product_id, name, garment_type, flow_type, progress, current_step, updated_at, created_at';
const LIST_COLUMNS = `${META_COLUMNS}, state`;
/** Marks a listed project whose design hasn't arrived yet (thumbnails wait instead of drawing a default garment). */
export const STATE_PENDING = '__listPending';
/** Listed designs by project, kept for the session and refetched only when the project changes (updated_at). */
const listedStates = new Map<string, { at: string; state: Record<string, unknown> }>();

/** Rows as list items: one signing request per owner for all their pictures, then references swapped for links. */
async function listItems(rows: ListRow[]): Promise<ProjectListItem[]> {
  const storage = getSupabase().storage.from(BUCKET);
  const now = Date.now();
  const byOwner = new Map<string, Set<string>>();
  for (const row of rows) {
    const refs = new Set<string>();
    collectRefs(row.state, refs);
    const wanted = byOwner.get(row.user_id) ?? new Set<string>();
    for (const id of refs) if ((signed.get(`${row.user_id}/${id}`)?.until ?? 0) < now + 600_000) wanted.add(id);
    byOwner.set(row.user_id, wanted);
  }
  await Promise.all([...byOwner].filter(([, ids]) => ids.size).map(async ([owner, ids]) => {
    const paths = [...ids].map(id => `${owner}/${id}`);
    for (let i = 0; i < paths.length; i += 500) {
      const { data } = await storage.createSignedUrls(paths.slice(i, i + 500), LINK_HOURS * 3600);
      for (const item of data ?? []) if (item.path && item.signedUrl) signed.set(item.path, { url: item.signedUrl, until: now + LINK_HOURS * 3600_000 });
    }
  }));
  return rows.map(({ user_id: owner, ...row }) => {
    const state = migrateProjectState((swapRefs(row.state ?? {}, id => signed.get(`${owner}/${id}`)?.url) ?? {}) as Record<string, unknown>);
    listedStates.set(row.id, { at: row.updated_at, state });
    return { ...row, state };
  });
}

/** Designs for these projects (newest saves only), ready for thumbnails; also kept for the session. */
export async function loadListedStates(ids: string[]): Promise<Map<string, ProjectListItem>> {
  const out = new Map<string, ProjectListItem>();
  if (!ids.length) return out;
  const { data, error } = await getSupabase().from('projects').select(LIST_COLUMNS).in('id', ids);
  if (error) throw error;
  for (const item of await listItems((data ?? []) as ListRow[])) out.set(item.id, item);
  return out;
}

/**
 * All projects, newest first. Names and details only (tiny); a project's design, which can be megabytes, is
 * fetched when it is needed: `designs: 'all'` fetches every one in small batches, `'none'` leaves them to
 * loadListedStates (thumbnails ask as they scroll into view). Designs already fetched this session are reused.
 */
export async function listProjects(options: { designs?: 'all' | 'none'; onProgress?: (projects: ProjectListItem[]) => void } = {}): Promise<ProjectListItem[]> {
  requireConfigured();
  const supabase = getSupabase();
  const { data, error } = await supabase.from('projects').select(META_COLUMNS).order('updated_at', { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as Omit<ListRow, 'state'>[];
  const build = (): ProjectListItem[] => rows.map(({ user_id: _owner, ...row }) => {
    const kept = listedStates.get(row.id);
    return { ...row, state: kept?.at === row.updated_at ? kept.state : { [STATE_PENDING]: true } };
  });
  const missing = rows.filter(row => listedStates.get(row.id)?.at !== row.updated_at).map(row => row.id);
  if (!missing.length || options.designs === 'none') return build();
  options.onProgress?.(build());
  for (let i = 0; i < missing.length; i += 6) {
    await loadListedStates(missing.slice(i, i + 6));
    options.onProgress?.(build());
  }
  return build();
}

/** Rename without re-saving the design: one small update. */
export async function renameProject(id: string, name: string): Promise<{ updated_at: string }> {
  if (id.startsWith('local-')) {
    const local = await getLocalProject<Record<string, unknown>>(id);
    if (local) await saveLocalProject({ ...local, name });
    return { updated_at: new Date().toISOString() };
  }
  requireConfigured();
  const { data, error } = await getSupabase().from('projects').update({ name }).eq('id', id).select('updated_at').single();
  if (error) throw error;
  const kept = listedStates.get(id);
  if (kept) kept.at = (data as { updated_at: string }).updated_at;
  return data as { updated_at: string };
}

/** Delete several projects in one request. */
export async function deleteProjects(ids: string[]): Promise<void> {
  const local = ids.filter(id => id.startsWith('local-')), cloud = ids.filter(id => !id.startsWith('local-'));
  await Promise.all(local.map(id => deleteLocalProject(id)));
  if (!cloud.length) return;
  requireConfigured();
  const { error } = await getSupabase().from('projects').delete().in('id', cloud);
  if (error) throw error;
}

/** Copy your own projects as they are saved (pictures already stored are shared, nothing is re-uploaded). */
export async function duplicateProjects(ids: string[], nameOf: (name: string) => string = name => `${name} copy`): Promise<ProjectListItem[]> {
  const cloud = ids.filter(id => !id.startsWith('local-'));
  const copies: ProjectListItem[] = [];
  for (const id of ids.filter(id => id.startsWith('local-'))) {
    const row = await duplicateProject(id).catch(() => null);
    if (row) copies.push(row);
  }
  if (!cloud.length) return copies;
  requireConfigured();
  const supabase = getSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be signed in to copy a project');
  const { data: sources, error } = await supabase.from('projects').select('user_id, product_id, name, garment_type, flow_type, progress, current_step, state').in('id', cloud);
  if (error) throw error;
  const own = ((sources ?? []) as (Omit<ProjectRow, 'id' | 'created_at' | 'updated_at'>)[]).filter(row => row.user_id === user.id);
  if (own.length) {
    const { data, error: insertError } = await supabase.from('projects')
      .insert(own.map(row => ({ ...row, name: nameOf(row.name) })))
      .select(LIST_COLUMNS);
    if (insertError) throw insertError;
    copies.push(...await listItems((data ?? []) as ListRow[]));
  }
  return copies;
}

export async function getProject(id: string): Promise<ProjectRow | null> {
  requireConfigured();
  const supabase = getSupabase();
  const { data, error } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? fromCloud(data as ProjectRow) : null;
}

export async function upsertProject(input: UpsertProjectInput): Promise<ProjectRow> {
  // A listed design that hasn't arrived yet must never overwrite the real one.
  if ((input.state as Record<string, unknown> | null)?.[STATE_PENDING]) throw new Error('This project is still loading. Try again in a moment.');
  if (!isSupabaseConfigured || input.id?.startsWith('local-')) {
    // No cloud database: keep the draft on this device, as the Builder does.
    const id = input.id ?? `local-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    await saveLocalProject({ id, name: input.name, product_id: input.productId, current_step: input.currentStep, state: input.state, flow_type: input.flowType });
    return { id, user_id: 'local', product_id: input.productId, name: input.name, garment_type: input.garmentType, flow_type: input.flowType, progress: input.progress, current_step: input.currentStep, state: input.state, created_at: now, updated_at: now };
  }
  requireConfigured();
  const supabase = getSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error('You must be signed in to save a project');

  const payload = {
    ...(input.id ? { id: input.id } : {}),
    user_id: user.id,
    product_id: input.productId,
    name: input.name,
    garment_type: input.garmentType,
    flow_type: input.flowType,
    progress: Math.round(Math.min(100, Math.max(0, input.progress))),
    current_step: input.currentStep,
    state: await packProjectState(input.state, await cloudImageStore()),
  };

  const { data, error } = await supabase
    .from('projects')
    .upsert(payload, { onConflict: 'id' })
    .select('*')
    .single();
  if (error) throw error;
  changed();
  // The caller already has the full state; skip downloading the images it just uploaded.
  return { ...(data as ProjectRow), state: input.state };
}

export async function deleteProject(id: string): Promise<void> {
  if (id.startsWith('local-')) return deleteLocalProject(id);
  requireConfigured();
  const supabase = getSupabase();
  const { error } = await supabase.from('projects').delete().eq('id', id);
  if (error) throw error;
  changed();
}

/** Clone a project as a new row (new id, “Copy of …” name). */
export async function duplicateProject(id: string): Promise<ProjectRow> {
  const source = await getProject(id);
  if (!source) throw new Error('Project not found');
  const baseName = source.name.replace(/^Copy of\s+/i, '').trim() || 'Project';
  return upsertProject({
    productId: source.product_id,
    name: `Copy of ${baseName}`,
    garmentType: source.garment_type,
    flowType: source.flow_type,
    progress: source.progress,
    currentStep: source.current_step,
    state: structuredClone(source.state ?? {}),
  });
}

export function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}
