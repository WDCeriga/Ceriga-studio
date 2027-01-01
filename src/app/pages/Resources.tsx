import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, BookOpen, Clock, FileUp, Lightbulb, Package, Palette, Shirt, Sparkles } from 'lucide-react';
import { GUIDES, GUIDE_CATEGORIES, LEARNING_PATHS, readTime, type Guide, type GuideCategory } from '../data/resources';
import { GuideDrawer, openChat } from '../components/learn/GuideDrawer';
import '../../styles/learn.css';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

const QUICK_LINKS: { labelKey: TranslationKey; to: string; icon: typeof Shirt }[] = [
  { labelKey: 'resourcesPage.designGarment', to: '/create/new/garment', icon: Shirt },
  { labelKey: 'resourcesPage.uploadTechPack', to: '/studio/tech-pack', icon: FileUp },
  { labelKey: 'resourcesPage.brandKit', to: '/brand', icon: Palette },
  { labelKey: 'resourcesPage.orders', to: '/orders', icon: Package },
];

/** Resources: written guides and learning paths. Every guide ends at the place you do the thing. */
export default function Resources() {
  const { t } = useCerigaTranslation();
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
            <h1 className="cx-title">{t('resourcesPage.title')}</h1>
            <p className="cx-sub">{t('resourcesPage.sub')}</p>
          </div>
        </header>

        <div className="ln-chips" role="tablist" aria-label={t('resourcesPage.topic')}>
          <button type="button" role="tab" aria-selected={!cat} onClick={() => setCat(null)}>{t('resourcesPage.all')}</button>
          {GUIDE_CATEGORIES.map((c) => <button key={c} type="button" role="tab" aria-selected={cat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>

        {!cat && (
          <div className="rs-top">
            <button type="button" className="rs-feature" onClick={() => setOpen(featured)}>
              <span className="rs-feature-art" aria-hidden="true"><span><Sparkles size={18} /></span><i /><i /><i /></span>
              <span className="rs-feature-text">
                <span className="rs-kicker">{t('resourcesPage.startHere')}</span>
                <b>{featured.title}</b>
                <span>{featured.summary}</span>
                <span className="rs-meta"><Clock size={12} /> {t('resourcesPage.minRead', { min: readTime(featured) })} · {t('resourcesPage.steps', { count: featured.steps.length })}</span>
              </span>
            </button>
            <div className="rs-quick">
              <h2>{t('resourcesPage.quickLinks')}</h2>
              {QUICK_LINKS.map((l) => <Link key={l.to} to={l.to} className="rs-quick-row"><span><l.icon size={15} /></span>{t(l.labelKey)}<ArrowRight size={14} /></Link>)}
            </div>
          </div>
        )}

        {!cat && (
          <section aria-labelledby="rs-paths">
            <div className="ln-sec-head"><h2 id="rs-paths">{t('resourcesPage.learningPaths')}</h2></div>
            <div className="rs-paths">
              {LEARNING_PATHS.map((p) => (
                <article key={p.id} className="rs-path">
                  <b>{p.title}</b><p>{p.text}</p>
                  <ol>{p.guides.map((id, i) => { const g = byId.get(id); return g && <li key={id}><button type="button" onClick={() => setOpen(g)}><span>{i + 1}</span>{g.title}</button></li>; })}</ol>
                  <small>{t('resourcesPage.guidesCount', { count: p.guides.length })} · {t('resourcesPage.minCount', { count: p.guides.reduce((n, id) => n + (byId.get(id) ? readTime(byId.get(id)!) : 0), 0) })}</small>
                </article>
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="rs-guides">
          <div className="ln-sec-head ln-sec-gap"><h2 id="rs-guides">{cat ?? t('resourcesPage.popularGuides')}</h2></div>
          <div className="rs-guides">
            {list.map((g) => (
              <button key={g.id} type="button" className="rs-guide" onClick={() => setOpen(g)}>
                <span className="rs-guide-ic" aria-hidden="true">{g.category === 'Tips' ? <Lightbulb size={16} /> : <BookOpen size={16} />}</span>
                <span className="rs-guide-text"><b>{g.title}</b><span>{g.summary}</span></span>
                <span className="rs-guide-meta">{g.category}<i>{t('resourcesPage.minCount', { count: readTime(g) })}</i></span>
              </button>
            ))}
          </div>
        </section>

        <section className="rs-request">
          <div><b>{t('resourcesPage.requestTitle')}</b><p>{t('resourcesPage.requestBody')}</p></div>
          <button type="button" className="cx-btn cx-btn-line" onClick={openChat}>{t('resourcesPage.requestGuide')}</button>
        </section>
      </div>
      <GuideDrawer guide={open} onClose={() => setOpen(null)} />
    </div>
  );
}
