import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { useDrops, type Drop } from '../../lib/drops';
import type { ProjectListItem } from '../../lib/projectsDb';
import { ProjectThumb } from '../studio/ProjectThumb';
import { Drawer } from '../brand/Overlay';
import '../../../styles/drops.css';

const STACK_BG = ['var(--hue-tile-2)', 'var(--hue-tile-1)', 'var(--hue-tile-3)'];

/** Drops at the top of Projects: each shows its first pieces fanned like a stack of cards. */
export function DropsStrip({ projects }: { projects: ProjectListItem[] }) {
  const { drops } = useDrops();
  const [creating, setCreating] = useState(false);
  return (
    <section className="dr-strip" aria-labelledby="dr-strip-h">
      <div className="dr-strip-head">
        <h2 id="dr-strip-h">Collections</h2>
        <span>Pieces you release together, with prices and a line sheet.</span>
      </div>
      <div className="dr-strip-row">
        {drops.map((drop) => <DropCard key={drop.id} drop={drop} projects={projects} />)}
        <button type="button" className="dr-new" onClick={() => setCreating(true)}>
          <span className="dr-new-ic"><Plus size={16} /></span>
          <b>New collection</b>
          <small>{drops.length ? 'Another season or capsule' : 'e.g. SS27, 6 pieces'}</small>
        </button>
      </div>
      <NewDropDrawer open={creating} onOpenChange={setCreating} projects={projects} />
    </section>
  );
}

function DropCard({ drop, projects }: { drop: Drop; projects: ProjectListItem[] }) {
  const pieces = drop.pieces.map((p) => projects.find((x) => x.id === p.projectId)).filter((p): p is ProjectListItem => !!p);
  const meta = [drop.season, `${drop.pieces.length} ${drop.pieces.length === 1 ? 'piece' : 'pieces'}`, drop.launch && `Launch ${drop.launch}`].filter(Boolean).join(' · ');
  return (
    <Link to={`/projects/drops/${drop.id}`} className="dr-card" aria-label={`Open collection ${drop.name}`}>
      <span className="dr-stack" data-n={Math.min(pieces.length, 3)}>
        {pieces.length === 0 && <span className="dr-stack-empty">No pieces yet</span>}
        {pieces.slice(0, 3).map((p, i) => (
          <span key={p.id} className="dr-stack-card" style={{ background: STACK_BG[i], ['--k' as string]: i }}>
            <span className="pj-render"><span className="pj-hq"><ProjectThumb project={p} /></span></span>
          </span>
        ))}
      </span>
      <span className="dr-card-info"><b>{drop.name}</b><small>{meta}</small></span>
    </Link>
  );
}

/** Name the drop and tick the pieces in it. Opens the drop afterwards. */
export function NewDropDrawer({ open, onOpenChange, projects, preselect = [] }: { open: boolean; onOpenChange: (open: boolean) => void; projects: ProjectListItem[]; preselect?: string[] }) {
  const { create } = useDrops();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>(preselect);
  const garments = projects.filter((p) => p.flow_type !== 'packaging' && p.product_id !== 'labels');
  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const done = () => {
    const drop = create(name, picked);
    onOpenChange(false); setName(''); setPicked([]);
    navigate(`/projects/drops/${drop.id}`);
  };
  return (
    <Drawer open={open} onOpenChange={(o) => { onOpenChange(o); if (o) setPicked(preselect); }} title="New collection" sub="Pieces you release together. You can add more later."
      footer={<button type="button" className="bx-btn bx-btn-dark" disabled={!name.trim()} onClick={done}>Create collection{picked.length ? ` with ${picked.length}` : ''}</button>}>
      <label className="dr-field"><span>Name</span><input className="bx-input" autoFocus placeholder="SS27" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) done(); }} /></label>
      <PiecePicker projects={garments} picked={picked} onToggle={toggle} />
    </Drawer>
  );
}

export function PiecePicker({ projects, picked, onToggle, exclude = [], label = 'Pieces', noteOf }: { projects: ProjectListItem[]; picked: string[]; onToggle: (id: string) => void; exclude?: string[]; label?: string; noteOf?: (project: ProjectListItem) => string | undefined }) {
  const list = projects.filter((p) => !exclude.includes(p.id));
  if (!list.length) return <p className="dr-muted">{exclude.length ? 'Every garment is already in this collection.' : 'No garments yet. Design one in the Builder first.'}</p>;
  return (
    <div className="dr-pick" role="group" aria-label={label}>
      {list.map((p, i) => {
        const on = picked.includes(p.id);
        return (
          <button key={p.id} type="button" className="dr-pick-item" aria-pressed={on} onClick={() => onToggle(p.id)}>
            <span className="dr-pick-thumb" style={{ background: STACK_BG[i % 3] }}><span className="pj-render"><span className="pj-hq"><ProjectThumb project={p} /></span></span></span>
            <span className="dr-pick-name">{p.name}</span>
            {noteOf?.(p) && <span className="dr-pick-note">In {noteOf(p)}</span>}
            <span className="dr-check" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
