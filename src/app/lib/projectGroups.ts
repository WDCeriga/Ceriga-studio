import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { friendlyError } from './friendlyError';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Groups: folders on the Projects page. A project of any kind sits in one group at most, and moving it never
 * changes the project. (Collections in drops.ts are different: a release with prices, and a piece can be in several.)
 *
 * Signed in, groups live in `project_groups` + `project_group_items`; changes show at once and are undone with a
 * message if the save fails. Without those tables (or without an account) they are kept on this device, and moved to
 * the account the first time the tables answer.
 */
export type ProjectGroup = {
  id: string;
  name: string;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
  /** Only on this device so far. */
  device?: boolean;
};

const PREFIX = 'ceriga.project-groups:';
const FRESH_MS = 60_000;
const NAME_MAX = 80;
const now = () => new Date().toISOString();
const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id);
const cleanName = (name: string) => name.trim().slice(0, NAME_MAX);
const missing = (error: unknown) => ['42P01', 'PGRST205', 'PGRST204'].includes((error as { code?: string })?.code ?? '');

/** Moves projects into a group, or out of every group when `groupId` is null. */
export function withMoved(groups: ProjectGroup[], projectIds: string[], groupId: string | null, at = now()): ProjectGroup[] {
  const moving = new Set(projectIds);
  return groups.map((g) => {
    const kept = g.projectIds.filter((id) => !moving.has(id));
    const next = g.id === groupId ? [...g.projectIds, ...projectIds.filter((id, i) => !g.projectIds.includes(id) && projectIds.indexOf(id) === i)] : kept;
    return next.length === g.projectIds.length ? g : { ...g, projectIds: next, updatedAt: at };
  });
}

type Entry = { groups: ProjectGroup[]; pulledAt: number; ready: boolean; changes: number };
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
let noTables = false;

function read(scope: string): ProjectGroup[] {
  try {
    const kept = JSON.parse(localStorage.getItem(PREFIX + scope) ?? '[]') as ProjectGroup[];
    return Array.isArray(kept) ? kept.filter((g) => g?.id && g.name).map((g) => ({ ...g, projectIds: g.projectIds ?? [] })) : [];
  } catch { return []; }
}
function entry(scope: string): Entry {
  let e = entries.get(scope);
  if (!e) { e = { groups: read(scope), pulledAt: 0, ready: false, changes: 0 }; entries.set(scope, e); }
  return e;
}
function put(scope: string, groups: ProjectGroup[]) {
  entry(scope).groups = groups;
  try { localStorage.setItem(PREFIX + scope, JSON.stringify(groups)); } catch { /* full: this visit still has them */ }
  emit();
}
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (!event.key?.startsWith(PREFIX)) return;
  const e = entries.get(event.key.slice(PREFIX.length));
  if (e) { e.groups = read(event.key.slice(PREFIX.length)); emit(); }
});

const rows = (userId: string, group: ProjectGroup) => group.projectIds.filter(isUuid).map((project_id) => ({ project_id, group_id: group.id, owner_id: userId }));

async function pull(userId: string) {
  const e = entry(userId);
  if (Date.now() - e.pulledAt < FRESH_MS) return;
  e.pulledAt = Date.now();
  const changes = e.changes;
  const db = getSupabase();
  try {
    const [groups, items] = await Promise.all([
      db.from('project_groups').select('id,name,created_at,updated_at').eq('owner_id', userId),
      db.from('project_group_items').select('project_id,group_id').eq('owner_id', userId).order('added_at'),
    ]);
    if (groups.error) throw groups.error;
    if (items.error) throw items.error;
    noTables = false;
    // Something was changed here while this was loading: keep what is on screen, the next visit reads again.
    if (e.changes !== changes) { e.pulledAt = 0; return; }
    const cloud: ProjectGroup[] = (groups.data ?? []).map((g) => ({
      id: g.id, name: g.name, createdAt: g.created_at, updatedAt: g.updated_at,
      projectIds: (items.data ?? []).filter((i) => i.group_id === g.id).map((i) => i.project_id),
    }));
    const placed = new Set(cloud.flatMap((g) => g.projectIds));
    const waiting = e.groups.filter((g) => g.device && !cloud.some((c) => c.id === g.id))
      .map((g) => ({ ...g, projectIds: g.projectIds.filter((id) => !placed.has(id)) }));
    put(userId, [...cloud, ...waiting]);
    for (const g of waiting) {
      const saved = await db.from('project_groups').upsert({ id: g.id, owner_id: userId, name: g.name, created_at: g.createdAt, updated_at: g.updatedAt });
      if (saved.error) throw saved.error;
      // One at a time: a project deleted since must not stop the others.
      for (const row of rows(userId, g)) await db.from('project_group_items').upsert(row);
      put(userId, entry(userId).groups.map((x) => (x.id === g.id ? { ...x, device: undefined } : x)));
    }
  } catch (error) {
    e.pulledAt = 0;
    if (missing(error)) noTables = true;
    else console.warn('[Ceriga] Project groups could not be loaded', error);
  } finally { e.ready = true; emit(); }
}

/** The signed-in customer's groups (or this device's), with the changes the Projects page makes. */
export function useProjectGroups() {
  const { user, authReady } = useAuth();
  const userId = isSupabaseConfigured ? user?.id ?? null : null;
  const scope = userId ?? 'guest';
  const [, rerender] = useState(0);
  useEffect(() => {
    const listener = () => rerender((n) => n + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  useEffect(() => { if (authReady && userId) void pull(userId); }, [authReady, userId]);

  /** Shows the change, saves it, and puts things back if the save fails. True when it was kept. */
  const change = useCallback(async (next: (groups: ProjectGroup[]) => ProjectGroup[], save: (user: string) => Promise<void>, failed: string) => {
    const e = entry(scope), before = e.groups;
    e.changes += 1;
    put(scope, next(before));
    if (!userId) return true;
    const keepHere = () => put(scope, entry(scope).groups.map((g) => ({ ...g, device: true })));
    if (noTables) { keepHere(); return true; }
    try { await save(userId); return true; } catch (error) {
      if (missing(error)) { noTables = true; keepHere(); return true; }
      put(scope, before);
      e.pulledAt = 0;
      void pull(userId);
      toast.error(friendlyError(error, failed));
      return false;
    }
  }, [scope, userId]);

  const saveItems = async (user: string, group: ProjectGroup) => {
    const list = rows(user, group);
    if (!list.length) return;
    const { error } = await getSupabase().from('project_group_items').upsert(list);
    if (error) throw error;
  };

  const create = useCallback(async (name: string, projectIds: string[] = []) => {
    const at = now();
    const group: ProjectGroup = { id: crypto.randomUUID(), name: cleanName(name) || 'New group', projectIds: [], createdAt: at, updatedAt: at };
    const kept = await change((groups) => withMoved([group, ...groups], projectIds, group.id, at), async (user) => {
      const { error } = await getSupabase().from('project_groups').insert({ id: group.id, owner_id: user, name: group.name });
      if (error) throw error;
      try { await saveItems(user, { ...group, projectIds }); } catch (error) {
        await getSupabase().from('project_groups').delete().eq('id', group.id);
        throw error;
      }
    }, 'The group wasn’t made. Try again in a moment.');
    return kept ? group : null;
  }, [change]);

  const rename = useCallback((id: string, name: string) => {
    const next = cleanName(name);
    if (!next) return Promise.resolve(false);
    return change((groups) => groups.map((g) => (g.id === id ? { ...g, name: next } : g)), async (user) => {
      const { error } = await getSupabase().from('project_groups').update({ name: next }).eq('id', id).eq('owner_id', user);
      if (error) throw error;
    }, 'The new name wasn’t saved. Try again in a moment.');
  }, [change]);

  /** Removes the group only: its projects go back to Projects. */
  const remove = useCallback((id: string) => change((groups) => groups.filter((g) => g.id !== id), async (user) => {
    const { error } = await getSupabase().from('project_groups').delete().eq('id', id).eq('owner_id', user);
    if (error) throw error;
  }, 'The group wasn’t deleted. Try again in a moment.'), [change]);

  const move = useCallback((projectIds: string[], groupId: string | null) => change((groups) => withMoved(groups, projectIds, groupId), async (user) => {
    const ids = projectIds.filter(isUuid);
    if (!ids.length) return;
    if (!groupId) {
      const { error } = await getSupabase().from('project_group_items').delete().in('project_id', ids).eq('owner_id', user);
      if (error) throw error;
      return;
    }
    await saveItems(user, { id: groupId, name: '', projectIds: ids, createdAt: '', updatedAt: '' });
    // Only the order of the list depends on this, so a miss here is not worth a message.
    void getSupabase().from('project_groups').update({ updated_at: now() }).eq('id', groupId).eq('owner_id', user).then(() => undefined);
  }, 'That move wasn’t saved. Try again in a moment.'), [change]);

  const e = entry(scope);
  return { groups: e.groups, ready: !userId ? authReady : e.ready, create, rename, remove, move };
}
