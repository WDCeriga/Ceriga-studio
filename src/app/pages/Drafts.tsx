import { MenuSelect } from '../components/MenuSelect';
import { useUrlText } from '../hooks/useUrlText';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, Check, ChevronLeft, Copy, FolderPlus, LayoutGrid, Link2, List, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { useProjects } from '../hooks/useProjects';
import { builderPath } from '../lib/projectFlow';
import { deleteProject, formatRelativeTime, upsertProject, type ProjectListItem } from '../lib/projectsDb';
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

const kindOf = (p: ProjectListItem) => KIND_OF[projectSource(p)] ?? 'garment';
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
  const [newDropWith, setNewDropWith] = useState<string | null>(null);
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

  const save = async (project: ProjectListItem, name: string, copy = false) => {
    try {
      const row = await upsertProject({
        id: copy ? undefined : project.id,
        productId: project.product_id,
        name,
        garmentType: project.garment_type,
        flowType: project.flow_type,
        progress: project.progress,
        currentStep: project.current_step,
        state: project.state ?? {},
      });
      setProjects((prev) => (copy ? [row, ...prev] : prev.map((p) => (p.id === row.id ? row : p))));
      toast.success(copy ? `Duplicated as “${name}”` : 'Renamed');
    } catch (err) {
      toast.error(friendlyError(err, 'Your project couldn’t be saved. Check your connection; your changes are kept on this device until it saves.'));
    }
  };

  const remove = async (project: ProjectListItem) => {
    try {
      await deleteProject(project.id);
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      toast.success('Project deleted');
    } catch (err) {
      toast.error(friendlyError(err, 'The project wasn’t deleted. Try again in a moment.'));
    }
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
          <div className="pj-grid">
            {shown.map((p, i) => <ProjectCard key={p.id} project={p} bg={STAGE_BG[i % STAGE_BG.length]!} onDelete={() => setDeleting(p)} onRename={(name) => void save(p, name)} onDuplicate={() => void save(p, `${p.name} copy`, true)} onNewDrop={() => setNewDropWith(p.id)} onShare={() => setSharing(p)} />)}
          </div>
        ) : (
          <div className="pj-list" role="list">
            {shown.map((p, i) => <ProjectRow key={p.id} project={p} bg={STAGE_BG[i % STAGE_BG.length]!} onDelete={() => setDeleting(p)} onRename={(name) => void save(p, name)} onDuplicate={() => void save(p, `${p.name} copy`, true)} onNewDrop={() => setNewDropWith(p.id)} onShare={() => setSharing(p)} />)}
          </div>
        )}
        {filtered && shown.length > 0 && <Link to="/projects" className="pj-clear">Show all projects</Link>}
      </div>

      {sharing && <ShareDrawer open onOpenChange={(o) => !o && setSharing(null)} kind="project" refId={sharing.id} name={sharing.name || 'Untitled design'}
        build={async () => (await import('../lib/shareSnapshots')).projectSnapshot(sharing, kit?.name)} />}
      <NewDropDrawer key={newDropWith ?? 'none'} open={!!newDropWith} onOpenChange={(o) => !o && setNewDropWith(null)} projects={projects} preselect={newDropWith ? [newDropWith] : []} />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this project?"
        description={deleting ? `“${deleting.name}” will be removed. This can't be undone.` : ''}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => { if (deleting) void remove(deleting); setDeleting(null); }}
      />
    </div>
  );
}

type ItemProps = { project: ProjectListItem; bg: string; onDelete: () => void; onRename: (name: string) => void; onDuplicate: () => void; onNewDrop: () => void; onShare: () => void };

/** Shared by card and row: inline rename and the actions menu. */
function useItem(project: ProjectListItem, onRename: (name: string) => void) {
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
    if (next && next !== project.name) onRename(next); else setName(project.name);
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

function Menu({ item, project, onDuplicate, onDelete, onNewDrop, onShare }: { item: ReturnType<typeof useItem>; project: ProjectListItem; onDuplicate: () => void; onDelete: () => void; onNewDrop: () => void; onShare: () => void }) {
  const { drops, addPieces, update } = useDrops();
  const [sub, setSub] = useState(false);
  useEffect(() => { if (!item.menu) setSub(false); }, [item.menu]);
  const garment = kindOf(project) === 'garment';
  return (
    <div ref={item.menuRef} className="pj-menu-wrap">
      <button type="button" className="pj-more" aria-label={`Actions for ${project.name}`} aria-haspopup="menu" aria-expanded={item.menu} onClick={() => item.setMenu(!item.menu)}>
        <MoreHorizontal size={15} />
      </button>
      {item.menu && (sub ? (
        <div className="cx-menu pj-menu pj-menu-drops" role="menu" aria-label="Add to drop">
          <button type="button" role="menuitem" className="pj-menu-back" onClick={() => setSub(false)}><ChevronLeft size={13} />Add to drop</button>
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
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onNewDrop(); }}><Plus size={13} />New drop…</button>
        </div>
      ) : (
        <div className="cx-menu pj-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); item.setEditing(true); }}><Pencil size={13} />Rename</button>
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onDuplicate(); }}><Copy size={13} />Duplicate</button>
          {garment && <button type="button" role="menuitem" onClick={() => (drops.length ? setSub(true) : (item.setMenu(false), onNewDrop()))}><FolderPlus size={13} />Add to drop</button>}
          {garment && <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onShare(); }}><Link2 size={13} />Share link</button>}
          <button type="button" role="menuitem" className="cx-danger" onClick={() => { item.setMenu(false); onDelete(); }}><Trash2 size={13} />Delete</button>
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

function ProjectCard({ project, bg, onDelete, onRename, onDuplicate, onNewDrop, onShare }: ItemProps) {
  const item = useItem(project, onRename);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const colour = projectColour(project);
  return (
    <article className="pj-card">
      <Link to={href} className="pj-stage" style={{ background: bg }} aria-label={`Open ${project.name}`}>
        <span className="pj-badge" data-done={finished(project) || undefined}><i />{finished(project) ? 'Finished' : KIND_LABEL[kindOf(project)]}</span>
        <span className="pj-render" data-ls-thumb={project.id}><span className="pj-hq"><ProjectThumb project={project} /></span></span>
        <span className="pj-open" aria-hidden="true">{finished(project) ? 'Open' : 'Continue'} <ArrowRight size={12} /></span>
      </Link>
      <div className="pj-info">
        {item.editing ? item.nameField : <Link to={href} className="pj-name">{project.name}</Link>}
        <span className="pj-line">
          {colour && <span className="pj-sw" style={{ background: colour }} />}
          <span className="pj-trunc">{projectTypeLabel(project)} · {where(project)}</span>
        </span>
        <span className="pj-when">Edited {formatRelativeTime(project.updated_at)}</span>
        <Menu item={item} project={project} onDuplicate={onDuplicate} onDelete={onDelete} onNewDrop={onNewDrop} onShare={onShare} />
      </div>
    </article>
  );
}

function ProjectRow({ project, bg, onDelete, onRename, onDuplicate, onNewDrop, onShare }: ItemProps) {
  const item = useItem(project, onRename);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  return (
    <div className="pj-row" role="listitem">
      <Link to={href} className="pj-row-thumb" style={{ background: bg }} aria-hidden="true" tabIndex={-1}>
        <span className="pj-render" data-ls-thumb={project.id}><span className="pj-hq"><ProjectThumb project={project} /></span></span>
      </Link>
      <span className="pj-row-main">
        {item.editing ? item.nameField : <Link to={href} className="pj-name">{project.name}</Link>}
        <span className="pj-line pj-trunc">{projectTypeLabel(project)}</span>
      </span>
      <span className="pj-row-col pj-col-kind">{KIND_LABEL[kindOf(project)]}</span>
      <span className="pj-row-col pj-col-where pj-trunc">{where(project)}</span>
      <span className="pj-row-col pj-col-when">{formatRelativeTime(project.updated_at)}</span>
      <Menu item={item} project={project} onDuplicate={onDuplicate} onDelete={onDelete} onNewDrop={onNewDrop} onShare={onShare} />
    </div>
  );
}
