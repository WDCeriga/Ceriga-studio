import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { GarmentBases } from '../components/create/GarmentBases';
import checkAnorak from '../assets/home/check-anorak.webp';
import stripeFleece from '../assets/home/stripe-fleece.webp';
import yellowJogger from '../assets/home/yellow-jogger.webp';
import '../../styles/create.css';

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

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

/** A sketch turning into a finished garment. */
const DesignArt = (
  <span className="cr-art-pair">
    <svg className="cr-art-svg" width="64" height="76" viewBox="0 0 90 100" aria-hidden="true">
      <rect x="2" y="2" width="86" height="96" rx="5" fill="#fff" stroke="rgba(31,31,29,.14)" />
      <g {...stroke} stroke="#55554f"><path d="M45 13c-9 0-13 8-12 16M45 13c9 0 13 8 12 16" /><path d="M33 29l-12 8-6 36 9 2 5-22v32h32V53l5 22 9-2-6-36-12-8" /><path d="M45 29v56" /></g>
      <path d="M40 34l-3 8M50 34l3 8" stroke="#c81919" strokeWidth="1.3" />
    </svg>
    <svg width="22" height="10" viewBox="0 0 30 12" aria-hidden="true"><path d="M1 6h24M20 1l5 5-5 5" fill="none" stroke="#1f1f1d" strokeWidth="1.4" /></svg>
    <img src={stripeFleece} alt="" className="cr-art-photo" style={{ height: 92 }} />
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

type Path = { to: string; title: string; text: string; steps?: string[]; art: ReactNode; bg: string };

const FROM_WHAT_YOU_HAVE: Path[] = [
  { to: '/studio/tech-pack', title: 'Upload a tech pack', text: 'We check every part and ask only for what is missing.', steps: ['Upload', 'Check', 'Fill gaps', 'Quote'], art: PackArt, bg: 'var(--cx-tile-stone)' },
  { to: '/builder/sh-001?import=design&builder=redesign', title: 'From a design', text: 'A sketch, mockup or photo becomes an editable garment.', steps: ['Upload', 'We read it', 'Confirm', 'Quote'], art: DesignArt, bg: 'var(--cx-tile-sand)' },
  { to: '/builder/sh-001?import=photo&builder=redesign', title: 'Photo to mockup', text: 'Turn a photo of a garment into a mockup you can edit.', art: <img src={checkAnorak} alt="" className="cr-art-photo" style={{ height: 104 }} />, bg: 'var(--cx-tile-cloud)' },
];

const BRAND: Path[] = [
  { to: '/artwork', title: 'Artwork Studio', text: 'Prints, patches, type and patterns for your garments.', art: <img src={yellowJogger} alt="" className="cr-art-photo cr-art-tilt" style={{ height: 118 }} />, bg: 'var(--cx-tile-cloud)' },
  { to: '/labels', title: 'Labels', text: 'Neck, care and size labels, and hang tags, for any garment.', art: LabelsArt, bg: 'var(--cx-tile-putty)' },
  { to: '/packaging', title: 'Packaging', text: 'Mailers, polybags and boxes.', art: PackagingArt, bg: 'var(--cx-tile-sage)' },
];

function PathCard({ path }: { path: Path }) {
  return (
    <Link to={path.to} className={path.to.includes('import=photo') ? 'cr-path cx-desk-only' : 'cr-path'}>
      <span className="cr-path-art" style={{ background: path.bg }} aria-hidden="true">{path.art}</span>
      <span className="cr-path-body">
        <span className="cr-path-title">{path.title}<ArrowRight size={14} aria-hidden="true" /></span>
        <span className="cr-path-text">{path.text}</span>
        {path.steps && <span className="cr-path-steps">{path.steps.join(' · ')}</span>}
      </span>
    </Link>
  );
}

/** Create: every way to start, for people who want to see the options (the New project menu is the shortcut). */
export function Studio() {
  return (
    <div className="cx-page cr">
      <div className="cr-wrap">
        <header className="cr-head">
          <h1 className="cx-title">Create</h1>
          <p className="cx-sub">Start a garment, bring what you already have, or make the pieces that carry your brand.</p>
          <p className="cx-phone-only cx-phone-note">Garment, artwork and packaging design open on iPad or computer. On your phone you can upload a tech pack or turn a design into one.</p>
        </header>

        <section aria-labelledby="cr-garment" className="cx-desk-only">
          <div className="cr-sec"><h2 id="cr-garment">Design a garment</h2><Link to="/create/garment" className="cr-more">All garments</Link></div>
          <GarmentBases size="compact" />
        </section>

        <section aria-labelledby="cr-have">
          <div className="cr-sec"><h2 id="cr-have">Start from what you have</h2></div>
          <div className="cr-paths" data-n="3">{FROM_WHAT_YOU_HAVE.map((path) => <PathCard key={path.to} path={path} />)}</div>
          <Link to="/studio/manufacturer" className="cr-row">
            <span><b>Reorder with a tech pack</b><span>Quantities and dates for a pack you already have</span></span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>

        <section aria-labelledby="cr-brand" className="cx-desk-only">
          <div className="cr-sec"><h2 id="cr-brand">Brand pieces</h2></div>
          <div className="cr-paths" data-n="3">{BRAND.map((path) => <PathCard key={path.to} path={path} />)}</div>
        </section>
      </div>
    </div>
  );
}
