import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, FileDown, Link2, Loader2, MoreHorizontal, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useProjects } from '../hooks/useProjects';
import { CURRENCY_SIGN, pieceFacts, styleCode, useDrops, type Drop, type DropPiece } from '../lib/drops';
import { builderPath } from '../lib/projectFlow';
import type { ProjectListItem } from '../lib/projectsDb';
import { useBrandKit } from '../lib/brandKit';
import { ProjectThumb } from '../components/studio/ProjectThumb';
import { PiecePicker } from '../components/drops/DropsStrip';
import { Drawer, Seg } from '../components/brand/Overlay';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { friendlyError } from '../lib/friendlyError';
import { ShareDrawer } from '../components/share/ShareDrawer';
import '../../styles/projects.css';
import '../../styles/drops.css';

const BG = ['#ecebe6', '#e5e9e2', '#ece5da', '#efeeeb'];

/** One drop: its pieces with line sheet prices, and the line sheet export. */
export function DropDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { drops, update, remove } = useDrops();
  const { projects, loading } = useProjects({ designs: true });
  const { kit } = useBrandKit();
  const drop = drops.find((d) => d.id === id);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [sharing, setSharing] = useState(false);

  if (!drop) {
    return (
      <div className="cx-page">
        <div className="cx-card cx-empty" style={{ maxWidth: 420, margin: '10vh auto 0' }}>
          <strong>Collection not found</strong>
          <span>It may have been deleted, or it was made on another device.</span>
          <Link to="/projects" className="cx-btn cx-btn-line cx-btn-sm" style={{ marginTop: 4 }}>Back to projects</Link>
        </div>
      </div>
    );
  }

  const set = (patch: Partial<Drop>) => update(drop.id, (d) => ({ ...d, ...patch }));
  const setPiece = (projectId: string, patch: Partial<DropPiece>) => update(drop.id, (d) => ({ ...d, pieces: d.pieces.map((p) => (p.projectId === projectId ? { ...p, ...patch } : p)) }));
  const move = (index: number, by: number) => update(drop.id, (d) => {
    const pieces = [...d.pieces];
    const [item] = pieces.splice(index, 1);
    pieces.splice(Math.max(0, Math.min(pieces.length, index + by)), 0, item!);
    return { ...d, pieces };
  });
  const removePiece = (projectId: string) => update(drop.id, (d) => ({ ...d, pieces: d.pieces.filter((p) => p.projectId !== projectId) }));

  const rows = drop.pieces.map((piece, index) => ({ piece, index, project: projects.find((p) => p.id === piece.projectId) }));
  const missing = rows.filter((r) => !r.project);
  const ready = rows.filter((r): r is typeof r & { project: ProjectListItem } => !!r.project);
  const unpriced = ready.filter((r) => r.piece.wholesaleCents == null || r.piece.retailCents == null).length;
  const garments = projects.filter((p) => p.flow_type !== 'packaging' && p.product_id !== 'labels');

  const exportSheet = async () => {
    if (!ready.length) return;
    setExporting(true);
    try {
      const { downloadLineSheet } = await import('../lib/lineSheet');
      await downloadLineSheet({ drop, pieces: ready.map((r) => ({ piece: r.piece, project: r.project, index: r.index })), brandName: kit?.name && kit.name !== 'My brand' ? kit.name : '' });
      toast.success('Line sheet downloaded');
    } catch (err) {
      toast.error(friendlyError(err, 'The line sheet couldn’t be made. Try again in a moment.'));
    } finally { setExporting(false); }
  };

  return (
    <div className="cx-page dr">
      <div className="dr-wrap">
        <Link to="/projects" className="od-back dr-back"><ArrowLeft size={13} aria-hidden="true" /> Projects</Link>
        <header className="dr-head">
          <div>
            <InlineTitle value={drop.name} onChange={(name) => set({ name })} />
            <p className="cx-sub">{[drop.season, `${drop.pieces.length} ${drop.pieces.length === 1 ? 'piece' : 'pieces'}`, drop.launch && `Launch ${drop.launch}`].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" className="cx-btn cx-btn-line" onClick={() => { setPicked([]); setAdding(true); }}><Plus size={14} /> Add pieces</button>
          <button type="button" className="cx-btn cx-btn-line" disabled={!ready.length} onClick={() => setSharing(true)}><Link2 size={14} /> Share</button>
          <button type="button" className="cx-btn cx-btn-dark" disabled={!ready.length || exporting} onClick={() => void exportSheet()}>
            {exporting ? <Loader2 size={14} className="dr-spin" /> : <FileDown size={14} />} Export line sheet
          </button>
        </header>
        <ShareDrawer open={sharing} onOpenChange={setSharing} kind="drop" refId={drop.id} name={drop.name} priced
          build={async ({ prices }) => (await import('../lib/shareSnapshots')).dropSnapshot(drop, ready, kit?.name, prices)} />

        <div className="dr-grid">
          <div className="dr-main">
            {loading ? (
              <div className="dr-pieces" aria-busy="true">{[0, 1, 2].map((i) => <span key={i} className="pj-skel" />)}</div>
            ) : !ready.length ? (
              <div className="pj-empty">
                <strong>No pieces in this collection yet</strong>
                <span>Add the garments you’re releasing together. Each keeps its own project; the collection only groups them.</span>
                <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => { setPicked([]); setAdding(true); }}>Add pieces</button>
              </div>
            ) : (
              <div className="dr-pieces">
                {ready.map((r, n) => (
                  <PieceCard key={r.project.id} drop={drop} row={r} bg={BG[n % BG.length]!} first={n === 0} last={n === ready.length - 1}
                    onPrice={(patch) => setPiece(r.project.id, patch)} onMove={(by) => move(r.index, by)} onRemove={() => removePiece(r.project.id)} />
                ))}
              </div>
            )}
            {missing.length > 0 && !loading && (
              <p className="dr-muted dr-missing">{missing.length === 1 ? 'One piece was' : `${missing.length} pieces were`} deleted from Projects and won’t appear on the line sheet.{' '}
                <button type="button" className="dr-linkbtn" onClick={() => update(drop.id, (d) => ({ ...d, pieces: d.pieces.filter((p) => projects.some((x) => x.id === p.projectId)) }))}>Remove {missing.length === 1 ? 'it' : 'them'}</button>
              </p>
            )}
          </div>

          <aside className="dr-side" aria-label="Line sheet details">
            <div className="dr-side-card">
              <h2>Line sheet</h2>
              <p className="dr-muted">For shops, investors and pre-orders. Pictures, fabric, colourways and sizes come from each project.</p>
              <label className="dr-field"><span>Season</span><Field value={drop.season ?? ''} placeholder="SS27" onCommit={(season) => set({ season: season || undefined })} /></label>
              <label className="dr-field"><span>Launch</span><Field value={drop.launch ?? ''} placeholder="March 2027" onCommit={(launch) => set({ launch: launch || undefined })} /></label>
              <div className="dr-field"><span>Currency</span><Seg size="sm" label="Currency" value={drop.currency} onChange={(currency) => set({ currency })} options={[['EUR', '€ EUR'], ['GBP', '£ GBP'], ['USD', '$ USD']] as const} /></div>
              <label className="dr-field"><span>Terms</span><Field multiline value={drop.terms ?? ''} placeholder="Minimum 6 units per style. Ships within 4 weeks of order." onCommit={(terms) => set({ terms: terms || undefined })} /></label>
              {ready.length > 0 && unpriced > 0 && <p className="dr-hint">{unpriced === 1 ? 'One piece has' : `${unpriced} pieces have`} no wholesale or retail price yet. They export with the price left blank.</p>}
            </div>
            <button type="button" className="dr-delete" onClick={() => setDeleting(true)}><Trash2 size={13} /> Delete collection</button>
          </aside>
        </div>
      </div>

      <Drawer open={adding} onOpenChange={setAdding} title="Add pieces" sub={`To ${drop.name}`}
        footer={<button type="button" className="bx-btn bx-btn-dark" disabled={!picked.length} onClick={() => { update(drop.id, (d) => ({ ...d, pieces: [...d.pieces, ...picked.map((projectId) => ({ projectId }))] })); setAdding(false); }}>Add {picked.length || ''} {picked.length === 1 ? 'piece' : 'pieces'}</button>}>
        <PiecePicker projects={garments} picked={picked} exclude={drop.pieces.map((p) => p.projectId)} onToggle={(pid) => setPicked((prev) => (prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]))} />
      </Drawer>

      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title="Delete this collection?" tone="danger" confirmLabel="Delete collection"
        description={`“${drop.name}” and its prices will be removed. The projects in it are kept. This can't be undone.`}
        onConfirm={() => { remove(drop.id); navigate('/projects'); }} />
    </div>
  );
}

function PieceCard({ drop, row, bg, first, last, onPrice, onMove, onRemove }: {
  drop: Drop; row: { piece: DropPiece; index: number; project: ProjectListItem }; bg: string; first: boolean; last: boolean;
  onPrice: (patch: Partial<DropPiece>) => void; onMove: (by: number) => void; onRemove: () => void;
}) {
  const { piece, project, index } = row;
  const facts = pieceFacts(project);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const markup = piece.wholesaleCents && piece.retailCents ? piece.retailCents / piece.wholesaleCents : null;
  return (
    <article className="dr-piece">
      <Link to={href} className="pj-stage dr-stage" style={{ background: bg }} aria-label={`Open ${project.name}`}>
        <span className="dr-code">{styleCode(drop, index)}</span>
        <span className="pj-render" data-ls-thumb={project.id}><span className="pj-hq"><ProjectThumb project={project} /></span></span>
        <span className="pj-open" aria-hidden="true">Open <ArrowRight size={12} /></span>
      </Link>
      <div className="dr-piece-info">
        <div className="dr-piece-top">
          <Link to={href} className="pj-name">{project.name}</Link>
          <PieceMenu first={first} last={last} onMove={onMove} onRemove={onRemove} name={project.name} />
        </div>
        <span className="dr-facts">{[facts.type, facts.fabric].filter(Boolean).join(' · ')}</span>
        <span className="dr-facts dr-cw">
          {facts.colourways.length ? facts.colourways.map((c) => <i key={c.name + c.hex} style={{ background: c.hex }} aria-hidden="true" />) : null}
          <span>{facts.colourways.length ? `${facts.colourways.length} ${facts.colourways.length === 1 ? 'colourway' : 'colourways'}` : 'No colour set'}{facts.sizes ? ` · ${facts.sizes}` : ''}</span>
        </span>
        <div className="dr-prices">
          <Price label="Wholesale" currency={drop.currency} cents={piece.wholesaleCents} onCommit={(wholesaleCents) => onPrice({ wholesaleCents })} />
          <Price label="Retail" currency={drop.currency} cents={piece.retailCents} onCommit={(retailCents) => onPrice({ retailCents })} />
        </div>
        {markup && <span className="dr-markup">{markup.toFixed(1)}× markup</span>}
      </div>
    </article>
  );
}

function PieceMenu({ first, last, onMove, onRemove, name }: { first: boolean; last: boolean; onMove: (by: number) => void; onRemove: () => void; name: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={ref} className="pj-menu-wrap dr-menu-wrap">
      <button type="button" className="pj-more" aria-label={`Actions for ${name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={15} /></button>
      {open && (
        <div className="cx-menu pj-menu" role="menu">
          {!first && <button type="button" role="menuitem" onClick={() => { setOpen(false); onMove(-1); }}><ChevronLeft size={13} />Move earlier</button>}
          {!last && <button type="button" role="menuitem" onClick={() => { setOpen(false); onMove(1); }}><ChevronRight size={13} />Move later</button>}
          <button type="button" role="menuitem" className="cx-danger" onClick={() => { setOpen(false); onRemove(); }}><X size={13} />Remove from collection</button>
        </div>
      )}
    </div>
  );
}

function Price({ label, currency, cents, onCommit }: { label: string; currency: Drop['currency']; cents?: number; onCommit: (cents: number | undefined) => void }) {
  const shown = cents == null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const n = Number(text.replace(/[^\d.,]/g, '').replace(',', '.'));
    const next = text.trim() === '' || !Number.isFinite(n) ? undefined : Math.round(n * 100);
    if (next !== cents) onCommit(next); else setText(shown);
  };
  return (
    <label className="dr-price">
      <span>{label}</span>
      <span className="dr-price-in"><em>{CURRENCY_SIGN[currency]}</em><input inputMode="decimal" placeholder="—" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} aria-label={`${label} price`} /></span>
    </label>
  );
}

function Field({ value, placeholder, onCommit, multiline }: { value: string; placeholder?: string; onCommit: (v: string) => void; multiline?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { const v = text.trim(); if (v !== value) onCommit(v); };
  return multiline
    ? <textarea className="bx-input dr-textarea" rows={3} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} />
    : <input className="bx-input" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

function InlineTitle({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { const v = text.trim(); if (v && v !== value) onChange(v); else setText(value); };
  return <input className="dr-title" value={text} aria-label="Collection name" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(value); (e.target as HTMLInputElement).blur(); } }} />;
}
