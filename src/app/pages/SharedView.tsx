import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { readShare, type SharePayload, type SharePiece } from '../lib/shares';
import '../../styles/share.css';

/** The page someone opens from a Ceriga link. Read-only, works signed out. */
export function SharedView() {
  const { token = '' } = useParams();
  const [state, setState] = useState<{ status: 'loading' } | { status: 'gone' } | { status: 'ready'; payload: SharePayload }>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    readShare(token)
      .then((r) => live && setState(r ? { status: 'ready', payload: r.payload } : { status: 'gone' }))
      .catch(() => live && setState({ status: 'gone' }));
    return () => { live = false; };
  }, [token]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    const before = document.title;
    document.title = [state.payload.title, state.payload.brand].filter(Boolean).join(' · ');
    return () => { document.title = before; };
  }, [state]);

  if (state.status === 'loading') return <div className="sv" aria-busy="true" />;
  if (state.status === 'gone') {
    return (
      <div className="sv"><div className="sv-empty"><div><strong>This link doesn’t open</strong><span>It may have been stopped by its owner, or the address is incomplete.</span></div></div></div>
    );
  }

  return <Shared payload={state.payload} />;
}

function Shared({ payload: p }: { payload: SharePayload }) {
  const [open, setOpen] = useState<number | null>(null);
  const single = p.kind === 'project' && p.pieces.length === 1;
  return (
    <div className="sv">
      <div className="sv-wrap">
        <div className="sv-top">
          {p.brand ? <span className="sv-brand">{p.brand}</span> : <a href="/" className="sv-logo">CERIGA<i>.</i></a>}
          <span className="sv-badge">{p.kind === 'drop' ? 'Shared collection' : 'Shared design'}</span>
        </div>
        {single ? (
          <Single piece={p.pieces[0]!} />
        ) : (
          <>
            <header className="sv-head">
              <h1 className="sv-title">{p.title}</h1>
              {p.meta.length > 0 && <div className="sv-meta">{p.meta.map((m) => <span key={m}>{m}</span>)}</div>}
            </header>
            <div className="sv-grid">{p.pieces.map((piece, i) => <Piece key={`${piece.code ?? ''}${i}`} piece={piece} index={i} onOpen={() => setOpen(i)} />)}</div>
            {open != null && <Viewer pieces={p.pieces} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
          </>
        )}
        {p.terms && <div className="sv-terms">{p.terms}</div>}
        {!single && CTA}
        <div className="sv-foot">Shared with <a href="/">Ceriga</a></div>
      </div>
    </div>
  );
}

/** A back that was saved with nothing on it (older links) is not offered. */
function useBack(piece: SharePiece) {
  const [back, setBack] = useState<string>();
  useEffect(() => {
    setBack(undefined);
    if (!piece.back) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 48;
      const ctx = c.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(img, 0, 0, 48, 48);
      if (live && ctx.getImageData(0, 0, 48, 48).data.some((v, i) => i % 4 === 3 && v > 8)) setBack(piece.back);
    };
    img.src = piece.back;
    return () => { live = false; };
  }, [piece.back]);
  return back;
}

function Views({ side, onSide }: { side: 'front' | 'back'; onSide: (side: 'front' | 'back') => void }) {
  return (
    <div className="sv-views" role="group" aria-label="View">
      {(['front', 'back'] as const).map((v) => <button key={v} type="button" aria-pressed={side === v} onClick={() => onSide(v)}>{v === 'front' ? 'Front' : 'Back'}</button>)}
    </div>
  );
}

/** One piece of a collection, full size: front and back, and its neighbours. The phone's back button closes it. */
function Viewer({ pieces, index, onIndex, onClose }: { pieces: SharePiece[]; index: number; onIndex: (index: number) => void; onClose: () => void }) {
  const piece = pieces[index]!;
  const [side, setSide] = useState<'front' | 'back'>('front');
  const back = useBack(piece);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  const go = (step: number) => { const next = index + step; if (next >= 0 && next < pieces.length) { setSide('front'); onIndex(next); } };
  const move = useRef(go); move.current = go;
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.history.pushState({ ...window.history.state, svViewer: true }, '');
    const popped = () => close.current();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') window.history.back();
      else if (event.key === 'ArrowLeft') move.current(-1);
      else if (event.key === 'ArrowRight') move.current(1);
      else if (event.key === 'Tab') {
        const stops = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      }
    };
    window.addEventListener('popstate', popped);
    window.addEventListener('keydown', key);
    box.current?.focus();
    return () => {
      document.body.style.overflow = scroll;
      window.removeEventListener('popstate', popped);
      window.removeEventListener('keydown', key);
      trigger?.focus?.({ preventScroll: true });
    };
  }, []);
  const src = side === 'back' && back ? back : piece.image;
  const facts = [piece.type, piece.fabric].filter(Boolean).join(' · ');
  return (
    <div ref={box} className="sv-full" role="dialog" aria-modal="true" aria-label={piece.name} tabIndex={-1}>
      <div className="sv-full-top">
        <div className="sv-full-name"><strong>{piece.name}</strong>{facts && <span>{facts}</span>}</div>
        <button type="button" className="sv-full-btn" aria-label="Close" onClick={() => window.history.back()}><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="sv-full-stage">{src && <img key={`${index}${side}`} src={src} alt={`${piece.name}, ${side}`} />}</div>
      <div className="sv-full-bar">
        <button type="button" className="sv-full-btn" aria-label="Previous piece" disabled={index === 0} onClick={() => go(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
        {back ? <Views side={side} onSide={setSide} /> : <span className="sv-full-count">{index + 1} of {pieces.length}</span>}
        <button type="button" className="sv-full-btn" aria-label="Next piece" disabled={index === pieces.length - 1} onClick={() => go(1)}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

/** One design: a large picture with Front / Back, and its details beside it. */
function Single({ piece }: { piece: SharePiece }) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const back = useBack(piece);
  const src = side === 'back' && back ? back : piece.image;
  const rows: [string, ReactNode][] = [];
  if (piece.fabric) rows.push(['Fabric', piece.fabric]);
  if (piece.colourways.length) rows.push([piece.colourways.length > 1 ? 'Colourways' : 'Colour', <span className="sv-cw">{piece.colourways.map((c) => <span key={c.name + c.hex}><i style={{ background: c.hex }} />{c.name}</span>)}</span>]);
  if (piece.sizes) rows.push(['Sizes', piece.sizes]);
  if (piece.retail) rows.push(['RRP', piece.retail]);
  return (
    <div className="sv-one">
      <div className="sv-gallery">
        <div className="sv-stage">{src && <img key={side} src={src} alt={`${piece.name}, ${side}`} />}</div>
        {back && <Views side={side} onSide={setSide} />}
      </div>
      <div className="sv-details">
        {piece.type && <span className="sv-kicker">{piece.type}</span>}
        <h1 className="sv-one-name">{piece.name}</h1>
        {rows.length > 0 && <dl className="sv-specs">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        {piece.note && <p className="sv-note">{piece.note}</p>}
        {CTA}
      </div>
    </div>
  );
}

const CTA = <aside className="sv-cta"><div><strong>Design your own garment</strong><span>Build it on Ceriga, see it as a real photo and get a factory-ready tech pack.</span></div><a href="/signup">Start designing</a></aside>;

function Piece({ piece, index, onOpen }: { piece: SharePiece; index: number; onOpen: () => void }) {
  const facts = [piece.type, piece.fabric].filter(Boolean).join(' · ');
  return (
    <article className="sv-piece" style={{ '--i': index } as CSSProperties}>
      <button type="button" className="sv-tile" aria-label={`Open ${piece.name}`} onClick={onOpen}>
        {piece.code && <span className="sv-code">{piece.code}</span>}
        {piece.image && <img src={piece.image} alt="" />}
      </button>
      <div className="sv-info">
        <span className="sv-name">{piece.name}</span>
        {facts && <span className="sv-facts">{facts}</span>}
        {piece.colourways.length > 0 && (
          <span className="sv-cw">{piece.colourways.map((c) => <span key={c.name + c.hex}><i style={{ background: c.hex }} />{c.name}</span>)}</span>
        )}
        {piece.sizes && <span className="sv-facts">Sizes {piece.sizes}</span>}
        {(piece.wholesale || piece.retail) && (
          <span className="sv-price">
            {piece.wholesale && <span><small>Wholesale</small>{piece.wholesale}</span>}
            {piece.retail && <span><small>RRP</small>{piece.retail}</span>}
          </span>
        )}
        {piece.note && <span className="sv-note">{piece.note}</span>}
      </div>
    </article>
  );
}
