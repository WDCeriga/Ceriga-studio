import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, BookOpen, Clock, FileUp, Lightbulb, Package, Palette, Shirt, Sparkles } from 'lucide-react';
import { GUIDES, GUIDE_CATEGORIES, LEARNING_PATHS, readTime, type Guide, type GuideCategory } from '../data/resources';
import { GuideDrawer, openChat } from '../components/learn/GuideDrawer';
import '../../styles/learn.css';

const QUICK_LINKS = [
  { label: 'Design a garment', to: '/create/new/garment', icon: Shirt },
  { label: 'Upload a tech pack', to: '/studio/tech-pack', icon: FileUp },
  { label: 'Brand Kit', to: '/brand', icon: Palette },
  { label: 'Orders', to: '/orders', icon: Package },
];

/** Resources: written guides and learning paths. Every guide ends at the place you do the thing. */
export default function Resources() {
  const [params, setParams] = useSearchParams();
  const cat = GUIDE_CATEGORIES.find((c) => c === params.get('c')) ?? null;
  // ?guide=<id> opens that guide straight away (used by "Learn more" links in the Builders).
  const [open, setOpen] = useState<Guide | null>(() => GUIDES.find((g) => g.id === params.get('guide')) ?? null);
  const featured = GUIDES.find((g) => g.id === 'getting-started')!;
  const list = useMemo(() => GUIDES.filter((g) => !cat || g.category === cat), [cat]);
  const setCat = (c: GuideCategory | null) => setParams((prev) => { const n = new URLSearchParams(prev); if (c) n.set('c', c); else n.delete('c'); return n; }, { replace: true });
  const byId = new Map(GUIDES.map((g) => [g.id, g]));

  return (
    <div className="cx-page ln">
      <div className="ln-wrap">
        <header className="ln-head">
          <div>
            <h1 className="cx-title">Resources</h1>
            <p className="cx-sub">Short guides to design, brand and produce with Ceriga.</p>
          </div>
        </header>

        <div className="ln-chips" role="tablist" aria-label="Topic">
          <button type="button" role="tab" aria-selected={!cat} onClick={() => setCat(null)}>All</button>
          {GUIDE_CATEGORIES.map((c) => <button key={c} type="button" role="tab" aria-selected={cat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>

        {!cat && (
          <div className="rs-top">
            <button type="button" className="rs-feature" onClick={() => setOpen(featured)}>
              <span className="rs-feature-art" aria-hidden="true"><span><Sparkles size={18} /></span><i /><i /><i /></span>
              <span className="rs-feature-text">
                <span className="rs-kicker">Start here</span>
                <b>{featured.title}</b>
                <span>{featured.summary}</span>
                <span className="rs-meta"><Clock size={12} /> {readTime(featured)} min read · {featured.steps.length} steps</span>
              </span>
            </button>
            <div className="rs-quick">
              <h2>Quick links</h2>
              {QUICK_LINKS.map((l) => <Link key={l.to} to={l.to} className="rs-quick-row"><span><l.icon size={15} /></span>{l.label}<ArrowRight size={14} /></Link>)}
            </div>
          </div>
        )}

        {!cat && (
          <section aria-labelledby="rs-paths">
            <div className="ln-sec-head"><h2 id="rs-paths">Learning paths</h2></div>
            <div className="rs-paths">
              {LEARNING_PATHS.map((p) => (
                <article key={p.id} className="rs-path">
                  <b>{p.title}</b><p>{p.text}</p>
                  <ol>{p.guides.map((id, i) => { const g = byId.get(id); return g && <li key={id}><button type="button" onClick={() => setOpen(g)}><span>{i + 1}</span>{g.title}</button></li>; })}</ol>
                  <small>{p.guides.length} guides · {p.guides.reduce((n, id) => n + (byId.get(id) ? readTime(byId.get(id)!) : 0), 0)} min</small>
                </article>
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="rs-guides">
          <div className="ln-sec-head ln-sec-gap"><h2 id="rs-guides">{cat ?? 'Popular guides'}</h2></div>
          <div className="rs-guides">
            {list.map((g) => (
              <button key={g.id} type="button" className="rs-guide" onClick={() => setOpen(g)}>
                <span className="rs-guide-ic" aria-hidden="true">{g.category === 'Tips' ? <Lightbulb size={16} /> : <BookOpen size={16} />}</span>
                <span className="rs-guide-text"><b>{g.title}</b><span>{g.summary}</span></span>
                <span className="rs-guide-meta">{g.category}<i>{readTime(g)} min</i></span>
              </button>
            ))}
          </div>
        </section>

        <section className="rs-request">
          <div><b>Can’t find what you need?</b><p>Tell us what you’d like a guide on and we’ll write it.</p></div>
          <button type="button" className="cx-btn cx-btn-line" onClick={openChat}>Request a guide</button>
        </section>
      </div>
      <GuideDrawer guide={open} onClose={() => setOpen(null)} />
    </div>
  );
}
