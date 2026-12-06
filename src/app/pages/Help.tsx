import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, ChevronDown, MessageCircle, Package, PenTool, Rocket, Search, Settings2 } from 'lucide-react';
import { SUPPORT_FAQS, type SupportFaq } from '../data/supportChatFaq';
import { GUIDES, type Guide } from '../data/resources';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';
import { GuideDrawer, openChat } from '../components/learn/GuideDrawer';
import '../../styles/learn.css';

const CATEGORIES: { id: string; title: string; text: string; icon: typeof Rocket; faq: SupportFaq['topic']; guides: Guide['category'][] }[] = [
  { id: 'start', title: 'Get started', text: 'Your first project, from idea to quote.', icon: Rocket, faq: 'Getting started', guides: ['Getting started'] },
  { id: 'builders', title: 'Using the Builders', text: 'Garments, artwork, labels and packaging.', icon: PenTool, faq: 'Projects', guides: ['Builders', 'Branding'] },
  { id: 'orders', title: 'Orders & production', text: 'Quotes, payment, samples and delivery.', icon: Package, faq: 'Orders and payment', guides: ['Production'] },
  { id: 'account', title: 'Account & settings', text: 'Profile, units, addresses and billing.', icon: Settings2, faq: 'Account', guides: [] },
];

/** Help: search, four ways in, the questions people ask most, and a person when that is not enough. */
export default function Help() {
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
            <h1 className="cx-title">How can we help?</h1>
            <p className="cx-sub">Answers about designing, ordering and your account.</p>
            <label className="hp-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Search help</span>
              <input type="search" placeholder="Search for answers" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          <div className="hp-hero-art" aria-hidden="true">
            <span><GarmentFlatIcon type="Hoodie" /></span>
            <span><GarmentFlatIcon type="T-Shirt" /></span>
            <span className="hp-hero-tag"><b>Main label</b><i /><i /></span>
          </div>
        </section>

        <div className="hp-cats">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="hp-cat" aria-pressed={cat?.id === c.id} onClick={() => setTopic(cat?.id === c.id ? null : c.id)}>
              <span className="hp-cat-ic"><c.icon size={17} /></span>
              <b>{c.title}</b>
              <span>{c.text}</span>
            </button>
          ))}
        </div>

        <div className="hp-main">
          <section aria-labelledby="hp-faq">
            <div className="ln-sec-head">
              <h2 id="hp-faq">{cat ? cat.title : q ? 'Results' : 'Popular questions'}</h2>
              {cat && <button type="button" className="ln-link" onClick={() => setTopic(null)}>Show all</button>}
            </div>
            {faqs.length === 0 && guides.length === 0 ? (
              <div className="ln-empty"><strong>No answer for “{query.trim()}”</strong><span>Ask us in the chat and the team will help.</span><button type="button" className="cx-btn cx-btn-dark cx-btn-sm" onClick={openChat}>Chat with us</button></div>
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
                <div className="ln-sec-head ln-sec-gap"><h2>Guides</h2><Link to="/resources" className="ln-link">All resources <ArrowRight size={13} /></Link></div>
                <div className="hp-guides">
                  {guides.slice(0, 4).map((g) => <button key={g.id} type="button" className="hp-guide" onClick={() => setGuide(g)}><b>{g.title}</b><span>{g.summary}</span></button>)}
                </div>
              </>
            )}
          </section>

          <aside className="hp-chat">
            <span className="hp-chat-ic"><MessageCircle size={18} /></span>
            <b>Still need help?</b>
            <p>Chat with the Ceriga team. Quick answers come straight away, and a person follows up on anything about your orders.</p>
            <button type="button" className="cx-btn cx-btn-dark" onClick={openChat}>Chat with us</button>
            <span className="hp-chat-note">Usually replies in a few minutes</span>
          </aside>
        </div>
      </div>
      <GuideDrawer guide={guide} onClose={() => setGuide(null)} />
    </div>
  );
}
