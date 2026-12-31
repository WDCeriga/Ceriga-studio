import { Link, useSearchParams } from 'react-router';
import { ArrowRight, FileText, Image as ImageIcon, Package, PenLine, Shirt, Tag } from 'lucide-react';
import type { ReactNode } from 'react';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';
import { BASES } from '../components/create/GarmentBases';
import { getProductById } from '../data/products';
import stripeFleece from '../assets/home/stripe-fleece.webp';
import yellowJogger from '../assets/home/yellow-jogger.webp';
import coffeePhoto from '../assets/home/hoodie-coffee-photo.webp';
import coffeeMockup from '../assets/home/hoodie-coffee-mockup.webp';
import sandPhoto from '../assets/home/hoodie-sand-natural.webp';
import sandMockup from '../assets/home/hoodie-sand-mockup.webp';
import '../../styles/create.css';
import { StartBox } from '../components/CreateMenu';


/** A spec sheet being checked: what the tech pack path does. */
const PackArt = (
  <svg className="cr-art-svg" width="118" height="96" viewBox="0 0 118 96" aria-hidden="true">
    <rect x="22" y="6" width="62" height="84" rx="4" fill="#fff" stroke="rgba(31,31,29,.16)" />
    <rect x="30" y="15" width="26" height="4" rx="2" fill="#1f1f1d" />
    {[28, 40, 52, 64, 76].map((y, i) => (
      <g key={y}>
        <rect x="30" y={y} width="32" height="3" rx="1.5" fill="#dedcd5" />
        <circle cx="74" cy={y + 1.5} r="4" fill={i === 3 ? '#c81919' : '#1f1f1d'} />
        {i === 3 ? <path d={`M72.5 ${y}l3 3M75.5 ${y}l-3 3`} stroke="#fff" strokeWidth="1.1" /> : <path d={`M72 ${y + 1.6}l1.4 1.4 2.6-2.8`} stroke="#fff" strokeWidth="1.1" fill="none" />}
      </g>
    ))}
  </svg>
);

/** Your design turning into a tech pack flat. */
const DesignArt = (
  <span className="cr-art-pair">
    <img src={stripeFleece} alt="" className="cr-art-photo" style={{ height: 92 }} />
    <svg width="22" height="10" viewBox="0 0 30 12" aria-hidden="true"><path d="M1 6h24M20 1l5 5-5 5" fill="none" stroke="#1f1f1d" strokeWidth="1.4" /></svg>
    <span className="cr-art-svg cr-art-sketch tp-mini" aria-hidden="true"><span className="tp-mini-h"><b>CERIGA<em>.</em></b><i>Tech pack</i></span><span className="tp-mini-art"><GarmentFlatIcon type="Hoodie" /></span><span className="tp-mini-rows"><i /><i /><i /></span></span>
  </span>
);

const Arrow = <svg width="22" height="10" viewBox="0 0 30 12" aria-hidden="true"><path d="M1 6h24M20 1l5 5-5 5" fill="none" stroke="#1f1f1d" strokeWidth="1.4" /></svg>;

/** A real photo becoming an editable mockup of the same hoodie. */
const PhotoToMockupArt = (
  <span className="cr-art-pair cr-art-turn">
    <img src={coffeePhoto} alt="" className="cr-art-photo" data-kind="photo" />
    {Arrow}
    <img src={coffeeMockup} alt="" className="cr-art-photo" data-kind="mockup" />
  </span>
);

/** A mockup becoming a photo of the real hoodie. */
const MockupToRealArt = (
  <span className="cr-art-pair cr-art-turn">
    <img src={sandMockup} alt="" className="cr-art-photo" data-kind="mockup" />
    {Arrow}
    <img src={sandPhoto} alt="" className="cr-art-photo" data-kind="photo" />
  </span>
);

const LabelsArt = (
  <svg className="cr-art-svg" width="132" height="92" viewBox="0 0 132 92" aria-hidden="true">
    <rect x="18" y="26" width="58" height="34" rx="2" fill="#1f1f1d" />
    <text x="47" y="47" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="600" letterSpacing="2">CERIGA</text>
    <path d="M18 30h58M18 56h58" stroke="rgba(255,255,255,.25)" strokeDasharray="1.5 1.5" />
    <path d="M92 14v8" stroke="rgba(31,31,29,.35)" strokeWidth="1.2" />
    <rect x="82" y="22" width="30" height="50" rx="3" fill="#fff" stroke="rgba(31,31,29,.2)" />
    <circle cx="97" cy="29" r="2" fill="none" stroke="rgba(31,31,29,.35)" />
    <path d="M88 42h18M88 48h14M88 54h16" stroke="rgba(31,31,29,.3)" />
    <rect x="88" y="60" width="8" height="5" fill="#c81919" />
  </svg>
);

const PackagingArt = (
  <svg className="cr-art-svg" width="132" height="92" viewBox="0 0 132 92" aria-hidden="true">
    <path d="M20 38l46-16 46 16-46 16z" fill="#fff" stroke="rgba(31,31,29,.2)" />
    <path d="M20 38v30l46 18V54z" fill="#f4f3f0" stroke="rgba(31,31,29,.2)" />
    <path d="M112 38v30L66 86V54z" fill="#e9e7e1" stroke="rgba(31,31,29,.2)" />
    <path d="M36 32l46 16" stroke="#c81919" strokeWidth="4" />
    <rect x="84" y="56" width="20" height="10" rx="1.5" fill="#1f1f1d" transform="skewY(-19) translate(0 30)" />
  </svg>
);

type Filter = 'all' | 'garments' | 'techpacks' | 'designs' | 'artwork' | 'packaging' | 'labels';

const FILTERS: { id: Filter; label: string; icon?: ReactNode }[] = [
  { id: 'all', label: 'All' },
  { id: 'garments', label: 'Garments', icon: <Shirt size={14} /> },
  { id: 'techpacks', label: 'Tech packs', icon: <FileText size={14} /> },
  { id: 'designs', label: 'Designs', icon: <PenLine size={14} /> },
  { id: 'artwork', label: 'Artwork', icon: <ImageIcon size={14} /> },
  { id: 'packaging', label: 'Packaging', icon: <Package size={14} /> },
  { id: 'labels', label: 'Labels', icon: <Tag size={14} /> },
];

type Card = { to: string; filter: Filter; title: string; text: string; action: string; art: ReactNode; tone?: 'dark'; disc: 'white' | 'amber' | 'violet' | 'blue' | 'green' | 'red'; bg: string; phone?: boolean };

const FROM_WHAT_YOU_HAVE: Card[] = [
  { to: '/studio/tech-pack', filter: 'techpacks', disc: 'white', title: 'Upload a tech pack', text: 'We check every part and ask only for what is missing.', action: 'Upload', art: PackArt, tone: 'dark', bg: 'var(--cr-forest)', phone: true },
  { to: '/create/new/design', filter: 'designs', disc: 'amber', title: 'From a design', text: 'Already have a design? Upload it and get a tech pack you can edit.', action: 'Upload', art: DesignArt, bg: 'var(--cx-tile-sand)', phone: true },
  { to: '/create/new/photo', filter: 'designs', disc: 'violet', title: 'Photo to mockup', text: 'Turn a photo of a garment into a mockup you can edit.', action: 'Upload', art: PhotoToMockupArt, bg: 'var(--cx-tile-cloud)' },
  { to: '/create/real-view', filter: 'designs', disc: 'blue', title: 'Mockup to Real view', text: 'Turn a mockup you have, or one you made here, into a photo of the real garment.', action: 'Upload', art: MockupToRealArt, bg: 'var(--cx-tile-putty)' },
];

const BRAND: Card[] = [
  { to: '/create/new/artwork', filter: 'artwork', disc: 'violet', title: 'Artwork Studio', text: 'Prints, graphics, patches and type.', action: 'Open', art: <img src={yellowJogger} alt="" className="cr-art-photo cr-art-tilt" />, bg: 'var(--cx-tile-cloud)' },
  { to: '/create/new/labels', filter: 'labels', disc: 'amber', title: 'Labels', text: 'Neck and care labels, patches and hang tags.', action: 'Create', art: LabelsArt, bg: 'var(--cx-tile-putty)' },
  { to: '/create/new/packaging', filter: 'packaging', disc: 'green', title: 'Packaging', text: 'Mailers, boxes, tissue and tags.', action: 'Create', art: PackagingArt, bg: 'var(--cx-tile-sage)' },
];

function StartCard({ card }: { card: Card }) {
  return (
    <Link to={card.to} className={card.phone ? 'cr-card' : 'cr-card cx-desk-only'} data-tone={card.tone} style={{ background: card.bg }}>
      <span className="cr-card-body">
        <span className="cr-card-title"><i className="cx-disc" data-tone={card.disc} aria-hidden="true">{FILTERS.find(f => f.id === card.filter)?.icon}</i>{card.title}</span>
        <span className="cr-card-text">{card.text}</span>
        <span className="cr-card-btn">{card.action} <ArrowRight size={13} aria-hidden="true" /></span>
      </span>
      <span className="cr-card-art" aria-hidden="true">{card.art}</span>
    </Link>
  );
}

/** Create: every way to start. Editors open through a short "name your project" step. */
export function Studio() {
  const [params, setParams] = useSearchParams();
  const filter = (FILTERS.some((f) => f.id === params.get('show')) ? params.get('show') : 'all') as Filter;
  const shows = (f: Filter) => filter === 'all' || filter === f;
  const have = FROM_WHAT_YOU_HAVE.filter((c) => shows(c.filter));
  const brand = BRAND.filter((c) => shows(c.filter));
  const pick = (id: Filter) => setParams(id === 'all' ? {} : { show: id }, { replace: true, preventScrollReset: true });

  return (
    <div className="cx-page cr">
      <div className="cr-wrap">
        <header className="cr-head">
          <h1 className="cx-title">Create</h1>
          <p className="cx-sub">Start a garment, bring what you already have, or make the pieces that carry your brand.</p>
          <StartBox variant="page" />
          <p className="cx-phone-only cx-phone-note">Garment, artwork and packaging design open on iPad or computer. On your phone you can upload a tech pack or turn a design into one.</p>
        </header>

        <div className="cr-chips cx-desk-only" role="toolbar" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className="cr-chip" aria-pressed={filter === f.id} onClick={() => pick(f.id)}>
              {f.icon && <span aria-hidden="true">{f.icon}</span>}{f.label}
            </button>
          ))}
        </div>

        {shows('garments') && (
          <section aria-labelledby="cr-garment" className="cx-desk-only">
            <div className="cr-sec">
              <div><h2 id="cr-garment">Design a garment</h2><p className="cr-sec-sub">Build a new garment from a base and make it your own.</p></div>
              <Link to="/create/garment" className="cr-more">All garments <ArrowRight size={13} aria-hidden="true" /></Link>
            </div>
            <div className="cr-tiles">
              {BASES.map((base) => {
                const product = getProductById(base.id);
                return (
                  <Link key={base.id} to={`/create/new/garment?base=${base.id}`} className="cr-tile" style={{ background: base.bg }} aria-label={`New ${base.name.toLowerCase()}`}>
                    <img src={base.img} alt="" style={{ height: base.h * 1.2 }} />
                    <span className="cr-tile-foot">
                      <span><b>{base.name}</b>{product && <small>From {product.moq} units · {product.leadTime.replace('-', '–')}</small>}</span>
                      <span className="cr-tile-go" aria-hidden="true"><ArrowRight size={14} /></span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {have.length > 0 && (
          <section aria-labelledby="cr-have">
            <div className="cr-sec"><div><h2 id="cr-have">Start from what you have</h2><p className="cr-sec-sub">Bring a tech pack, sketch or photo and turn it into a garment.</p></div></div>
            <div className="cr-cards" data-n={have.length}>{have.map((card) => <StartCard key={card.to} card={card} />)}</div>
          </section>
        )}

        {brand.length > 0 && (
          <section aria-labelledby="cr-brand" className="cx-desk-only">
            <div className="cr-sec"><div><h2 id="cr-brand">Brand pieces</h2><p className="cr-sec-sub">The artwork, labels and packaging that go with your garments.</p></div></div>
            <div className="cr-cards" data-n={brand.length}>{brand.map((card) => <StartCard key={card.to} card={card} />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
