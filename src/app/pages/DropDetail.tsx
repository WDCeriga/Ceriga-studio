import { BackButton } from '../components/ui/BackButton';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, ChevronLeft, ChevronRight, FileDown, Link2, Loader2, MoreHorizontal, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useProjects } from '../hooks/useProjects';
import { CURRENCY_SIGN, pieceFacts, styleCode, useDrops, type Drop, type DropPiece } from '../lib/drops';
import { builderPath } from '../lib/projectFlow';
import type { ProjectListItem } from '../lib/projectsDb';
import { useBrandKit } from '../lib/brandKit';
import { useCerigaTranslation } from '../i18n/i18n';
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
  const { t } = useCerigaTranslation();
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
          <strong>{t('dropPage.notFoundTitle')}</strong>
          <span>{t('dropPage.notFoundText')}</span>
          <Link to="/projects" className="cx-btn cx-btn-line cx-btn-sm" style={{ marginTop: 4 }}>{t('projectsPage.backToProjects')}</Link>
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
      toast.success(t('dropPage.lineSheetDownloaded'));
    } catch (err) {
      toast.error(friendlyError(err, t('dropPage.lineSheetFailed')));
    } finally { setExporting(false); }
  };

  return (
    <div className="cx-page dr">
      <div className="dr-wrap">
        <BackButton to="/projects">{t('projectsPage.projects')}</BackButton>
        <header className="dr-head">
          <div>
            <InlineTitle value={drop.name} onChange={(name) => set({ name })} />
            <p className="cx-sub">{[drop.season, `${drop.pieces.length} ${drop.pieces.length === 1 ? t('dropPage.pieceOne') : t('dropPage.pieceMany')}`, drop.launch && t('dropPage.launchWith', { launch: drop.launch })].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" className="cx-btn cx-btn-line" onClick={() => { setPicked([]); setAdding(true); }}><Plus size={14} /> {t('dropPage.addPieces')}</button>
          <button type="button" className="cx-btn cx-btn-line" disabled={!ready.length} onClick={() => setSharing(true)}><Link2 size={14} /> {t('dropPage.share')}</button>
          <button type="button" className="cx-btn cx-btn-dark" disabled={!ready.length || exporting} onClick={() => void exportSheet()}>
            {exporting ? <Loader2 size={14} className="dr-spin" /> : <FileDown size={14} />} {t('dropPage.exportLineSheet')}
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
                <strong>{t('dropPage.noPiecesTitle')}</strong>
                <span>{t('dropPage.noPiecesText')}</span>
                <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => { setPicked([]); setAdding(true); }}>{t('dropPage.addPieces')}</button>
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
              <p className="dr-muted dr-missing">{missing.length === 1 ? t('dropPage.missingOne') : t('dropPage.missingMany', { count: missing.length })} {t('dropPage.missingTail')}{' '}
                <button type="button" className="dr-linkbtn" onClick={() => update(drop.id, (d) => ({ ...d, pieces: d.pieces.filter((p) => projects.some((x) => x.id === p.projectId)) }))}>{t('dropPage.remove')} {missing.length === 1 ? t('dropPage.it') : t('dropPage.them')}</button>
              </p>
            )}
          </div>

          <aside className="dr-side" aria-label={t('dropPage.lineSheetDetails')}>
            <div className="dr-side-card">
              <h2>{t('dropPage.lineSheet')}</h2>
              <p className="dr-muted">{t('dropPage.lineSheetSub')}</p>
              <label className="dr-field"><span>{t('dropPage.season')}</span><Field value={drop.season ?? ''} placeholder={t('dropPage.seasonPlaceholder')} onCommit={(season) => set({ season: season || undefined })} /></label>
              <label className="dr-field"><span>{t('dropPage.launch')}</span><Field value={drop.launch ?? ''} placeholder={t('dropPage.launchPlaceholder')} onCommit={(launch) => set({ launch: launch || undefined })} /></label>
              <div className="dr-field"><span>{t('dropPage.currency')}</span><Seg size="sm" label={t('dropPage.currency')} value={drop.currency} onChange={(currency) => set({ currency })} options={[['EUR', '€ EUR'], ['GBP', '£ GBP'], ['USD', '$ USD']] as const} /></div>
              <label className="dr-field"><span>{t('dropPage.terms')}</span><Field multiline value={drop.terms ?? ''} placeholder={t('dropPage.termsPlaceholder')} onCommit={(terms) => set({ terms: terms || undefined })} /></label>
              {ready.length > 0 && unpriced > 0 && <p className="dr-hint">{unpriced === 1 ? t('dropPage.unpricedOne') : t('dropPage.unpricedMany', { count: unpriced })} {t('dropPage.unpricedTail')}</p>}
            </div>
            <button type="button" className="dr-delete" onClick={() => setDeleting(true)}><Trash2 size={13} /> {t('dropPage.deleteCollection')}</button>
          </aside>
        </div>
      </div>

      <Drawer open={adding} onOpenChange={setAdding} title={t('dropPage.addPieces')} sub={t('dropPage.drawerSub', { name: drop.name })}
        footer={<button type="button" className="bx-btn bx-btn-dark" disabled={!picked.length} onClick={() => { update(drop.id, (d) => ({ ...d, pieces: [...d.pieces, ...picked.map((projectId) => ({ projectId }))] })); setAdding(false); }}>{picked.length === 0 ? t('dropPage.addPieces') : picked.length === 1 ? t('dropPage.addOne') : t('dropPage.addMany', { count: picked.length })}</button>}>
        <PiecePicker projects={garments} picked={picked} exclude={drop.pieces.map((p) => p.projectId)} onToggle={(pid) => setPicked((prev) => (prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]))} />
      </Drawer>

      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t('dropPage.deleteTitle')} tone="danger" confirmLabel={t('dropPage.deleteCollection')}
        description={t('dropPage.deleteDesc', { name: drop.name })}
        onConfirm={() => { remove(drop.id); navigate('/projects'); }} />
    </div>
  );
}

function PieceCard({ drop, row, bg, first, last, onPrice, onMove, onRemove }: {
  drop: Drop; row: { piece: DropPiece; index: number; project: ProjectListItem }; bg: string; first: boolean; last: boolean;
  onPrice: (patch: Partial<DropPiece>) => void; onMove: (by: number) => void; onRemove: () => void;
}) {
  const { t } = useCerigaTranslation();
  const { piece, project, index } = row;
  const facts = pieceFacts(project);
  const href = builderPath(project.product_id, project.flow_type, project.id);
  const markup = piece.wholesaleCents && piece.retailCents ? piece.retailCents / piece.wholesaleCents : null;
  return (
    <article className="dr-piece">
      <Link to={href} className="pj-stage dr-stage" style={{ background: bg }} aria-label={t('projectsPage.openProjectAria', { name: project.name })}>
        <span className="dr-code">{styleCode(drop, index)}</span>
        <span className="pj-render" data-ls-thumb={project.id}><span className="pj-hq"><ProjectThumb project={project} /></span></span>
        <span className="pj-open" aria-hidden="true">{t('dropPage.open')} <ArrowRight size={12} /></span>
      </Link>
      <div className="dr-piece-info">
        <div className="dr-piece-top">
          <Link to={href} className="pj-name">{project.name}</Link>
          <PieceMenu first={first} last={last} onMove={onMove} onRemove={onRemove} name={project.name} />
        </div>
        <span className="dr-facts">{[facts.type, facts.fabric].filter(Boolean).join(' · ')}</span>
        <span className="dr-facts dr-cw">
          {facts.colourways.length ? facts.colourways.map((c) => <i key={c.name + c.hex} style={{ background: c.hex }} aria-hidden="true" />) : null}
          <span>{facts.colourways.length ? facts.colourways.length === 1 ? t('dropPage.colourwayOne', { count: facts.colourways.length }) : t('dropPage.colourwayMany', { count: facts.colourways.length }) : t('dropPage.noColour')}{facts.sizes ? ` · ${facts.sizes}` : ''}</span>
        </span>
        <div className="dr-prices">
          <Price label={t('dropPage.wholesale')} currency={drop.currency} cents={piece.wholesaleCents} onCommit={(wholesaleCents) => onPrice({ wholesaleCents })} />
          <Price label={t('dropPage.retail')} currency={drop.currency} cents={piece.retailCents} onCommit={(retailCents) => onPrice({ retailCents })} />
        </div>
        {markup && <span className="dr-markup">{t('dropPage.markup', { n: markup.toFixed(1) })}</span>}
      </div>
    </article>
  );
}

function PieceMenu({ first, last, onMove, onRemove, name }: { first: boolean; last: boolean; onMove: (by: number) => void; onRemove: () => void; name: string }) {
  const { t } = useCerigaTranslation();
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
      <button type="button" className="pj-more" aria-label={t('dropPage.actionsFor', { name })} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={15} /></button>
      {open && (
        <div className="cx-menu pj-menu" role="menu">
          {!first && <button type="button" role="menuitem" onClick={() => { setOpen(false); onMove(-1); }}><ChevronLeft size={13} />{t('dropPage.moveEarlier')}</button>}
          {!last && <button type="button" role="menuitem" onClick={() => { setOpen(false); onMove(1); }}><ChevronRight size={13} />{t('dropPage.moveLater')}</button>}
          <button type="button" role="menuitem" className="cx-danger" onClick={() => { setOpen(false); onRemove(); }}><X size={13} />{t('dropPage.removeFromCollection')}</button>
        </div>
      )}
    </div>
  );
}

function Price({ label, currency, cents, onCommit }: { label: string; currency: Drop['currency']; cents?: number; onCommit: (cents: number | undefined) => void }) {
  const { t } = useCerigaTranslation();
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
      <span className="dr-price-in"><em>{CURRENCY_SIGN[currency]}</em><input inputMode="decimal" placeholder="—" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} aria-label={t('dropPage.priceAria', { label })} /></span>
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
  const { t } = useCerigaTranslation();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { const v = text.trim(); if (v && v !== value) onChange(v); else setText(value); };
  return <input className="dr-title" value={text} aria-label={t('dropPage.collectionName')} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(value); (e.target as HTMLInputElement).blur(); } }} />;
}
