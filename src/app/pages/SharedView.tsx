import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useParams } from 'react-router';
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

  const p = state.payload;
  const single = p.kind === 'project' && p.pieces.length === 1;
  return (
    <div className="sv">
      <div className="sv-wrap">
        <div className="sv-top">
          {p.brand ? <span className="sv-brand">{p.brand}</span> : <a href="/" className="sv-logo">CERIGA<i>.</i></a>}
          <span className="sv-badge">{p.kind === 'drop' ? 'Collection' : 'Design'}</span>
        </div>
        {single ? (
          <div className="sv-single"><Piece piece={p.pieces[0]!} index={0} large cta={CTA} /></div>
        ) : (
          <>
            <header className="sv-head">
              <h1 className="sv-title">{p.title}</h1>
              {p.meta.length > 0 && <div className="sv-meta">{p.meta.map((m) => <span key={m}>{m}</span>)}</div>}
            </header>
            <div className="sv-grid">{p.pieces.map((piece, i) => <Piece key={`${piece.code ?? ''}${i}`} piece={piece} index={i} />)}</div>
          </>
        )}
        {p.terms && <div className="sv-terms">{p.terms}</div>}
        {!single && CTA}
        <div className="sv-foot">Shared with <a href="/">Ceriga</a></div>
      </div>
    </div>
  );
}

const CTA = <aside className="sv-cta"><div><strong>Design your own garment</strong><span>Build it on Ceriga, see it as a real photo and get a factory-ready tech pack.</span></div><a href="/signup">Start designing</a></aside>;

function Piece({ piece, index, large, cta }: { piece: SharePiece; index: number; large?: boolean; cta?: ReactNode }) {
  const facts = [piece.type, piece.fabric].filter(Boolean).join(' · ');
  return (
    <article className="sv-piece" style={{ '--i': index } as CSSProperties}>
      <div className="sv-tile">
        {piece.code && <span className="sv-code">{piece.code}</span>}
        {piece.image && <img src={piece.image} alt={piece.name} />}
      </div>
      <div className="sv-info">
        {large ? <h1 className="sv-name">{piece.name}</h1> : <span className="sv-name">{piece.name}</span>}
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
        {cta}
      </div>
    </article>
  );
}
