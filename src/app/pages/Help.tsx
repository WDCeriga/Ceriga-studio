import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, MessageCircle, Search } from 'lucide-react';
import { SUPPORT_FAQS, type SupportFaq } from '../data/supportChatFaq';
import '../../styles/orders.css';
import '../../styles/projects.css';
import '../../styles/help.css';

const TOPICS: SupportFaq['topic'][] = ['Getting started', 'Projects', 'Orders and payment', 'Account'];

/** Help: short answers grouped by topic, and a way to reach the team. */
export default function Help() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () => SUPPORT_FAQS.filter((f) => !q || `${f.question} ${f.answer}`.toLowerCase().includes(q)),
    [q],
  );
  const openChat = () => window.dispatchEvent(new Event('ceriga:open-chat'));

  return (
    <div className="cx-page ol hp">
      <div className="ol-wrap hp-wrap">
        <header className="ol-head">
          <div>
            <h1 className="cx-title">Help</h1>
            <p className="cx-sub">Quick answers, or ask the Ceriga team.</p>
          </div>
          <label className="cx-search ol-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search help</span>
            <input type="search" placeholder="Search help" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </header>

        {shown.length === 0 ? (
          <div className="pj-empty">
            <strong>No answer for “{query.trim()}”</strong>
            <span>Ask us in the chat and the team will help.</span>
            <button type="button" className="cx-btn cx-btn-dark cx-btn-sm" onClick={openChat}>Chat with us</button>
          </div>
        ) : (
          TOPICS.map((topic) => {
            const items = shown.filter((f) => f.topic === topic);
            if (!items.length) return null;
            return (
              <section key={topic} className="hp-topic" aria-label={topic}>
                <h2>{topic}</h2>
                <div className="hp-list">
                  {items.map((faq) => (
                    <details key={faq.id} className="hp-item" open={Boolean(q)}>
                      <summary>{faq.question}</summary>
                      <div className="hp-answer">
                        <p>{faq.answer}</p>
                        {faq.link && (
                          faq.link.to === '/support'
                            ? <button type="button" className="hp-link" onClick={openChat}>{faq.link.label} <ArrowRight size={13} aria-hidden="true" /></button>
                            : <Link to={faq.link.to} className="hp-link">{faq.link.label} <ArrowRight size={13} aria-hidden="true" /></Link>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            );
          })
        )}

        <section className="hp-contact" aria-label="Contact">
          <span className="hp-contact-icon" aria-hidden="true"><MessageCircle size={16} /></span>
          <span className="hp-contact-text">
            <b>Still stuck?</b>
            <span>Write to us. Quick answers come straight away, and the team follows up on anything about your orders.</span>
          </span>
          <button type="button" className="cx-btn cx-btn-dark cx-btn-sm" onClick={openChat}>Chat with us</button>
          <Link to="/support" className="cx-btn cx-btn-line cx-btn-sm">Open full page</Link>
        </section>
      </div>
    </div>
  );
}
