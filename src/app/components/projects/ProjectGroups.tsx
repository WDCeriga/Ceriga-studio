import { memo, useState, type DragEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Folder, FolderMinus, Layers, MoreHorizontal, Pencil, Plus } from 'lucide-react';
import { formatRelativeTime, type ProjectListItem } from '../../lib/projectsDb';
import type { ProjectGroup } from '../../lib/projectGroups';
import { PiecePicker } from '../drops/DropsStrip';
import { Drawer } from '../brand/Overlay';
import { LazyThumb, useItem, useMenuUp } from './projectItem';
import './project-groups.css';

const TILE_BG = ['var(--hue-tile-2)', 'var(--hue-tile-1)', 'var(--hue-tile-3)', 'var(--hue-tile-4)'];
export const groupHref = (id: string) => `/projects?group=${id}`;
const countText = (n: number) => `${n} ${n === 1 ? 'project' : 'projects'}`;

/* Dragging projects onto a group (or back out of it). */
const DRAG_TYPE = 'application/x-ceriga-projects';
export function dragProjects(event: DragEvent, ids: string[]) {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = 'move';
  const stage = event.currentTarget.querySelector<HTMLElement>('.pj-stage, .pj-row-thumb');
  if (stage) event.dataTransfer.setDragImage(stage, stage.clientWidth / 2, stage.clientHeight / 2);
}
export function useProjectDrop(onDropProjects: (ids: string[]) => void) {
  const [over, setOver] = useState(false);
  const holds = (event: DragEvent) => event.dataTransfer.types.includes(DRAG_TYPE);
  return {
    'data-over': over || undefined,
    onDragOver: (event: DragEvent) => { if (!holds(event)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
    onDrop: (event: DragEvent) => {
      if (!holds(event)) return;
      event.preventDefault();
      setOver(false);
      try { onDropProjects(JSON.parse(event.dataTransfer.getData(DRAG_TYPE)) as string[]); } catch { /* not ours */ }
    },
  };
}

type GroupProps = {
  group: ProjectGroup; projects: ProjectListItem[];
  onRename: (id: string, name: string) => void; onDelete: (group: ProjectGroup) => void; onAdd: (group: ProjectGroup) => void;
  onCollection: (group: ProjectGroup) => void; onDropProjects: (ids: string[], group: ProjectGroup) => void;
};

/** The latest edit inside, so a group sorts and reads like the work in it. */
export const groupEdited = (group: ProjectGroup, projects: ProjectListItem[]) =>
  projects.reduce((latest, p) => (p.updated_at > latest ? p.updated_at : latest), projects.length ? '' : group.updatedAt);

export function GroupMenu({ item, group, rename = true, onDelete, onAdd, onCollection, hasGarments }: {
  item: ReturnType<typeof useItem>; rename?: boolean; hasGarments: boolean;
} & Pick<GroupProps, 'group' | 'onDelete' | 'onAdd' | 'onCollection'>) {
  const up = useMenuUp(item);
  const run = (action: () => void) => () => { item.setMenu(false); action(); };
  return (
    <div ref={item.menuRef} className="pj-menu-wrap">
      <button type="button" className="pj-more" aria-label={`Actions for ${group.name}`} aria-haspopup="menu" aria-expanded={item.menu} onClick={() => item.setMenu(!item.menu)}><MoreHorizontal size={15} /></button>
      {item.menu && (
        <div className="cx-menu pj-menu" data-up={up || undefined} role="menu">
          {rename && <button type="button" role="menuitem" onClick={run(() => item.setEditing(true))}><Pencil size={13} />Rename</button>}
          <button type="button" role="menuitem" onClick={run(() => onAdd(group))}><Plus size={13} />Add projects</button>
          {hasGarments && <button type="button" role="menuitem" onClick={run(() => onCollection(group))}><Layers size={13} />Make a collection</button>}
          <button type="button" role="menuitem" className="cx-danger" onClick={run(() => onDelete(group))}><FolderMinus size={13} />Delete group</button>
        </div>
      )}
    </div>
  );
}

function Tiles({ projects }: { projects: ProjectListItem[] }) {
  if (!projects.length) return <span className="pg-empty"><Folder size={20} strokeWidth={1.5} />Drag projects here</span>;
  const shown = projects.slice(0, projects.length > 4 ? 3 : 4);
  return (
    <span className="pg-tiles" data-n={projects.length}>
      {shown.map((p, i) => <span key={p.id} className="pg-tile" style={{ background: TILE_BG[i] }}><LazyThumb project={p} /></span>)}
      {projects.length > 4 && <span className="pg-tile pg-more">+{projects.length - 3}</span>}
    </span>
  );
}

export const GroupCard = memo(function GroupCard({ group, projects, hasGarments, onRename, onDelete, onAdd, onCollection, onDropProjects }: GroupProps & { hasGarments: boolean }) {
  const item = useItem(group, onRename, 'Group name');
  const drop = useProjectDrop((ids) => onDropProjects(ids, group));
  return (
    <article className="pj-card pg-card" {...drop}>
      <Link to={groupHref(group.id)} className="pj-stage pg-stage" draggable={false} aria-label={`Open group ${group.name}, ${countText(projects.length)}`}><Tiles projects={projects} /></Link>
      <div className="pj-info">
        {item.editing ? item.nameField : <Link to={groupHref(group.id)} className="pj-name" draggable={false}>{group.name}</Link>}
        <span className="pj-line"><Folder size={12} aria-hidden="true" /><span className="pj-trunc">Group · {countText(projects.length)}</span></span>
        <span className="pj-when">Edited {formatRelativeTime(groupEdited(group, projects))}</span>
        <GroupMenu item={item} group={group} hasGarments={hasGarments} onDelete={onDelete} onAdd={onAdd} onCollection={onCollection} />
      </div>
    </article>
  );
});

export const GroupRow = memo(function GroupRow({ group, projects, hasGarments, onRename, onDelete, onAdd, onCollection, onDropProjects }: GroupProps & { hasGarments: boolean }) {
  const item = useItem(group, onRename, 'Group name');
  const drop = useProjectDrop((ids) => onDropProjects(ids, group));
  return (
    <div className="pj-row pg-row" role="listitem" {...drop}>
      <Link to={groupHref(group.id)} className="pj-row-thumb pg-row-thumb" aria-hidden="true" tabIndex={-1} draggable={false}><Folder size={18} strokeWidth={1.6} /></Link>
      <span className="pj-row-main">
        {item.editing ? item.nameField : <Link to={groupHref(group.id)} className="pj-name" draggable={false}>{group.name}</Link>}
        <span className="pj-line pj-trunc">{countText(projects.length)}</span>
      </span>
      <span className="pj-row-col pj-col-kind">Group</span>
      <span className="pj-row-col pj-col-where" />
      <span className="pj-row-col pj-col-when">{formatRelativeTime(groupEdited(group, projects))}</span>
      <GroupMenu item={item} group={group} hasGarments={hasGarments} onDelete={onDelete} onAdd={onAdd} onCollection={onCollection} />
    </div>
  );
});

/** Make a group (name and tick projects), or add projects to one that exists. */
export function GroupDrawer({ group, preselect = [], projects, groupOf, onClose, onDone }: {
  group: ProjectGroup | null; preselect?: string[]; projects: ProjectListItem[]; groupOf: Map<string, ProjectGroup>;
  onClose: () => void; onDone: (name: string, ids: string[]) => void;
}): ReactNode {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>(preselect);
  // Loose projects first: those are the ones being tidied away.
  const list = projects.filter((p) => !group || groupOf.get(p.id)?.id !== group.id)
    .sort((a, b) => Number(groupOf.has(a.id)) - Number(groupOf.has(b.id)));
  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const moving = picked.filter((id) => groupOf.has(id)).length;
  const ready = group ? picked.length > 0 : !!name.trim();
  const done = () => { if (ready) onDone(name.trim(), picked); };
  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} title={group ? 'Add projects' : 'New group'}
      sub={group ? `To ${group.name}` : 'A folder for projects of any kind. A project can be in one group at a time.'}
      footer={<>
        {moving > 0 && <span className="dr-muted pg-moving">{moving === 1 ? '1 will leave its current group.' : `${moving} will leave their current groups.`}</span>}
        <button type="button" className="bx-btn bx-btn-dark" disabled={!ready} onClick={done}>{group ? `Add${picked.length ? ` ${picked.length}` : ''}` : `Create group${picked.length ? ` with ${picked.length}` : ''}`}</button>
      </>}>
      {!group && <label className="dr-field"><span>Name</span><input className="bx-input" autoFocus maxLength={80} placeholder="Client or idea" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} /></label>}
      {list.length ? <PiecePicker label="Projects" projects={list} picked={picked} onToggle={toggle} noteOf={(p) => groupOf.get(p.id)?.name} />
        : <p className="dr-muted">{projects.length ? 'Every project is already in this group.' : 'No projects yet. You can add them later.'}</p>}
    </Drawer>
  );
}
