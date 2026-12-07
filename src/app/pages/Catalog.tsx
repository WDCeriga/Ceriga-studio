import { Link, useLocation, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { GarmentBases } from '../components/create/GarmentBases';
import greenJogger from '../assets/home/green-jogger.webp';
import checkAnorak from '../assets/home/check-anorak.webp';
import stripeFleece from '../assets/home/stripe-fleece.webp';
import yellowJogger from '../assets/home/yellow-jogger.webp';
import '../../styles/create.css';

/** Real garments from Ceriga production: inspiration, kept apart from the configurable bases. */
const MADE = [
  { img: greenJogger, label: 'Joggers with contrast piping', bg: '#e9ebe6' },
  { img: checkAnorak, label: 'Check anorak', bg: 'var(--cx-tile-stone)' },
  { img: stripeFleece, label: 'Striped fleece', bg: 'var(--cx-tile-sand)' },
  { img: yellowJogger, label: 'Distressed joggers', bg: 'var(--cx-tile-cloud)' },
];

/** Garment design: the Builder's bases, then examples of what has been made from them. */
export function Catalog() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const builderFlow = (location.state as { builderFlow?: string } | null)?.builderFlow;
  const techpackSpec = searchParams.get('flow') === 'techpack-spec' || builderFlow === 'techpack-spec';

  return (
    <div className="cx-page cr">
      <div className="cr-wrap">
        <header className="cr-head">
          <Link to="/create" className="cr-crumb"><ArrowLeft size={13} aria-hidden="true" /> Create</Link>
          <h1 className="cx-title">Garment design</h1>
          <p className="cx-sub">Choose a starting garment. You set the fit, fabric, details and artwork in the Builder.</p>
          <p className="cx-phone-only cx-phone-note">The Builder opens on iPad or computer. Have a design already? <Link to="/builder/sh-001?import=design&builder=redesign">Turn it into a tech pack</Link> on your phone.</p>
        </header>

        <GarmentBases size="large" techpackSpec={techpackSpec} />

        <section aria-labelledby="cr-made" className="cr-made">
          <div className="cr-sec">
            <h2 id="cr-made">Made by Ceriga</h2>
            <span className="cr-sec-note">Examples from production, for inspiration</span>
          </div>
          <div className="cr-made-row">
            {MADE.map((item) => (
              <figure key={item.label} className="cr-made-item">
                <span className="cr-made-photo" style={{ background: item.bg }}><img src={item.img} alt={item.label} loading="lazy" decoding="async" /></span>
                <figcaption>{item.label}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <Link to="/builder/sh-001?import=design&builder=redesign" className="cr-row">
          <span><b>Have something else in mind?</b><span>Upload a sketch or photo and we build the garment from it</span></span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
