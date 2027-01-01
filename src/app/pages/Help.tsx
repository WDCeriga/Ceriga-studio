import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, ChevronDown, MessageCircle, Package, PenTool, Rocket, Search, Settings2 } from 'lucide-react';
import { SUPPORT_FAQS, type SupportFaq } from '../data/supportChatFaq';
import { GUIDES, type Guide } from '../data/resources';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';
import { GuideDrawer, openChat } from '../components/learn/GuideDrawer';
import '../../styles/learn.css';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

const CATEGORIES: { id: string; titleKey: TranslationKey; textKey: TranslationKey; icon: typeof Rocket; faq: SupportFaq['topic']; guides: Guide['category'][] }[] = [
  { id: 'start', titleKey: 'helpPage.catStart', textKey: 'helpPage.catStartText', icon: Rocket, faq: 'Getting started', guides: ['Getting started'] },
  { id: 'builders', titleKey: 'helpPage.catBuilders', textKey: 'helpPage.catBuildersText', icon: PenTool, faq: 'Projects', guides: ['Builders', 'Branding'] },
  { id: 'orders', titleKey: 'helpPage.catOrders', textKey: 'helpPage.catOrdersText', icon: Package, faq: 'Orders and payment', guides: ['Production'] },
  { id: 'account', titleKey: 'helpPage.catAccount', textKey: 'helpPage.catAccountText', icon: Settings2, faq: 'Account', guides: [] },
];

/** Help: search, four ways in, the questions people ask most, and a person when that is not enough. */
export default function Help() {
  const { t } = useCerigaTranslation();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [guide, setGuide] = useState<Guide | null>(null);
  const cat = CATEGORIES.find((c) => c.id === params.get('topic')) ?? null;
  const q = query.trim().toLowerCase();

  const faqs = useMemo(() => SUPPORT_FAQS.filter((f) => (!cat || f.topic === cat.faq) && (!q || `${f.question} ${f.answer}`.toLowerCase().includes(q))), [cat, q]);
  const guides = useMemo(() => GUIDES.filter((g) => (!cat || cat.guides.includes(g.category)) && (!q || `${g.title} ${g.summary} ${g.steps.join(' ')}`.toLowerCase().includes(q))), [cat, q]);
  const setTopic = (id: string | null) => setParams((prev) => { const n = new URLSearchParams(prev); if (id) n.set('topic', id); else n.delete('topic'); return n; }, { replace: true });

  return (
    <div className="cx-page ln">
      <div className="ln-wrap">
        <section className="hp-hero">
          <div className="hp-hero-text">
            <h1 className="cx-title">{t('helpPage.title')}</h1>
            <p className="cx-sub">{t('helpPage.sub')}</p>
            <label className="hp-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">{t('helpPage.searchHelp')}</span>
              <input type="search" placeholder={t('helpPage.searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          <div className="hp-hero-art" aria-hidden="true">
            <span><GarmentFlatIcon type="Hoodie" /></span>
            <span><GarmentFlatIcon type="T-Shirt" /></span>
            <span className="hp-hero-tag"><b>{t('helpPage.mainLabel')}</b><i /><i /></span>
          </div>
        </section>

        <div className="hp-cats">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="hp-cat" aria-pressed={cat?.id === c.id} onClick={() => setTopic(cat?.id === c.id ? null : c.id)}>
              <span className="hp-cat-ic"><c.icon size={17} /></span>
              <b>{t(c.titleKey)}</b>
              <span>{t(c.textKey)}</span>
            </button>
          ))}
        </div>

        <div className="hp-main">
          <section aria-labelledby="hp-faq">
            <div className="ln-sec-head">
              <h2 id="hp-faq">{cat ? t(cat.titleKey) : q ? t('helpPage.results') : t('helpPage.popularQuestions')}</h2>
              {cat && <button type="button" className="ln-link" onClick={() => setTopic(null)}>{t('helpPage.showAll')}</button>}
            </div>
            {faqs.length === 0 && guides.length === 0 ? (
              <div className="ln-empty"><strong>{t('helpPage.noAnswer', { query: query.trim() })}</strong><span>{t('helpPage.noAnswerBody')}</span><button type="button" className="cx-btn cx-btn-dark cx-btn-sm" onClick={openChat}>{t('helpPage.chatWithUs')}</button></div>
            ) : (
              <div className="hp-faqs">
                {faqs.map((f) => (
                  <details key={f.id} className="hp-faq" open={Boolean(q) || undefined}>
                    <summary>{f.question}<ChevronDown size={15} aria-hidden="true" /></summary>
                    <div className="hp-faq-a">
                      <p>{f.answer}</p>
                      {f.link && (f.link.to === '/support'
                        ? <button type="button" className="ln-link" onClick={openChat}>{f.link.label} <ArrowRight size={13} /></button>
                        : <Link to={f.link.to} className="ln-link">{f.link.label} <ArrowRight size={13} /></Link>)}
                    </div>
                  </details>
                ))}
              </div>
            )}
            {guides.length > 0 && (
              <>
                <div className="ln-sec-head ln-sec-gap"><h2>{t('helpPage.guides')}</h2><Link to="/resources" className="ln-link">{t('helpPage.allResources')} <ArrowRight size={13} /></Link></div>
                <div className="hp-guides">
                  {guides.slice(0, 4).map((g) => <button key={g.id} type="button" className="hp-guide" onClick={() => setGuide(g)}><b>{g.title}</b><span>{g.summary}</span></button>)}
                </div>
              </>
            )}
          </section>

          <aside className="hp-chat">
            <span className="hp-chat-ic"><MessageCircle size={18} /></span>
            <b>{t('helpPage.stillNeedHelp')}</b>
            <p>{t('helpPage.stillNeedHelpBody')}</p>
            <button type="button" className="cx-btn cx-btn-dark" onClick={openChat}>{t('helpPage.chatWithUs')}</button>
            <span className="hp-chat-note">{t('helpPage.replyNote')}</span>
          </aside>
        </div>
      </div>
      <GuideDrawer guide={guide} onClose={() => setGuide(null)} />
    </div>
  );
}
