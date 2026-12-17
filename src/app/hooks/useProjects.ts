import {designSpecProgress,type DesignSpec} from '../lib/designSpec';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { listProjects, loadListedStates, STATE_PENDING, type ProjectListItem } from '../lib/projectsDb';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { listLocalProjects, type LocalProject } from '../lib/localProjects';
import { builderSteps } from '../data/builderSteps';
import { friendlyError } from '../lib/friendlyError';

/** A draft saved on this device, shaped like a cloud project row. */
function fromLocal(p: LocalProject): ProjectListItem {
  const state = (p.state ?? {}) as Record<string, unknown>;
  const at = p.updated_at ?? new Date(0).toISOString();
  return {
    id: p.id,
    product_id: p.product_id,
    name: p.name || 'Untitled project',
    garment_type: p.flow_type === 'packaging' ? 'packaging' : p.product_id === 'labels' ? 'labels' : typeof state.garmentType === 'string' ? state.garmentType : 'tshirt',
    flow_type: p.flow_type ?? 'techpack',
    progress: p.product_id==='design-techpack'&&state.designSpec?designSpecProgress(state.designSpec as DesignSpec):Math.round(Math.min(100, Math.max(0, (p.current_step / builderSteps.length) * 100))),
    current_step: p.current_step,
    state,
    updated_at: at,
    created_at: at,
  };
}

/*
 * One shared list for the whole app (Projects, Home, the search palette, orders…): fetched once, shown at once on
 * every later visit, and quietly refreshed in the background. Changes made through setProjects show everywhere.
 */
type Store = { owner: string | null; projects: ProjectListItem[]; loaded: boolean; at: number; pending: Promise<void> | null };
const store: Store = { owner: null, projects: [], loaded: false, at: 0, pending: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const FRESH_MS = 20_000;
if (typeof window !== 'undefined') window.addEventListener('ceriga:projects-changed', () => { store.at = 0; if (listeners.size) void load(store.owner, store.owner !== null, true); });

async function load(owner: string | null, signedIn: boolean, force = false): Promise<void> {
  if (store.owner !== owner) Object.assign(store, { owner, projects: [], loaded: false, at: 0, pending: null });
  if (!force && store.loaded && Date.now() - store.at < FRESH_MS) return;
  if (store.pending) return store.pending;
  const run = (async () => {
    // Let `run` be assigned before anything below can finish (the signed-out path doesn't wait on anything).
    await Promise.resolve();
    try {
      let next: ProjectListItem[];
      if (!isSupabaseConfigured) {
        // No cloud database: the Builder saves drafts on this device instead.
        next = (await listLocalProjects().catch(() => [])).map(fromLocal).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      } else if (!signedIn) next = [];
      // Names only: each design is fetched when something on screen needs it (requestProjectDesigns).
      else next = await listProjects({ designs: 'none' });
      if (store.owner !== owner) return;
      Object.assign(store, { projects: next, loaded: true, at: Date.now() });
    } catch (err) {
      if (!store.loaded) toast.error(friendlyError(err, 'Your projects couldn’t be loaded. Refresh the page to try again.'));
      Object.assign(store, { loaded: true });
    } finally {
      if (store.pending === run) store.pending = null;
      emit();
    }
  })();
  store.pending = run;
  return run;
}

const isPending = (p: ProjectListItem) => Boolean((p.state as Record<string, unknown> | null)?.[STATE_PENDING]);
const wanted = new Set<string>(), inFlight = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** Ask for these projects' designs. Requests from the same moment are fetched together, a few at a time. */
export function requestProjectDesigns(ids: string[]) {
  if (!isSupabaseConfigured) return;
  for (const id of ids) if (!inFlight.has(id) && !id.startsWith('local-')) wanted.add(id);
  if (!wanted.size || flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null; void flush(); }, 30);
}
async function flush() {
  const owner = store.owner;
  while (wanted.size) {
    const ids = [...wanted].slice(0, 6);
    ids.forEach((id) => { wanted.delete(id); inFlight.add(id); });
    try {
      const got = await loadListedStates(ids);
      if (store.owner !== owner) return;
      if (got.size) {
        store.projects = store.projects.map((p) => {
          const full = got.get(p.id);
          return full && (isPending(p) || full.updated_at >= p.updated_at) ? { ...p, state: full.state, updated_at: full.updated_at } : p;
        });
        emit();
      }
    } catch { /* thumbnails stay plain; the next view asks again */ }
    finally { ids.forEach((id) => inFlight.delete(id)); }
  }
}

/** Change the shared list right away (rename, delete, copy), before or without a refetch. */
export function updateProjects(change: (projects: ProjectListItem[]) => ProjectListItem[]) {
  store.projects = change(store.projects);
  emit();
}

/**
 * The signed-in customer's saved projects, newest first. Designs (`state`) arrive as thumbnails ask for them;
 * pages that read every project's design (brand use, order details) pass `{ designs: true }` to fetch them all.
 */
export function useProjects({ designs = false }: { designs?: boolean } = {}) {
  const { isAuthenticated, authReady, user } = useAuth();
  const owner = isAuthenticated ? user?.id ?? 'me' : null;
  const [, rerender] = useState(0);
  useEffect(() => {
    const listener = () => rerender((n) => n + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  useEffect(() => {
    if (authReady) void load(owner, isAuthenticated);
  }, [authReady, owner, isAuthenticated]);

  const same = store.owner === owner;
  const pendingIds = designs && same ? store.projects.filter(isPending).map((p) => p.id).join() : '';
  useEffect(() => { if (pendingIds) requestProjectDesigns(pendingIds.split(',')); }, [pendingIds]);
  const setProjects = useCallback((change: ProjectListItem[] | ((projects: ProjectListItem[]) => ProjectListItem[])) =>
    updateProjects(typeof change === 'function' ? change : () => change), []);
  const refresh = useCallback(() => load(owner, isAuthenticated, true), [owner, isAuthenticated]);
  return { projects: same ? store.projects : [], setProjects, loading: !authReady || !same || !store.loaded, refresh };
}
