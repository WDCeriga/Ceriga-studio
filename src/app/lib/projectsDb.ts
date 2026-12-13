import { getSupabase, isSupabaseConfigured } from './supabaseClient';
import type { ProjectFlowType } from './projectFlow';
import { deleteLocalProject, saveLocalProject } from './localProjects';
import { packProjectState, unpackProjectState, type ImageStore } from './projectDocument';

/* Cloud saves use the same format as local ones: a version number, and large images moved out of the row into
   the private `project-images` bucket (<user>/<hash>), swapped back on load. Rows saved before this keep their
   inline images and are packed on their next save. */
const BUCKET = 'project-images';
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

export async function listProjects(): Promise<ProjectListItem[]> {
  requireConfigured();
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('projects')
    .select(
      'id, user_id, product_id, name, garment_type, flow_type, progress, current_step, updated_at, created_at, state',
    )
    .order('updated_at', { ascending: false });

  if (error) throw error;
  return Promise.all(((data ?? []) as (ProjectListItem & { user_id: string })[]).map(row => fromCloud(row)));
}

export async function getProject(id: string): Promise<ProjectRow | null> {
  requireConfigured();
  const supabase = getSupabase();
  const { data, error } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? fromCloud(data as ProjectRow) : null;
}

export async function upsertProject(input: UpsertProjectInput): Promise<ProjectRow> {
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
  // The caller already has the full state; skip downloading the images it just uploaded.
  return { ...(data as ProjectRow), state: input.state };
}

export async function deleteProject(id: string): Promise<void> {
  if (id.startsWith('local-')) return deleteLocalProject(id);
  requireConfigured();
  const supabase = getSupabase();
  const { error } = await supabase.from('projects').delete().eq('id', id);
  if (error) throw error;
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
