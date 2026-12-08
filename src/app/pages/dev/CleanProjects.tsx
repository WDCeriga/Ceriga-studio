import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../contexts/AuthContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { deleteProject, formatRelativeTime } from '../../lib/projectsDb';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import '../../../styles/projects.css';

type Row = { id: string; name: string; updated_at: string };
const KEEP = 5;

/** Names and dates only: reading full drafts (with their images) is what makes Projects run out of memory. */
async function listLight(): Promise<{ where: 'cloud' | 'device'; rows: Row[] }> {
  if (isSupabaseConfigured) {
    const { data, error } = await getSupabase().from('projects').select('id, name, updated_at').order('updated_at', { ascending: false });
    if (error) throw error;
    return { where: 'cloud', rows: (data ?? []) as Row[] };
  }
  const rows = await new Promise<Row[]>((resolve, reject) => {
    const open = indexedDB.open('ceriga-local-projects', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('projects', { keyPath: 'id' });
    open.onerror = () => reject(new Error('Local drafts could not be opened.'));
    open.onsuccess = () => {
      const db = open.result, found: Row[] = [];
      // One draft at a time, keeping only its name and date.
      const cursor = db.transaction('projects', 'readonly').objectStore('projects').openCursor();
      cursor.onsuccess = () => {
        const at = cursor.result;
        if (!at) { db.close(); resolve(found); return; }
        const value = at.value as { id: string; name?: string; updated_at?: string };
        found.push({ id: value.id, name: value.name || 'Untitled project', updated_at: value.updated_at ?? new Date(0).toISOString() });
        at.continue();
      };
      cursor.onerror = () => { db.close(); reject(new Error('Local drafts could not be read.')); };
    };
  });
  return { where: 'device', rows: rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at)) };
}

/** Dev tool: keep the 5 most recently edited projects and delete the rest, after confirmation. */
export function CleanProjects() {
  const { isAuthenticated, authReady } = useAuth();
  const [list, setList] = useState<{ where: 'cloud' | 'device'; rows: Row[] } | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; failed: string[] } | null>(null);

  const load = useCallback(() => { setError(''); listLight().then(setList, failure => setError(failure instanceof Error ? failure.message : String(failure))); }, []);
  useEffect(() => { if (authReady) load(); }, [authReady, isAuthenticated, load]);

  const keep = list?.rows.slice(0, KEEP) ?? [];
  const remove = list?.rows.slice(KEEP) ?? [];
  const run = async () => {
    setConfirming(false);
    const failed: string[] = [];
    const total = remove.length;
    setProgress({ done: 0, total, failed });
    for (const [index, row] of remove.entries()) {
      try { await deleteProject(row.id); } catch { failed.push(row.name); }
      setProgress({ done: index + 1, total, failed: [...failed] });
    }
    load();
  };

  const signedOut = isSupabaseConfigured && authReady && !isAuthenticated;
  return (
    <main style={{ maxWidth: 640, margin: '48px auto', padding: '0 24px', font: '14px/1.5 Inter, system-ui, sans-serif', color: '#171717' }}>
      <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px' }}>Clean up projects</h1>
      <p style={{ margin: '0 0 20px', color: '#737373' }}>Keeps your {KEEP} most recently edited projects and deletes the rest. {list ? (list.where === 'cloud' ? 'These are the projects saved to your account.' : 'These are the drafts saved in this browser.') : ''}</p>
      {signedOut && <p>Sign in first, then come back to this page.</p>}
      {error && <p role="alert" style={{ color: '#c8102e' }}>{error}</p>}
      {!list && !error && !signedOut && <p style={{ color: '#737373' }}>Loading…</p>}
      {list && <>
        <h2 style={{ fontSize: 13, fontWeight: 600, margin: '0 0 6px' }}>Keep ({keep.length})</h2>
        <ul style={{ margin: '0 0 20px', padding: 0, listStyle: 'none' }}>{keep.map(row => <li key={row.id} style={{ padding: '6px 10px', background: '#f4f4f2', borderRadius: 8, marginBottom: 4 }}>{row.name} <span style={{ color: '#737373' }}>· {formatRelativeTime(row.updated_at)}</span></li>)}</ul>
        <h2 style={{ fontSize: 13, fontWeight: 600, margin: '0 0 6px' }}>Delete ({remove.length})</h2>
        {remove.length ? <ul style={{ margin: '0 0 20px', padding: 0, listStyle: 'none', maxHeight: 280, overflow: 'auto' }}>{remove.map(row => <li key={row.id} style={{ padding: '4px 10px', color: '#404040' }}>{row.name} <span style={{ color: '#a3a3a3' }}>· {formatRelativeTime(row.updated_at)}</span></li>)}</ul>
          : <p style={{ color: '#737373' }}>Nothing to delete.</p>}
        {progress && <p role="status" style={{ margin: '0 0 12px' }}>{progress.done < progress.total ? `Deleting ${progress.done + 1} of ${progress.total}…` : `Deleted ${progress.total - progress.failed.length} project${progress.total - progress.failed.length === 1 ? '' : 's'}.`}{progress.failed.length ? ` Couldn’t delete: ${progress.failed.join(', ')}.` : ''}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" disabled={!remove.length || Boolean(progress && progress.done < progress.total)} onClick={() => setConfirming(true)}
            style={{ height: 34, padding: '0 14px', border: 0, borderRadius: 10, background: remove.length ? '#c8102e' : '#d4d4d2', color: '#fff', font: '500 13px Inter, sans-serif', cursor: remove.length ? 'pointer' : 'default' }}>
            Delete {remove.length} older project{remove.length === 1 ? '' : 's'}
          </button>
          <Link to="/projects" style={{ height: 34, display: 'inline-flex', alignItems: 'center', padding: '0 14px', borderRadius: 10, background: '#f4f4f2', color: '#171717', textDecoration: 'none' }}>Back to Projects</Link>
        </div>
      </>}
      <ConfirmDialog open={confirming} onOpenChange={setConfirming} title={`Delete ${remove.length} projects?`}
        description={`This keeps your ${keep.length} newest projects and permanently deletes the other ${remove.length}. It can’t be undone.`}
        confirmLabel="Delete" tone="danger" onConfirm={() => void run()} />
    </main>
  );
}
