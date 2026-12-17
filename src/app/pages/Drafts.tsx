import { MenuSelect } from '../components/MenuSelect';
import { useUrlText } from '../hooks/useUrlText';
import { useLayoutEffect, memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, FolderPlus, LayoutGrid, Link2, List, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { useProjects } from '../hooks/useProjects';
import { builderPath } from '../lib/projectFlow';
import { deleteProjects, duplicateProjects, formatRelativeTime, renameProject, type ProjectListItem } from '../lib/projectsDb';
import { garmentLabel, projectSource, type ProjectSource } from '../lib/appOverview';
import { SECTIONS, builderSection, projectColour } from '../lib/builderSections';
import { ProjectThumb, projectTypeLabel } from '../components/studio/ProjectThumb';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DropsStrip, NewDropDrawer } from '../components/drops/DropsStrip';
import { useDrops } from '../lib/drops';
import { ShareDrawer } from '../components/share/ShareDrawer';
import { useBrandKit } from '../lib/brandKit';
import '../../styles/projects.css';
import { friendlyError } from '../lib/friendlyError';

type Kind = 'all' | 'garment' | 'techpack' | 'packaging' | 'labels';
type Status = 'any' | 'progress' | 'finished';
type Sort = 'recent' | 'name';
type View = 'grid' | 'list';

/** What kind of thing a project is, as people think of it (not how it was started). */
const KIND_OF: Record<ProjectSource, Exclude<Kind, 'all'>> = { Builder: 'garment', 'From design': 'garment', 'Tech pack': 'techpack', Packaging: 'packaging', Labels: 'labels' };
const KIND_LABEL: Record<Exclude<Kind, 'all'>, string> = { garment: 'Garment', techpack: 'Tech pack', packaging: 'Packaging', labels: 'Labels' };
const KINDS: Array<[Kind, string]> = [['all', 'All'], ['garment', 'Garments'], ['techpack', 'Tech packs'], ['packaging', 'Packaging'], ['labels', 'Labels']];
const STAGE_BG = ['#ecebe6', '#e5e9e2', '#ece5da', '#efeeeb'];
const VIEW_KEY = 'cx-projects-view';

/** Older links used the source names; they still land on the right tab. */
function readKind(value: string | null): Kind {
  if (value === 'garment' || value === 'builder' || value === 'design') return 'garment';
  if (value === 'techpack' || value === 'packaging' || value === 'labels') return value;
  return 'all';
}

const kindOf = (p: ProjectListItem) => p.product_id==='design-techpack'?'techpack':KIND_OF[projectSource(p)] ?? 'garment';
const finished = (p: ProjectListItem) => p.progress >= 100;

/** Projects: everything you've started, in one place, easy to find and pick up again. */
export function Drafts() {
  const { isAuthenticated, usingSupabase } = useAuth();
  const { projects, setProjects, loading } = useProjects();

  // Everything that shapes the list lives in the URL; only the grid/list choice is a remembered preference.
  const [params, setParams] = useSearchParams();
  const kind = readKind(params.get('type'));
  const status: Status = params.get('status') === 'progress' ? 'progress' : params.get('status') === 'finished' ? 'finished' : 'any';
  const query = params.get('q') ?? '';
  const sort: Sort = params.get('sort') === 'name' ? 'name' : 'recent';
  const setParam = (key: string, value: string | null) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const [queryText, setQueryText] = useUrlText(query, (v) => setParam('q', v || null));
  const [view, setView] = useState<View>(() => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } });
  const chooseView = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* not remembered */ } };
  const [deleting, setDeleting] = useState<ProjectListItem | null>(null);
  const [newDropWith, setNewDropWith] = useState<string[] | null>(null);
  const [sharing, setSharing] = useState<ProjectListItem | null>(null);
  const { kit } = useBrandKit();

  const counts = useMemo(() => {
    const byStatus = projects.filter((p) => status === 'any' || (status === 'finished') === finished(p));
    return Object.fromEntries(KINDS.map(([k]) => [k, byStatus.filter((p) => k === 'all' || kindOf(p) === k).length])) as Record<Kind, number>;
  }, [projects, status]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .filter((p) => (kind === 'all' || kindOf(p) === kind)
        && (status === 'any' || (status === 'finished') === finished(p))
        && (!q || p.name.toLowerCase().includes(q) || garmentLabel(p.garment_type).toLowerCase().includes(q)))
      .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updated_at.localeCompare(a.updated_at)));
  }, [projects, kind, status, query, sort]);

  // Every change shows at once; the save happens behind it and is undone if it fails.
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const rename = useCallback(async (id: string, name: string) => {
    const before = projectsRef.current.find((p) => p.id === id);
    if (!before) return;
    setProjects((list) => list.map((p) => (p.id === id ? { ...p, name } : p)));
    try {
      const { updated_at } = await renameProject(id, name);
      setProjects((list) => list.map((p) => (p.id === id ? { ...p, updated_at } : p)));
    } catch (err) {
      setProjects((list) => list.map((p) => (p.id === id ? { ...p, name: before.name } : p)));
      toast.error(friendlyError(err, 'The new name wasn’t saved. Try again in a moment.'));
    }
  }, [setProjects]);

  const remove = useCallback(async (ids: string[]) => {
    const gone = projectsRef.current.filter((p) => ids.includes(p.id));
    setProjects((list) => list.filter((p) => !ids.includes(p.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
    try {
      await deleteProjects(ids);
      toast.success(ids.length === 1 ? 'Project deleted' : `${ids.length} projects deleted`);
    } catch (err) {
      setProjects((list) => [...gone, ...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
      toast.error(friendlyError(err, ids.length === 1 ? 'The project wasn’t deleted. Try again in a moment.' : 'Those projects weren’t deleted. Try again in a moment.'));
    }
  }, [setProjects]);

  const duplicate = useCallback(async (ids: string[]) => {
    const note = toast.loading(ids.length === 1 ? 'Duplicating…' : `Duplicating ${ids.length} projects…`);
    try {
      const copies = await duplicateProjects(ids);
      setProjects((list) => [...copies, ...list]);
      toast.success(copies.length === 1 ? `Duplicated as “${copies[0]!.name}”` : `${copies.length} projects duplicated`, { id: note });
    } catch (err) {
      toast.error(friendlyError(err, 'The copy wasn’t made. Try again in a moment.'), { id: note });
    }
  }, [setProjects]);

  // Selecting: tick projects (shift-click for a run), then act on all of them from the bar.
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [dropMenu, setDropMenu] = useState(false);
  const { drops, addPieces } = useDrops();
  const anchor = useRef<string | null>(null);
  const selectMode = (selecting || selected.size > 0) && shown.length > 0;
  const shownIds = useMemo(() => shown.map((p) => p.id), [shown]);
  const shownRef = useRef(shownIds);
  shownRef.current = shownIds;
  useEffect(() => {
    // Filters or deletes can hide ticked projects: only what is on screen stays selected.
    setSelected((prev) => { const keep = new Set([...prev].filter((id) => shownIds.includes(id))); return keep.size === prev.size ? prev : keep; });
  }, [shownIds]);
  const toggle = useCallback((id: string, range: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const ids = shownRef.current;
      if (range && anchor.current && ids.includes(anchor.current)) {
        const a = ids.indexOf(anchor.current), b = ids.indexOf(id);
        for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      anchor.current = id;
      return next;
    });
  }, []);
  const allSelected = shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  const selectAll = () => setSelected(allSelected ? new Set() : new Set(shownIds));
  const endSelect = useCallback(() => { setSelected(new Set()); setSelecting(false); setDropMenu(false); anchor.current = null; }, []);
  useEffect(() => {
    if (!selectMode) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest('input, textarea, [contenteditable=true]');
      if (e.key === 'Escape' && !typing && !document.querySelector('[role=dialog]')) endSelect();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !typing) { e.preventDefault(); setSelected(new Set(shownRef.current)); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [selectMode, endSelect]);
  const picked = [...selected];
  const pickedGarments = shown.filter((p) => selected.has(p.id) && kindOf(p) === 'garment').map((p) => p.id);
  const openNewDrop = useCallback((id: string) => setNewDropWith([id]), []);

  // Show a page of projects and add the next as the end comes into view.
  // Pages of 12: only one page of cards is ever drawn.
  const PAGE = 12;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [kind, status, query, sort]);
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const top = useRef<HTMLDivElement>(null);
  const visible = useMemo(() => shown.slice((page - 1) * PAGE, page * PAGE), [shown, page]);
  const goTo = (n: number) => {
    setPage(n);
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
  };

  const filtered = kind !== 'all' || status !== 'any' || query.trim() !== '';
  const empty = usingSupabase && !isAuthenticated
    ? { title: 'Sign in to see your projects', text: 'Your projects sync to your account.', to: '/login', cta: 'Sign in' }
    : projects.length === 0
      ? { title: 'No projects yet', text: 'Everything you save in the Builder, and every tech pack you upload, appears here.', to: '/create', cta: 'Start a project' }
      : { title: 'Nothing matches', text: 'Try another type or clear the search.', to: '/projects', cta: 'Show all projects' };

  return (
    <div className="cx-page pj">
      <div className="pj-wrap">
        <header className="pj-head">
          <div>
            <h1 className="cx-title">Projects</h1>
            <p className="cx-sub">{loading ? 'Loading…' : `${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`}</p>
          </div>
          <label className="cx-search pj-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search projects</span>
            <input type="search" placeholder="Search projects" value={queryText} onChange={(e) => setQueryText(e.target.value)} />
          </label>
          <button type="button" className="cx-btn cx-btn-dark pj-new" aria-haspopup="dialog" onClick={(e) => window.dispatchEvent(new CustomEvent('ceriga:new-project', { detail: e.currentTarget }))}><Plus size={15} strokeWidth={2.2} />New project</button>
        </header>

        <div className="pj-bar">
          <div className="pj-kinds" role="tablist" aria-label="Project type">
            {KINDS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} className="pj-kind" onClick={() => setParam('type', k === 'all' ? null : k)}>
                {label}<span>{counts[k]}</span>
              </button>
            ))}
          </div>
          <div className="pj-tools">
            <button type="button" className="pj-selectbtn" aria-pressed={selectMode} disabled={!shown.length} onClick={() => (selectMode ? endSelect() : setSelecting(true))}>{selectMode ? 'Done' : 'Select'}</button>
            <MenuSelect label="Status" className="pj-select" value={status} onChange={value => setParam('status', value === 'any' ? null : value)}
              options={[{ value: 'any', label: 'Any status' }, { value: 'progress', label: 'In progress' }, { value: 'finished', label: 'Finished' }]} />
            <MenuSelect label="Sort" className="pj-select" align="end" value={sort} onChange={value => setParam('sort', value === 'recent' ? null : value)}
              options={[{ value: 'recent', label: 'Last edited' }, { value: 'name', label: 'Name' }]} />
            <div className="pj-view" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'grid'} aria-label="Grid view" title="Grid view" onClick={() => chooseView('grid')}><LayoutGrid size={14} /></button>
              <button type="button" aria-pressed={view === 'list'} aria-label="List view" title="List view" onClick={() => chooseView('list')}><List size={15} /></button>
            </div>
          </div>
        </div>

        {!loading && (kind === 'all' || kind === 'garment') && !query.trim() && projects.some((p) => kindOf(p) === 'garment') && <DropsStrip projects={projects} />}

        {loading ? (
          <div className="pj-grid" aria-busy="true" aria-label="Loading projects">{[0, 1, 2, 3].map((i) => <span key={i} className="pj-skel" />)}</div>
        ) : shown.length === 0 ? (
          <div className="pj-empty">
            <strong>{empty.title}</strong>
            <span>{empty.text}</span>
            <Link to={empty.to} className="cx-btn cx-btn-line cx-btn-sm">{empty.cta}</Link>
          </div>
        ) : view === 'grid' ? (
          <div className="pj-grid" ref={top}>
            {visible.map((p, i) => <ProjectCard key={p.id} project={p} bg={STAGE_BG[i % STAGE_BG.length]!} selectMode={selectMode} checked={selected.has(p.id)} onToggle={toggle} onDelete={setDeleting} onRename={rename} onDuplicate={duplicate} onNewDrop={openNewDrop} onShare={setSharing} />)}
          </div>
        ) : (
          <div className="pj-list" role="list" ref={top}>
            {visible.map((p, i) => <ProjectRow key={p.id} project={p} bg={STAGE_BG[i % STAGE_BG.length]!} selectMode={selectMode} checked={selected.has(p.id)} onToggle={toggle} onDelete={setDeleting} onRename={rename} onDuplicate={duplicate} onNewDrop={openNewDrop} onShare={setSharing} />)}
          </div>
        )}
        {pages > 1 && <Pager page={page} pages={pages} onPage={goTo} />}
        {filtered && shown.length > 0 && <Link to="/projects" className="pj-clear">Show all projects</Link>}
      </div>

      {selectMode && (
        <div className="pj-bulk" role="toolbar" aria-label="Selected projects">
          <span className="pj-bulk-count" aria-live="polite">{selected.size ? `${selected.size} selected` : 'Select projects'}</span>
          <button type="button" className="pj-bulk-btn" onClick={selectAll}>{allSelected ? 'Clear' : `Select all ${shownIds.length}`}</button>
          <span className="pj-bulk-sep" aria-hidden="true" />
          <button type="button" className="pj-bulk-btn" disabled={!picked.length} onClick={() => void duplicate(picked)}><Copy size={13} />Duplicate</button>
          {pickedGarments.length > 0 && (
            <span className="pj-bulk-drop">
              <button type="button" className="pj-bulk-btn" aria-haspopup="menu" aria-expanded={dropMenu} onClick={() => (drops.length ? setDropMenu((o) => !o) : setNewDropWith(pickedGarments))}><FolderPlus size={13} />Add to collection</button>
              {dropMenu && (
                <div className="cx-menu pj-menu pj-bulk-menu" role="menu">
                  {drops.map((d) => <button key={d.id} type="button" role="menuitem" onClick={() => { addPieces(d.id, pickedGarments); toast.success(`Added ${pickedGarments.length === 1 ? '1 piece' : `${pickedGarments.length} pieces`} to ${d.name}`); setDropMenu(false); }}>{d.name}</button>)}
                  <button type="button" role="menuitem" onClick={() => { setDropMenu(false); setNewDropWith(pickedGarments); }}><Plus size={13} />New collection…</button>
                </div>
              )}
            </span>
          )}
          <button type="button" className="pj-bulk-btn pj-bulk-danger" disabled={!picked.length} onClick={() => setBulkDelete(true)}><Trash2 size={13} />Delete</button>
          <button type="button" className="pj-bulk-close" aria-label="Stop selecting" onClick={endSelect}><X size={14} /></button>
        </div>
      )}

      {sharing && <ShareDrawer open onOpenChange={(o) => !o && setSharing(null)} kind="project" refId={sharing.id} name={sharing.name || 'Untitled design'}
        build={async () => (await import('../lib/shareSnapshots')).projectSnapshot(sharing, kit?.name)} />}
      <NewDropDrawer key={newDropWith?.join() ?? 'none'} open={!!newDropWith} onOpenChange={(o) => !o && setNewDropWith(null)} projects={projects} preselect={newDropWith ?? []} />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this project?"
        description={deleting ? `“${deleting.name}” will be removed. This can't be undone.` : ''}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => { if (deleting) void remove([deleting.id]); setDeleting(null); }}
      />
      <ConfirmDialog
        open={bulkDelete}
        onOpenChange={setBulkDelete}
        title={picked.length === 1 ? 'Delete this project?' : `Delete ${picked.length} projects?`}
        description={picked.length === 1 ? 'It will be removed. This can’t be undone.' : `All ${picked.length} will be removed. This can’t be undone.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => { void remove(picked); setBulkDelete(false); }}
      />
    </div>
  );
}

type ItemProps = {
  project: ProjectListItem; bg: string; selectMode: boolean; checked: boolean; onToggle: (id: string, range: boolean) => void;
  onDelete: (project: ProjectListItem) => void; onRename: (id: string, name: string) => void; onDuplicate: (ids: string[]) => void;
  onNewDrop: (id: string) => void; onShare: (project: ProjectListItem) => void;
};

/** The garment picture is only drawn once its card comes near the screen: long lists open at once. */
function LazyThumb({ project }: { project: ProjectListItem }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); watch.disconnect(); } }, { rootMargin: '400px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return <span ref={ref} className="pj-render" data-ls-thumb={project.id}><span className="pj-hq">{seen && <ProjectThumb project={project} />}</span></span>;
}

function Tick({ project, checked, onToggle }: { project: ProjectListItem; checked: boolean; onToggle: ItemProps['onToggle'] }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={`Select ${project.name}`} className="pj-check"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle(project.id, e.shiftKey); }}>
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

/** While selecting, a click on the picture or name ticks the project instead of opening it. */
const selectClick = (selectMode: boolean, id: string, onToggle: ItemProps['onToggle']) => (e: ReactMouseEvent) => {
  if (!selectMode || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  onToggle(id, e.shiftKey);
};

/** Shared by card and row: inline rename and the actions menu. */
function useItem(project: ProjectListItem, onRename: (id: string, name: string) => void) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const field = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setName(project.name), [project.name]);
  useEffect(() => { if (editing) field.current?.select(); }, [editing]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); menuRef.current?.querySelector<HTMLElement>('button')?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [menu]);
  const commit = () => {
    setEditing(false);
    const next = name.trim();
    if (next && next !== project.name) void onRename(project.id, next); else setName(project.name);
  };
  const nameField = (
    <input
      ref={field}
      className="pj-rename"
      value={name}
      aria-label="Project name"
      onChange={(e) => setName(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setName(project.name); setEditing(false); } }}
    />
  );
  return { menu, setMenu, editing, setEditing, menuRef, nameField };
}

function Menu({ item, project, onDuplicate, onDelete, onNewDrop, onShare }: { item: ReturnType<typeof useItem>; project: ProjectListItem } & Pick<ItemProps, 'onDuplicate' | 'onDelete' | 'onNewDrop' | 'onShare'>) {
  const { drops, addPieces, update } = useDrops();
  const [sub, setSub] = useState(false);
  useEffect(() => { if (!item.menu) setSub(false); }, [item.menu]);
  // Open upwards when there is no room below, so every option stays on screen without scrolling.
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!item.menu) { setUp(false); return; }
    const wrap = item.menuRef.current, menu = wrap?.querySelector<HTMLElement>('.pj-menu');
    if (!wrap || !menu) return;
    const anchor = wrap.getBoundingClientRect(), room = window.innerHeight - anchor.bottom, need = menu.offsetHeight + 12;
    setUp(room < need && anchor.top > room);
  }, [item.menu, item.menuRef, sub]);
  const garment = kindOf(project) === 'garment';
  return (
    <div ref={item.menuRef} className="pj-menu-wrap">
      <button type="button" className="pj-more" aria-label={`Actions for ${project.name}`} aria-haspopup="menu" aria-expanded={item.menu} onClick={() => item.setMenu(!item.menu)}>
        <MoreHorizontal size={15} />
      </button>
      {item.menu && (sub ? (
        <div className="cx-menu pj-menu pj-menu-drops" data-up={up || undefined} role="menu" aria-label="Add to collection">
          <button type="button" role="menuitem" className="pj-menu-back" onClick={() => setSub(false)}><ChevronLeft size={13} />Add to collection</button>
          {drops.map((d) => {
            const inDrop = d.pieces.some((p) => p.projectId === project.id);
            return (
              <button key={d.id} type="button" role="menuitemcheckbox" aria-checked={inDrop} onClick={() => {
                if (inDrop) update(d.id, (x) => ({ ...x, pieces: x.pieces.filter((p) => p.projectId !== project.id) }));
                else addPieces(d.id, [project.id]);
                toast.success(inDrop ? `Removed from ${d.name}` : `Added to ${d.name}`);
                item.setMenu(false);
              }}><span className="pj-menu-tick">{inDrop && <Check size={13} />}</span>{d.name}</button>
            );
          })}
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onNewDrop(project.id); }}><Plus size={13} />New collection…</button>
        </div>
      ) : (
        <div className="cx-menu pj-menu" data-up={up || undefined} role="menu">
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); item.setEditing(true); }}><Pencil size={13} />Rename</button>
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); void onDuplicate([project.id]); }}><Copy size={13} />Duplicate</button>
          {garment && <button type="button" role="menuitem" onClick={() => (drops.length ? setSub(true) : (item.setMenu(false), onNewDrop(project.id)))}><FolderPlus size={13} />Add to collection</button>}
          {garment && <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onShare(project); }}><Link2 size={13} />Share link</button>}
          <button type="button" role="menuitem" className="cx-danger" onClick={() => { item.setMenu(false); onDelete(project); }}><Trash2 size={13} />Delete</button>
        </div>
      ))}
    </div>
  );
}

function where(project: ProjectListItem) {
  if (finished(project)) return 'Finished';
  if (kindOf(project) !== 'garment') return 'Draft';
  const s = builderSection(project);
  return s ? `${s.title} · ${s.n}/${SECTIONS.length}` : 'Draft';
}

const ProjectCard = memo(function ProjectCard({ project, bg, selectMode, checked, onToggle, onDelete, onRename, onDuplicate, onNewDrop, onShare }: ItemProps) {
  const item = useItem(project, onRename);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const colour = projectColour(project);
  const pick = selectClick(selectMode, project.id, onToggle);
  return (
    <article className="pj-card" data-checked={checked || undefined} data-selecting={selectMode || undefined}>
      <Link to={href} className="pj-stage" style={{ background: bg }} aria-label={`Open ${project.name}`} onClick={pick}>
        <span className="pj-badge" data-done={finished(project) || undefined}><i />{finished(project) ? 'Finished' : KIND_LABEL[kindOf(project)]}</span>
        <LazyThumb project={project} />
        {!selectMode && <span className="pj-open" aria-hidden="true">{finished(project) ? 'Open' : 'Continue'} <ArrowRight size={12} /></span>}
      </Link>
      <Tick project={project} checked={checked} onToggle={onToggle} />
      <div className="pj-info">
        {item.editing ? item.nameField : <Link to={href} className="pj-name" onClick={pick}>{project.name}</Link>}
        <span className="pj-line">
          {colour && <span className="pj-sw" style={{ background: colour }} />}
          <span className="pj-trunc">{projectTypeLabel(project)} · {where(project)}</span>
        </span>
        <span className="pj-when">Edited {formatRelativeTime(project.updated_at)}</span>
        <Menu item={item} project={project} onDuplicate={onDuplicate} onDelete={onDelete} onNewDrop={onNewDrop} onShare={onShare} />
      </div>
    </article>
  );
});

const ProjectRow = memo(function ProjectRow({ project, bg, selectMode, checked, onToggle, onDelete, onRename, onDuplicate, onNewDrop, onShare }: ItemProps) {
  const item = useItem(project, onRename);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const pick = selectClick(selectMode, project.id, onToggle);
  return (
    <div className="pj-row" role="listitem" data-checked={checked || undefined} data-selecting={selectMode || undefined}>
      <Link to={href} className="pj-row-thumb" style={{ background: bg }} aria-hidden="true" tabIndex={-1} onClick={pick}>
        <LazyThumb project={project} />
      </Link>
      <Tick project={project} checked={checked} onToggle={onToggle} />
      <span className="pj-row-main">
        {item.editing ? item.nameField : <Link to={href} className="pj-name" onClick={pick}>{project.name}</Link>}
        <span className="pj-line pj-trunc">{projectTypeLabel(project)}</span>
      </span>
      <span className="pj-row-col pj-col-kind">{KIND_LABEL[kindOf(project)]}</span>
      <span className="pj-row-col pj-col-where pj-trunc">{where(project)}</span>
      <span className="pj-row-col pj-col-when">{formatRelativeTime(project.updated_at)}</span>
      <Menu item={item} project={project} onDuplicate={onDuplicate} onDelete={onDelete} onNewDrop={onNewDrop} onShare={onShare} />
    </div>
  );
});

/** Page numbers with the ends and the pages around the current one; gaps shown as an ellipsis. */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav className="pj-pager" aria-label="Pages">
      <button type="button" className="pj-page pj-page-step" disabled={page === 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
      {nums.map((n, i) => (
        <span key={n} className="pj-page-group">
          {i > 0 && n - nums[i - 1]! > 1 && <span className="pj-page-gap" aria-hidden="true">…</span>}
          <button type="button" className="pj-page" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>
        </span>
      ))}
      <button type="button" className="pj-page pj-page-step" disabled={page === pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
    </nav>
  );
}
