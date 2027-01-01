import { BackButton } from '../components/ui/BackButton';
import { MenuSelect } from '../components/MenuSelect';
import { useUrlText } from '../hooks/useUrlText';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, Folder, FolderMinus, FolderPlus, Layers, LayoutGrid, Link2, List, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { useProjects } from '../hooks/useProjects';
import { builderPath } from '../lib/projectFlow';
import { deleteProjects, duplicateProjects, formatRelativeTime, renameProject, type ProjectListItem } from '../lib/projectsDb';
import { garmentLabel, projectSource, type ProjectSource } from '../lib/appOverview';
import { SECTIONS, builderSection, projectColour } from '../lib/builderSections';
import { projectTypeLabel } from '../components/studio/ProjectThumb';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DropsStrip, NewDropDrawer } from '../components/drops/DropsStrip';
import { useDrops } from '../lib/drops';
import { useProjectGroups, type ProjectGroup } from '../lib/projectGroups';
import { GroupCard, GroupDrawer, GroupMenu, GroupRow, dragProjects, groupEdited, useProjectDrop } from '../components/projects/ProjectGroups';
import { LazyThumb, useItem, useMenuUp } from '../components/projects/projectItem';
import { ShareDrawer } from '../components/share/ShareDrawer';
import { useBrandKit } from '../lib/brandKit';
import '../../styles/projects.css';
import { friendlyError } from '../lib/friendlyError';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

type Kind = 'all' | 'garment' | 'techpack' | 'packaging' | 'labels';
type Status = 'any' | 'progress' | 'finished';
type Sort = 'recent' | 'name';
type View = 'grid' | 'list';

/** What kind of thing a project is, as people think of it (not how it was started). */
const KIND_OF: Record<ProjectSource, Exclude<Kind, 'all'>> = { Builder: 'garment', 'From design': 'garment', 'Tech pack': 'techpack', Packaging: 'packaging', Labels: 'labels' };
const KIND_KEY: Record<Exclude<Kind, 'all'>, TranslationKey> = { garment: 'projectsPage.kindGarment', techpack: 'projectsPage.kindTechpack', packaging: 'projectsPage.kindPackaging', labels: 'projectsPage.kindLabels' };
const KINDS: Array<[Kind, TranslationKey]> = [['all', 'projectsPage.kindAll'], ['garment', 'projectsPage.kindGarments'], ['techpack', 'projectsPage.kindTechpacks'], ['packaging', 'projectsPage.kindPackaging'], ['labels', 'projectsPage.kindLabels']];
const STAGE_BG = ['var(--hue-tile-2)', 'var(--hue-tile-1)', 'var(--hue-tile-3)', 'var(--hue-tile-4)'];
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
  const { t } = useCerigaTranslation();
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

  // Groups are folders: one is open when the address names it.
  const { groups, ready: groupsReady, create: createGroup, rename: renameGroup, remove: removeGroup, move } = useProjectGroups();
  const groupId = params.get('group');
  const group = groupId ? groups.find((g) => g.id === groupId) ?? null : null;
  const groupOf = useMemo(() => new Map(groups.flatMap((g) => g.projectIds.map((id) => [id, g] as const))), [groups]);
  const inside = useMemo(() => {
    const map = new Map<string, ProjectListItem[]>(groups.map((g) => [g.id, []]));
    for (const p of [...projects].sort((a, b) => b.updated_at.localeCompare(a.updated_at))) { const g = groupOf.get(p.id); if (g) map.get(g.id)?.push(p); }
    return map;
  }, [groups, groupOf, projects]);
  const scope = useMemo(() => (groupId ? inside.get(groupId) ?? [] : projects), [groupId, inside, projects]);
  const [drawer, setDrawer] = useState<{ group: ProjectGroup | null; ids: string[] } | null>(null);
  const [ungrouping, setUngrouping] = useState<ProjectGroup | null>(null);

  const counts = useMemo(() => {
    const byStatus = scope.filter((p) => status === 'any' || (status === 'finished') === finished(p));
    return Object.fromEntries(KINDS.map(([k]) => [k, byStatus.filter((p) => k === 'all' || kindOf(p) === k).length])) as Record<Kind, number>;
  }, [scope, status]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    // The front page shows what isn't in a group yet; searching or filtering looks inside the groups too.
    const everything = groupId || q || kind !== 'all' || status !== 'any';
    return scope
      .filter((p) => (everything || !groupOf.has(p.id)) && (kind === 'all' || kindOf(p) === kind)
        && (status === 'any' || (status === 'finished') === finished(p))
        && (!q || p.name.toLowerCase().includes(q) || garmentLabel(p.garment_type).toLowerCase().includes(q)))
      .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updated_at.localeCompare(a.updated_at)));
  }, [scope, groupId, groupOf, kind, status, query, sort]);
  const shownGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (groupId || kind !== 'all' || status !== 'any') return [];
    return groups.filter((g) => !q || g.name.toLowerCase().includes(q))
      .map((g) => ({ g, list: inside.get(g.id) ?? [] }))
      .sort((a, b) => (sort === 'name' ? a.g.name.localeCompare(b.g.name) : groupEdited(b.g, b.list).localeCompare(groupEdited(a.g, a.list))));
  }, [groups, inside, groupId, kind, status, query, sort]);
  /** Moves projects and says so, with a way back to where each one was. */
  const moveTo = useCallback(async (ids: string[], target: ProjectGroup | null) => {
    const was = ids.map((id) => [id, groupOf.get(id)?.id ?? null] as const).filter(([, from]) => from !== (target?.id ?? null));
    if (!was.length || !(await move(was.map(([id]) => id), target?.id ?? null))) return;
    const msg = was.length === 1
      ? (target ? t('projectsPage.movedOne', { name: target.name }) : t('projectsPage.movedOutOne'))
      : (target ? t('projectsPage.movedMany', { count: was.length, name: target.name }) : t('projectsPage.movedOutMany', { count: was.length }));
    toast.success(msg, { action: { label: t('projectsPage.undo'), onClick: () => {
      void (async () => { for (const from of new Set(was.map(([, g]) => g))) await move(was.filter(([, g]) => g === from).map(([id]) => id), from); })();
    } } });
  }, [groupOf, move, t]);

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
      toast.error(friendlyError(err, t('projectsPage.renameFailed')));
    }
  }, [setProjects, t]);

  const remove = useCallback(async (ids: string[]) => {
    const gone = projectsRef.current.filter((p) => ids.includes(p.id));
    setProjects((list) => list.filter((p) => !ids.includes(p.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
    try {
      await deleteProjects(ids);
      toast.success(ids.length === 1 ? t('projectsPage.deletedOne') : t('projectsPage.deletedMany', { count: ids.length }));
    } catch (err) {
      setProjects((list) => [...gone, ...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
      toast.error(friendlyError(err, ids.length === 1 ? t('projectsPage.deleteFailedOne') : t('projectsPage.deleteFailedMany')));
    }
  }, [setProjects, t]);

  const duplicate = useCallback(async (ids: string[]) => {
    const note = toast.loading(ids.length === 1 ? t('projectsPage.duplicatingOne') : t('projectsPage.duplicatingMany', { count: ids.length }));
    try {
      const copies = await duplicateProjects(ids);
      setProjects((list) => [...copies, ...list]);
      // Copies made inside a group stay in it; one copied from the full list joins its original.
      const home = groupId ?? (ids.length === 1 ? groupOf.get(ids[0]!)?.id : undefined);
      if (home) void move(copies.map((c) => c.id), home);
      toast.success(copies.length === 1 ? t('projectsPage.duplicatedOne', { name: copies[0]!.name }) : t('projectsPage.duplicatedMany', { count: copies.length }), { id: note });
    } catch (err) {
      toast.error(friendlyError(err, t('projectsPage.copyFailed')), { id: note });
    }
  }, [setProjects, groupId, groupOf, move, t]);

  // Selecting: tick projects (shift-click for a run), then act on all of them from the bar.
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [bulkMenu, setBulkMenu] = useState<'collection' | 'group' | null>(null);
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
  const endSelect = useCallback(() => { setSelected(new Set()); setSelecting(false); setBulkMenu(null); anchor.current = null; }, []);
  useEffect(() => endSelect(), [groupId, endSelect]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  /** Dragging a ticked project takes every ticked one with it. */
  const drag = useCallback((event: ReactDragEvent, id: string) => dragProjects(event, selectedRef.current.has(id) ? [...selectedRef.current] : [id]), []);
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
  const openNewGroup = useCallback((id: string) => setDrawer({ group: null, ids: [id] }), []);
  const garmentsIn = (g: ProjectGroup) => (inside.get(g.id) ?? []).filter((p) => kindOf(p) === 'garment').map((p) => p.id);
  const groupActions = {
    onRename: (id: string, name: string) => void renameGroup(id, name), onDelete: setUngrouping, onAdd: (g: ProjectGroup) => setDrawer({ group: g, ids: [] }),
    onCollection: (g: ProjectGroup) => setNewDropWith(garmentsIn(g)), onDropProjects: (ids: string[], g: ProjectGroup) => void moveTo(ids, g),
  };
  const headItem = useItem({ id: group?.id ?? '', name: group?.name ?? '' }, groupActions.onRename, t('projectsPage.groupNamePlaceholder'));
  const outside = useProjectDrop((ids) => void moveTo(ids, null));

  // Show a page of projects and add the next as the end comes into view.
  // Pages of 12: only one page of cards is ever drawn.
  const PAGE = 12;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [kind, status, query, sort, groupId]);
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
    ? { title: t('projectsPage.emptySignInTitle'), text: t('projectsPage.emptySignInText'), to: '/login', cta: t('projectsPage.signIn') }
    : projects.length === 0
      ? { title: t('projectsPage.emptyNoneTitle'), text: t('projectsPage.emptyNoneText'), to: '/create', cta: t('projectsPage.startProject') }
      : groupId && groupsReady && !group
        ? { title: t('projectsPage.emptyGoneTitle'), text: t('projectsPage.emptyGoneText'), to: '/projects', cta: t('projectsPage.backToProjects') }
        : { title: t('projectsPage.emptyNoMatchTitle'), text: t('projectsPage.emptyNoMatchText'), to: group ? `/projects?group=${group.id}` : '/projects', cta: group ? t('projectsPage.showWholeGroup') : t('projectsPage.showAllProjects') };
  const itemProps = { selectMode, onToggle: toggle, onDelete: setDeleting, onRename: rename, onDuplicate: duplicate, onNewDrop: openNewDrop, onShare: setSharing, onNewGroup: openNewGroup, onMove: moveTo, onDrag: drag };
  const groupName = (id: string) => (groupId ? undefined : groupOf.get(id)?.name);

  return (
    <div className="cx-page pj">
      <div className="pj-wrap">
        {groupId && <BackButton to="/projects" draggable={false} {...outside}>{t('projectsPage.projects')}</BackButton>}
        <header className={groupId ? 'pj-head pg-head' : 'pj-head'}>
          <div>
            {headItem.editing && group ? headItem.nameField : <h1 className="cx-title">{group ? <button type="button" className="pg-title" aria-label={t('projectsPage.renameGroupAria', { name: group.name })} onClick={() => headItem.setEditing(true)}>{group.name}</button> : groupId ? t('projectsPage.group') : t('projectsPage.projects')}</h1>}
            <p className="cx-sub">{loading || (groupId && !group && !groupsReady) ? t('projectsPage.loading') : scope.length === 1 ? t('projectsPage.projectOne', { count: 1 }) : t('projectsPage.projectMany', { count: scope.length })}</p>
          </div>
          <label className="cx-search pj-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">{t('projectsPage.searchProjects')}</span>
            <input type="search" placeholder={group ? t('projectsPage.searchIn', { name: group.name }) : t('projectsPage.searchProjects')} value={queryText} onChange={(e) => setQueryText(e.target.value)} />
          </label>
          {group ? <>
            <button type="button" className="cx-btn cx-btn-dark pj-new" onClick={() => setDrawer({ group, ids: [] })}><Plus size={15} strokeWidth={2.2} />{t('projectsPage.addProjects')}</button>
            <span className="pg-head-menu"><GroupMenu item={headItem} group={group} hasGarments={garmentsIn(group).length > 0} {...groupActions} /></span>
          </> : <button type="button" className="cx-btn cx-btn-dark pj-new" aria-haspopup="dialog" onClick={(e) => window.dispatchEvent(new CustomEvent('ceriga:new-project', { detail: e.currentTarget }))}><Plus size={15} strokeWidth={2.2} />{t('projectsPage.newProject')}</button>}
        </header>

        <div className="pj-bar">
          <div className="pj-kinds" role="tablist" aria-label={t('projectsPage.projectType')}>
            {KINDS.map(([k, labelKey]) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} className="pj-kind" onClick={() => setParam('type', k === 'all' ? null : k)}>
                {t(labelKey)}<span>{counts[k]}</span>
              </button>
            ))}
          </div>
          <div className="pj-tools">
            {!groupId && <button type="button" className="pj-selectbtn pg-new" aria-label={t('projectsPage.newGroup')} disabled={loading || !projects.length} onClick={() => setDrawer({ group: null, ids: [] })}><FolderPlus size={14} /><span>{t('projectsPage.newGroup')}</span></button>}
            <button type="button" className="pj-selectbtn" aria-pressed={selectMode} disabled={!shown.length} onClick={() => (selectMode ? endSelect() : setSelecting(true))}>{selectMode ? t('projectsPage.done') : t('projectsPage.select')}</button>
            <MenuSelect label={t('projectsPage.status')} className="pj-select" value={status} onChange={value => setParam('status', value === 'any' ? null : value)}
              options={[{ value: 'any', label: t('projectsPage.anyStatus') }, { value: 'progress', label: t('projectsPage.inProgress') }, { value: 'finished', label: t('projectsPage.finished') }]} />
            <MenuSelect label={t('projectsPage.sort')} className="pj-select" align="end" value={sort} onChange={value => setParam('sort', value === 'recent' ? null : value)}
              options={[{ value: 'recent', label: t('projectsPage.lastEdited') }, { value: 'name', label: t('projectsPage.name') }]} />
            <div className="pj-view" role="group" aria-label={t('projectsPage.view')}>
              <button type="button" aria-pressed={view === 'grid'} aria-label={t('projectsPage.gridView')} title={t('projectsPage.gridView')} onClick={() => chooseView('grid')}><LayoutGrid size={14} /></button>
              <button type="button" aria-pressed={view === 'list'} aria-label={t('projectsPage.listView')} title={t('projectsPage.listView')} onClick={() => chooseView('list')}><List size={15} /></button>
            </div>
          </div>
        </div>

        {!loading && !groupId && (kind === 'all' || kind === 'garment') && !query.trim() && projects.some((p) => kindOf(p) === 'garment') && <DropsStrip projects={projects} />}

        {loading || (groupId && !group && !groupsReady) ? (
          <div className="pj-grid" aria-busy="true" aria-label={t('projectsPage.loadingProjects')}>{[0, 1, 2, 3].map((i) => <span key={i} className="pj-skel" />)}</div>
        ) : group && scope.length === 0 ? (
          <div className="pj-empty">
            <strong>{t('projectsPage.nothingInGroup')}</strong>
            <span>{t('projectsPage.nothingInGroupText')}</span>
            <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => setDrawer({ group, ids: [] })}>{t('projectsPage.addProjects')}</button>
          </div>
        ) : shown.length === 0 && shownGroups.length === 0 ? (
          <div className="pj-empty">
            <strong>{empty.title}</strong>
            <span>{empty.text}</span>
            <Link to={empty.to} className="cx-btn cx-btn-line cx-btn-sm">{empty.cta}</Link>
          </div>
        ) : view === 'grid' ? (
          <div className="pj-grid" ref={top}>
            {page === 1 && shownGroups.map(({ g, list }) => <GroupCard key={g.id} group={g} projects={list} hasGarments={garmentsIn(g).length > 0} {...groupActions} />)}
            {visible.map((p, i) => <ProjectCard key={p.id} project={p} bg={STAGE_BG[i % STAGE_BG.length]!} checked={selected.has(p.id)} groupName={groupName(p.id)} {...itemProps} />)}
          </div>
        ) : (
          <div className="pj-list" role="list" ref={top}>
            {page === 1 && shownGroups.map(({ g, list }) => <GroupRow key={g.id} group={g} projects={list} hasGarments={garmentsIn(g).length > 0} {...groupActions} />)}
            {visible.map((p, i) => <ProjectRow key={p.id} project={p} bg={STAGE_BG[i % STAGE_BG.length]!} checked={selected.has(p.id)} groupName={groupName(p.id)} {...itemProps} />)}
          </div>
        )}
        {pages > 1 && <Pager page={page} pages={pages} onPage={goTo} />}
        {filtered && shown.length > 0 && <Link to={group ? `/projects?group=${group.id}` : '/projects'} className="pj-clear">{group ? t('projectsPage.showWholeGroup') : t('projectsPage.showAllProjects')}</Link>}
      </div>

      {selectMode && (
        <div className="pj-bulk" role="toolbar" aria-label={t('projectsPage.selectedProjects')}>
          <span className="pj-bulk-count" aria-live="polite">{selected.size ? t('projectsPage.selectedCount', { count: selected.size }) : t('projectsPage.selectProjects')}</span>
          <button type="button" className="pj-bulk-btn" onClick={selectAll}>{allSelected ? t('projectsPage.clear') : t('projectsPage.selectAllCount', { count: shownIds.length })}</button>
          <span className="pj-bulk-sep" aria-hidden="true" />
          <button type="button" className="pj-bulk-btn" disabled={!picked.length} onClick={() => void duplicate(picked)}><Copy size={13} />{t('projectsPage.duplicate')}</button>
          <span className="pj-bulk-drop">
            <button type="button" className="pj-bulk-btn" aria-haspopup="menu" aria-expanded={bulkMenu === 'group'} disabled={!picked.length} onClick={() => (groups.length ? setBulkMenu((o) => (o === 'group' ? null : 'group')) : setDrawer({ group: null, ids: picked }))}><Folder size={13} />{t('projectsPage.moveToGroup')}</button>
            {bulkMenu === 'group' && (
              <div className="cx-menu pj-menu pj-bulk-menu" role="menu">
                {groups.filter((g) => g.id !== groupId).map((g) => <button key={g.id} type="button" role="menuitem" onClick={() => { endSelect(); void moveTo(picked, g); }}><Folder size={13} />{g.name}</button>)}
                <button type="button" role="menuitem" onClick={() => { setBulkMenu(null); setDrawer({ group: null, ids: picked }); }}><Plus size={13} />{t('projectsPage.newGroupEllipsis')}</button>
                {picked.some((id) => groupOf.has(id)) && <button type="button" role="menuitem" onClick={() => { endSelect(); void moveTo(picked, null); }}><FolderMinus size={13} />{t('projectsPage.takeOutOfGroup')}</button>}
              </div>
            )}
          </span>
          {pickedGarments.length > 0 && (
            <span className="pj-bulk-drop">
              <button type="button" className="pj-bulk-btn" aria-haspopup="menu" aria-expanded={bulkMenu === 'collection'} onClick={() => (drops.length ? setBulkMenu((o) => (o === 'collection' ? null : 'collection')) : setNewDropWith(pickedGarments))}><Layers size={13} />{t('projectsPage.addToCollection')}</button>
              {bulkMenu === 'collection' && (
                <div className="cx-menu pj-menu pj-bulk-menu" role="menu">
                  {drops.map((d) => <button key={d.id} type="button" role="menuitem" onClick={() => { addPieces(d.id, pickedGarments); toast.success(pickedGarments.length === 1 ? t('projectsPage.addedPiecesOne', { name: d.name }) : t('projectsPage.addedPiecesMany', { count: pickedGarments.length, name: d.name })); setBulkMenu(null); }}>{d.name}</button>)}
                  <button type="button" role="menuitem" onClick={() => { setBulkMenu(null); setNewDropWith(pickedGarments); }}><Plus size={13} />{t('projectsPage.newCollectionEllipsis')}</button>
                </div>
              )}
            </span>
          )}
          <button type="button" className="pj-bulk-btn pj-bulk-danger" disabled={!picked.length} onClick={() => setBulkDelete(true)}><Trash2 size={13} />{t('projectsPage.delete')}</button>
          <button type="button" className="pj-bulk-close" aria-label={t('projectsPage.stopSelecting')} onClick={endSelect}><X size={14} /></button>
        </div>
      )}

      {sharing && <ShareDrawer open onOpenChange={(o) => !o && setSharing(null)} kind="project" refId={sharing.id} name={sharing.name || t('projectsPage.untitledDesign')}
        build={async () => (await import('../lib/shareSnapshots')).projectSnapshot(sharing, kit?.name)} />}
      <NewDropDrawer key={newDropWith?.join() ?? 'none'} open={!!newDropWith} onOpenChange={(o) => !o && setNewDropWith(null)} projects={projects} preselect={newDropWith ?? []} />

      {drawer && <GroupDrawer group={drawer.group} preselect={drawer.ids} projects={projects} groupOf={groupOf} onClose={() => setDrawer(null)} onDone={(name, ids) => {
        const to = drawer.group;
        setDrawer(null);
        endSelect();
        if (to) void moveTo(ids, to); else void createGroup(name, ids).then((made) => { if (made) toast.success(t('projectsPage.groupCreated', { name: made.name })); });
      }} />}
      <ConfirmDialog
        open={!!ungrouping}
        onOpenChange={(open) => !open && setUngrouping(null)}
        title={t('projectsPage.deleteThisGroup')}
        description={ungrouping ? t('projectsPage.deleteGroupDesc', { name: ungrouping.name }) : ''}
        confirmLabel={t('projectsPage.deleteGroup')}
        tone="danger"
        onConfirm={() => { if (ungrouping) { const gone = ungrouping; void removeGroup(gone.id).then((done) => { if (done) toast.success(t('projectsPage.groupDeleted')); }); if (gone.id === groupId) setParams({}, { replace: true }); } setUngrouping(null); }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('projectsPage.deleteThisProject')}
        description={deleting ? t('projectsPage.deleteProjectDesc', { name: deleting.name }) : ''}
        confirmLabel={t('projectsPage.delete')}
        tone="danger"
        onConfirm={() => { if (deleting) void remove([deleting.id]); setDeleting(null); }}
      />
      <ConfirmDialog
        open={bulkDelete}
        onOpenChange={setBulkDelete}
        title={picked.length === 1 ? t('projectsPage.deleteThisProject') : t('projectsPage.deleteProjectsTitle', { count: picked.length })}
        description={picked.length === 1 ? t('projectsPage.deleteOneDesc') : t('projectsPage.deleteManyDesc', { count: picked.length })}
        confirmLabel={t('projectsPage.delete')}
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
  onNewGroup: (id: string) => void; onMove: (ids: string[], group: ProjectGroup | null) => void; onDrag: (event: ReactDragEvent, id: string) => void;
  /** Shown while the list mixes projects from several groups. */
  groupName?: string;
};

function Tick({ project, checked, onToggle }: { project: ProjectListItem; checked: boolean; onToggle: ItemProps['onToggle'] }) {
  const { t } = useCerigaTranslation();
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={t('projectsPage.selectProjectAria', { name: project.name })} className="pj-check"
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

function Menu({ item, project, onDuplicate, onDelete, onNewDrop, onShare, onNewGroup, onMove }: { item: ReturnType<typeof useItem>; project: ProjectListItem } & Pick<ItemProps, 'onDuplicate' | 'onDelete' | 'onNewDrop' | 'onShare' | 'onNewGroup' | 'onMove'>) {
  const { t } = useCerigaTranslation();
  const { drops, addPieces, update } = useDrops();
  const { groups } = useProjectGroups();
  const [sub, setSub] = useState<'collection' | 'group' | null>(null);
  useEffect(() => { if (!item.menu) setSub(null); }, [item.menu]);
  const up = useMenuUp(item, sub);
  const garment = kindOf(project) === 'garment';
  return (
    <div ref={item.menuRef} className="pj-menu-wrap">
      <button type="button" className="pj-more" aria-label={t('projectsPage.actionsFor', { name: project.name })} aria-haspopup="menu" aria-expanded={item.menu} onClick={() => item.setMenu(!item.menu)}>
        <MoreHorizontal size={15} />
      </button>
      {item.menu && (sub === 'group' ? (
        <div className="cx-menu pj-menu pj-menu-drops" data-up={up || undefined} role="menu" aria-label={t('projectsPage.moveToGroup')}>
          <button type="button" role="menuitem" className="pj-menu-back" onClick={() => setSub(null)}><ChevronLeft size={13} />{t('projectsPage.moveToGroup')}</button>
          {groups.map((g) => {
            const here = g.projectIds.includes(project.id);
            return <button key={g.id} type="button" role="menuitemradio" aria-checked={here} onClick={() => { item.setMenu(false); if (!here) onMove([project.id], g); }}><span className="pj-menu-tick">{here && <Check size={13} />}</span>{g.name}</button>;
          })}
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onNewGroup(project.id); }}><Plus size={13} />{t('projectsPage.newGroupEllipsis')}</button>
          {groups.some((g) => g.projectIds.includes(project.id)) && <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onMove([project.id], null); }}><FolderMinus size={13} />{t('projectsPage.takeOutOfGroup')}</button>}
        </div>
      ) : sub === 'collection' ? (
        <div className="cx-menu pj-menu pj-menu-drops" data-up={up || undefined} role="menu" aria-label={t('projectsPage.addToCollection')}>
          <button type="button" role="menuitem" className="pj-menu-back" onClick={() => setSub(null)}><ChevronLeft size={13} />{t('projectsPage.addToCollection')}</button>
          {drops.map((d) => {
            const inDrop = d.pieces.some((p) => p.projectId === project.id);
            return (
              <button key={d.id} type="button" role="menuitemcheckbox" aria-checked={inDrop} onClick={() => {
                if (inDrop) update(d.id, (x) => ({ ...x, pieces: x.pieces.filter((p) => p.projectId !== project.id) }));
                else addPieces(d.id, [project.id]);
                toast.success(inDrop ? t('projectsPage.removedFrom', { name: d.name }) : t('projectsPage.addedTo', { name: d.name }));
                item.setMenu(false);
              }}><span className="pj-menu-tick">{inDrop && <Check size={13} />}</span>{d.name}</button>
            );
          })}
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onNewDrop(project.id); }}><Plus size={13} />{t('projectsPage.newCollectionEllipsis')}</button>
        </div>
      ) : (
        <div className="cx-menu pj-menu" data-up={up || undefined} role="menu">
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); item.setEditing(true); }}><Pencil size={13} />{t('projectsPage.rename')}</button>
          <button type="button" role="menuitem" onClick={() => { item.setMenu(false); void onDuplicate([project.id]); }}><Copy size={13} />{t('projectsPage.duplicate')}</button>
          <button type="button" role="menuitem" onClick={() => (groups.length ? setSub('group') : (item.setMenu(false), onNewGroup(project.id)))}><Folder size={13} />{t('projectsPage.moveToGroup')}</button>
          {garment && <button type="button" role="menuitem" onClick={() => (drops.length ? setSub('collection') : (item.setMenu(false), onNewDrop(project.id)))}><Layers size={13} />{t('projectsPage.addToCollection')}</button>}
          {garment && <button type="button" role="menuitem" onClick={() => { item.setMenu(false); onShare(project); }}><Link2 size={13} />{t('projectsPage.shareLink')}</button>}
          <button type="button" role="menuitem" className="cx-danger" onClick={() => { item.setMenu(false); onDelete(project); }}><Trash2 size={13} />{t('projectsPage.delete')}</button>
        </div>
      ))}
    </div>
  );
}

function where(project: ProjectListItem, t: ReturnType<typeof useCerigaTranslation>['t']) {
  if (finished(project)) return t('projectsPage.finished');
  if (kindOf(project) !== 'garment') return t('projectsPage.draft');
  const s = builderSection(project);
  return s ? `${s.title} · ${s.n}/${SECTIONS.length}` : t('projectsPage.draft');
}

const ProjectCard = memo(function ProjectCard({ project, bg, selectMode, checked, onToggle, onDelete, onRename, onDuplicate, onNewDrop, onShare, onNewGroup, onMove, onDrag, groupName }: ItemProps) {
  const { t } = useCerigaTranslation();
  const item = useItem(project, onRename);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const colour = projectColour(project);
  const pick = selectClick(selectMode, project.id, onToggle);
  return (
    <article className="pj-card" draggable={!item.editing} onDragStart={(e) => onDrag(e, project.id)} data-checked={checked || undefined} data-selecting={selectMode || undefined}>
      <Link to={href} className="pj-stage" style={{ background: bg }} aria-label={t('projectsPage.openProjectAria', { name: project.name })} onClick={pick}>
        <span className="pj-badge" data-done={finished(project) || undefined}><i />{finished(project) ? t('projectsPage.finished') : t(KIND_KEY[kindOf(project)])}</span>
        <LazyThumb project={project} />
        {!selectMode && <span className="pj-open" aria-hidden="true">{finished(project) ? t('projectsPage.open') : t('projectsPage.continue')} <ArrowRight size={12} /></span>}
      </Link>
      <Tick project={project} checked={checked} onToggle={onToggle} />
      <div className="pj-info">
        {item.editing ? item.nameField : <Link to={href} className="pj-name" onClick={pick}>{project.name}</Link>}
        <span className="pj-line">
          {colour && <span className="pj-sw" style={{ background: colour }} />}
          <span className="pj-trunc">{projectTypeLabel(project)} · {where(project, t)}</span>
        </span>
        <span className="pj-when pj-trunc">{t('projectsPage.edited', { time: formatRelativeTime(project.updated_at) })}{groupName && t('projectsPage.inGroup', { name: groupName })}</span>
        <Menu item={item} project={project} onDuplicate={onDuplicate} onDelete={onDelete} onNewDrop={onNewDrop} onShare={onShare} onNewGroup={onNewGroup} onMove={onMove} />
      </div>
    </article>
  );
});

const ProjectRow = memo(function ProjectRow({ project, bg, selectMode, checked, onToggle, onDelete, onRename, onDuplicate, onNewDrop, onShare, onNewGroup, onMove, onDrag, groupName }: ItemProps) {
  const { t } = useCerigaTranslation();
  const item = useItem(project, onRename);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const pick = selectClick(selectMode, project.id, onToggle);
  return (
    <div className="pj-row" role="listitem" draggable={!item.editing} onDragStart={(e) => onDrag(e, project.id)} data-checked={checked || undefined} data-selecting={selectMode || undefined}>
      <Link to={href} className="pj-row-thumb" style={{ background: bg }} aria-hidden="true" tabIndex={-1} onClick={pick}>
        <LazyThumb project={project} />
      </Link>
      <Tick project={project} checked={checked} onToggle={onToggle} />
      <span className="pj-row-main">
        {item.editing ? item.nameField : <Link to={href} className="pj-name" onClick={pick}>{project.name}</Link>}
        <span className="pj-line pj-trunc">{projectTypeLabel(project)}{groupName && t('projectsPage.inGroup', { name: groupName })}</span>
      </span>
      <span className="pj-row-col pj-col-kind">{t(KIND_KEY[kindOf(project)])}</span>
      <span className="pj-row-col pj-col-where pj-trunc">{where(project, t)}</span>
      <span className="pj-row-col pj-col-when">{formatRelativeTime(project.updated_at)}</span>
      <Menu item={item} project={project} onDuplicate={onDuplicate} onDelete={onDelete} onNewDrop={onNewDrop} onShare={onShare} onNewGroup={onNewGroup} onMove={onMove} />
    </div>
  );
});

/** Page numbers with the ends and the pages around the current one; gaps shown as an ellipsis. */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  const { t } = useCerigaTranslation();
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav className="pj-pager" aria-label={t('projectsPage.pages')}>
      <button type="button" className="pj-page pj-page-step" disabled={page === 1} onClick={() => onPage(page - 1)} aria-label={t('projectsPage.previousPage')}><ChevronLeft size={15} /></button>
      {nums.map((n, i) => (
        <span key={n} className="pj-page-group">
          {i > 0 && n - nums[i - 1]! > 1 && <span className="pj-page-gap" aria-hidden="true">…</span>}
          <button type="button" className="pj-page" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>
        </span>
      ))}
      <button type="button" className="pj-page pj-page-step" disabled={page === pages} onClick={() => onPage(page + 1)} aria-label={t('projectsPage.nextPage')}><ChevronRight size={15} /></button>
    </nav>
  );
}
