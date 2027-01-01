import { BackButton } from '../components/ui/BackButton';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { GarmentBases } from '../components/create/GarmentBases';
import greenJogger from '../assets/home/green-jogger.webp';
import checkAnorak from '../assets/home/check-anorak.webp';
import stripeFleece from '../assets/home/stripe-fleece.webp';
import yellowJogger from '../assets/home/yellow-jogger.webp';
import '../../styles/create.css';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

/** Real garments from Ceriga production: inspiration, kept apart from the configurable bases. */
const MADE: { img: string; labelKey: TranslationKey; bg: string }[] = [
  { img: greenJogger, labelKey: 'catalogPage.made1', bg: '#e9ebe6' },
  { img: checkAnorak, labelKey: 'catalogPage.made2', bg: 'var(--cx-tile-putty)' },
  { img: stripeFleece, labelKey: 'catalogPage.made3', bg: 'var(--cx-tile-sand)' },
  { img: yellowJogger, labelKey: 'catalogPage.made4', bg: 'var(--cx-tile-cloud)' },
];

/** Garment design: the Builder's bases, then examples of what has been made from them. */
export function Catalog() {
  const { t } = useCerigaTranslation();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const builderFlow = (location.state as { builderFlow?: string } | null)?.builderFlow;
  const techpackSpec = searchParams.get('flow') === 'techpack-spec' || builderFlow === 'techpack-spec';

  return (
    <div className="cx-page cr">
      <div className="cr-wrap">
        <header className="cr-head">
          <BackButton to="/create" className="cr-back">{t('catalogPage.create')}</BackButton>
          <h1 className="cx-title">{t('catalogPage.title')}</h1>
          <p className="cx-sub">{t('catalogPage.sub')}</p>
          <p className="cx-phone-only cx-phone-note">{t('catalogPage.phoneNote')} <Link to="/studio/design-tech-pack">{t('catalogPage.turnInto')}</Link> {t('catalogPage.onPhone')}</p>
        </header>

        <GarmentBases size="large" techpackSpec={techpackSpec} />

        <section aria-labelledby="cr-made" className="cr-made">
          <div className="cr-sec">
            <h2 id="cr-made">{t('catalogPage.made')}</h2>
            <span className="cr-sec-note">{t('catalogPage.madeNote')}</span>
          </div>
          <div className="cr-made-row">
            {MADE.map((item) => (
              <figure key={item.labelKey} className="cr-made-item">
                <span className="cr-made-photo" style={{ background: item.bg }}><img src={item.img} alt={t(item.labelKey)} loading="lazy" decoding="async" /></span>
                <figcaption>{t(item.labelKey)}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <Link to="/studio/design-tech-pack" className="cr-row">
          <span><b>{t('catalogPage.elseTitle')}</b><span>{t('catalogPage.elseBody')}</span></span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
