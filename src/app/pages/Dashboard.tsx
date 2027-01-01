import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, FileText, Image as ImageIcon, Package, PenLine } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useProjects } from '../hooks/useProjects';
import { useUserOrdersState, type UserOrder } from '../data/userOrders';
import { builderPath } from '../lib/projectFlow';
import { formatRelativeTime, type ProjectListItem } from '../lib/projectsDb';
import { euro, garmentLabel, orderNextStep, orderStage, projectSource, units } from '../lib/appOverview';
import { ProjectThumb, projectTypeLabel } from '../components/studio/ProjectThumb';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';
import { BrandCard } from '../components/studio/BrandCard';
import { SECTIONS, builderSection, projectColour } from '../lib/builderSections';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';
import '../../styles/home.css';

import greenJogger from '../assets/home/green-jogger.webp';
import checkAnorak from '../assets/home/check-anorak.webp';
import stripeFleece from '../assets/home/stripe-fleece.webp';
import yellowJogger from '../assets/home/yellow-jogger.webp';
import presetHoodie from '../assets/home/hoodie-green.webp';
import presetTee from '../assets/home/tee-white.webp';
import presetJogger from '../assets/home/jogger-sand.webp';
import presetTank from '../assets/home/tank-ink.webp';
import smHoodie from '../assets/home/hoodie-ink-sm.webp';
import smSweat from '../assets/home/hoodie-sand-sm.webp';
import smTee from '../assets/home/tee-ink-sm.webp';
import smJogger from '../assets/home/jogger-ink-sm.webp';

const REDESIGN = 'builder=redesign';

/** Builder renders shown at one shared scale: heights follow each garment's real length. */
const PRESETS = [
  { id: 'hd-001', name: 'Hoodie', img: presetHoodie, h: 98 },
  { id: 'ts-001', name: 'T-shirt', img: presetTee, h: 90 },
  { id: 'tr-001', name: 'Joggers', img: presetJogger, h: 108 },
  { id: 'tk-001', name: 'Tank top', img: presetTank, h: 84 },
];

const ORDER_THUMB: Record<string, string> = { hoodie: smHoodie, sweatshirt: smSweat, 't-shirt': smTee, tshirt: smTee, trousers: smJogger, tank: presetTank };
const TRACK = ['Sample', 'Approved', 'Production', 'Quality', 'Shipping'] as const;
const STAGE_BG = ['var(--hm-putty)', 'var(--hm-cloud)', 'var(--hm-sand)'];

/** Types the dashboard greeting out once per visit. The full text holds the space, so nothing below moves. */
const TYPED_KEY = 'ceriga:greeting-typed';
function useTyped(text: string, speed: number, start: number, enabled: boolean) {
  const [n, setN] = useState(enabled ? 0 : text.length);
  const begin = useRef(Date.now() + start);
  useEffect(() => {
    if (!enabled) { setN(text.length); return; }
    // Timed against the clock, not counted per tick: if loading the page holds the timers up,
    // the greeting catches up as soon as it can instead of pausing where it was.
    const at: number[] = [];
    let t = 0;
    for (let i = 0; i < text.length; i += 1) { t += speed + (i > 0 && /[,.]/.test(text[i - 1]) ? speed * 4 : 0); at.push(t); }
    let timer = 0;
    const tick = () => {
      const elapsed = Date.now() - begin.current;
      let i = 0;
      while (i < at.length && at[i] <= elapsed) i += 1;
      setN(i);
      if (i < at.length) timer = window.setTimeout(tick, Math.max(16, at[i] - elapsed));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [text, speed, enabled]);
  return Math.min(n, text.length);
}
function Typed({ text, n, caret }: { text: string; n: number; caret: boolean }) {
  return (
    <span className="hm-tw" aria-label={text}>
      <span className="hm-tw-ghost" aria-hidden="true">{text}</span>
      <span className="hm-tw-live" aria-hidden="true">{text.slice(0, n)}{caret && <i className="hm-tw-caret" />}</span>
    </span>
  );
}
function TypedGreeting({ title, line }: { title: string; line: string }) {
  const [animate] = useState(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || sessionStorage.getItem(TYPED_KEY)) return false;
      sessionStorage.setItem(TYPED_KEY, '1');
      return true;
    } catch { return false; }
  });
  const a = useTyped(title, 70, 350, animate);
  const titleDone = a >= title.length;
  const b = useTyped(line, 28, 350 + title.length * 70 + 650, animate);
  return (
    <div>
      <h1><Typed text={title} n={a} caret={animate && !titleDone} /></h1>
      <p><Typed text={line} n={b} caret={animate && titleDone && b < line.length} /></p>
    </div>
  );
}

function greetingKey(): TranslationKey {
  const h = new Date().getHours();
  return h < 12 ? 'dashboard.goodMorning' : h < 18 ? 'dashboard.goodAfternoon' : 'dashboard.goodEvening';
}

function OrderThumb({ order, bg }: { order: UserOrder; bg: string }) {
  const src = ORDER_THUMB[order.garmentType.toLowerCase()];
  return (
    <span className="hm-th" style={{ background: bg }}>
      {src ? <img src={src} alt="" /> : <GarmentFlatIcon type={order.garmentType} />}
    </span>
  );
}

const colourOf = projectColour;

function Segs({ pct, n = 7 }: { pct: number; n?: number }) {
  const on = Math.round((pct / 100) * n);
  return <span className="hm-segs" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} data-on={i < on} />)}</span>;
}

/** First visit: one clear way in — pick a base garment and open it in the Builder. */
const BASE_BG = ['var(--hm-sage)', 'var(--hm-putty)', 'var(--hm-sand)', '#f7f6f3'];
function StartFromBase() {
  const { t, label } = useCerigaTranslation();
  return (
    <section className="hm-hero cx-desk-only" aria-labelledby="hm-hero">
      <div className="hm-hero-copy">
        <span className="hm-eyebrow">{label('Get started')}</span>
        <h2 id="hm-hero">{t('dashboard.startFromBase')}</h2>
        <p>{t('dashboard.startFromBaseBody')}</p>
        <Link to="/create/garment" className="cx-btn cx-btn-dark">{t('dashboard.browseAllGarments')} <ArrowRight size={14} /></Link>
      </div>
      <div className="hm-hero-tiles">
        {PRESETS.map((p, i) => (
          <Link key={p.id} to={`/create/new/garment?base=${p.id}`} className="hm-tile" style={{ background: BASE_BG[i] }} aria-label={t('dashboard.startDesigning', { name: label(p.name) })}>
            <img src={p.img} alt="" style={{ height: `${p.h * 1.12}px` }} />
            <span>{label(p.name)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function Dashboard() {
  const { t, label } = useCerigaTranslation();
  const { user } = useAuth();
  const { orders, ready: ordersReady } = useUserOrdersState();
  const { projects, loading } = useProjects();

  const { needs, making } = useMemo(() => ({
    needs: orders.filter((o) => o.status === 'priced' || o.status === 'awaiting_payment'),
    making: orders.filter((o) => { const s = orderStage(o); return s === 'Production' || s === 'Shipping'; }),
  }), [orders]);

  const sorted = useMemo(() => [...projects].sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [projects]);
  const featured = sorted.find((p) => p.progress < 100 && p.flow_type === 'techpack') ?? sorted.find((p) => p.progress < 100) ?? null;
  const recent = sorted.filter((p) => p !== featured).slice(0, 3);
  const isNew = !loading && ordersReady && projects.length === 0 && orders.length === 0;
  const firstName = user?.name?.split(' ')[0];

  const priced = needs.filter((o) => o.status === 'priced').length;
  const summary = [
    priced > 0 && t('dashboard.quotesReady', { count: priced }),
    needs.some((o) => o.status === 'awaiting_payment') && t('dashboard.paymentIsDue'),
    making.length > 0 && t('dashboard.inProductionCount', { count: making.length }),
  ].filter(Boolean) as string[];


  return (
    <div className="cx-page hm">
      <div className="hm-wrap">
        <header className="hm-welcome">
          <TypedGreeting
            title={`${t(greetingKey())}${firstName ? `, ${firstName}` : ''}`}
            line={isNew ? t('dashboard.welcomeLine') : summary.length ? `${summary.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : t('dashboard.allUpToDate')}
          />
          <BrandCard />
        </header>

        {!loading && !featured && <StartFromBase />}

        <div className="hm-row1" data-single={needs.length === 0} hidden={!loading && !featured && needs.length === 0}>
            {loading && (
              <div className="hm-skel" aria-busy="true" aria-label={t('dashboard.loadingYourProjects')}><i /><span><i /><i /><i /></span></div>
            )}
            {!loading && featured && (
              <article className="hm-feature">
                <Link to={builderPath(featured.product_id, featured.flow_type, featured.id)} className="hm-stage" aria-label={t('dashboard.openProject', { name: featured.name })}>
                  <span className="hm-render"><span className="hm-hq"><ProjectThumb project={featured} /></span></span>
                  <span className="hm-stage-go" aria-hidden="true">{t('dashboard.openInBuilder')} <ArrowRight size={12} /></span>
                </Link>
                <div className="hm-info">
                  <div className="hm-head">
                    <div style={{ minWidth: 0 }}>
                      <span className="hm-eyebrow">{t('dashboard.pickUpWhere')} · {formatRelativeTime(featured.updated_at)}</span>
                      <h3>{featured.name}</h3>
                      <p className="hm-kind">{colourOf(featured) && <span className="hm-sw" style={{ background: colourOf(featured)! }} />}{projectTypeLabel(featured)} · {projectSource(featured)}</p>
                    </div>
                  </div>
                  <div className="hm-dock">
                    <div className="hm-now">
                      {builderSection(featured) ? <>
                        <b>{label(builderSection(featured)!.title)} <span>· {t('dashboard.stepOf', { step: builderSection(featured)!.n, total: SECTIONS.length })}</span></b>
                        <Segs pct={(builderSection(featured)!.n / SECTIONS.length) * 100} />
                      </> : <b>{label('In progress')}</b>}
                    </div>
                    <Link to={builderPath(featured.product_id, featured.flow_type, featured.id)} className="cx-btn cx-btn-dark">{t('dashboard.continueDesigning')}</Link>
                  </div>
                </div>
              </article>
            )}

            {needs.length > 0 && (
              <section className="hm-attn" aria-labelledby="hm-attn">
                <div className="hm-sec"><h2 id="hm-attn">{label('Needs your attention')}</h2><span className="hm-cnt">{needs.length}</span><Link to="/orders" className="hm-more">{label('All orders')}</Link></div>
                <div className="hm-acts">
                  {needs.map((order, i) => {
                    const next = orderNextStep(order)!;
                    const pay = order.status === 'awaiting_payment';
                    return (
                      <div key={order.id} className="hm-act">
                        <OrderThumb order={order} bg={STAGE_BG[i % STAGE_BG.length]} />
                        <span style={{ minWidth: 0 }}>
                          <b>{order.productName}</b>
                          <span className="hm-l">{pay ? t('dashboard.paymentDue') : order.priceOptions?.length ? t('dashboard.quotesReady', { count: order.priceOptions.length }) : t('dashboard.newQuoteReady')}</span>
                        </span>
                        <Link to={next.href} className="cx-btn cx-btn-sm cx-btn-line hm-act-btn" data-urgent={pay || undefined}>
                          {pay && order.total != null ? t('dashboard.payAmount', { amount: euro(order.total) }) : pay ? label('Pay') : label('Review')}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
        </div>

        <section aria-labelledby="hm-create">
          <div className="hm-sec"><h2 id="hm-create">{t('dashboard.createSomethingNew')}</h2></div>
          <p className="cx-phone-only cx-phone-note">{t('dashboard.phoneNote')}</p>
          <div className="hm-create">
              <Link to="/create/new/garment" className="hm-cc hm-garment cx-desk-only">
                <span className="hm-copy">
                  <span className="hm-t">{label('Garment design')}</span>
                  <span className="hm-d">{t('dashboard.garmentDesignDesc')}</span>
                </span>
                <span className="hm-tools" aria-hidden="true">
                  <span><i>⌗</i>{t('dashboard.fitMeasurements')}</span><span><i>◐</i>{t('dashboard.fabricColour')}</span><span><i>✕</i>{t('dashboard.stitchingTrims')}</span>
                </span>
                <span className="hm-go cx-btn cx-btn-sm cx-btn-line">{label('Start designing')} <ArrowRight size={13} /></span>
                <span className="hm-art" aria-hidden="true">
                  <img className="hm-photo hm-lift hm-jog" src={greenJogger} alt="" />
                  <span className="hm-callout">{t('dashboard.contrastPiping')}<span className="ln" /><i /></span>
                  <span className="hm-measure"><span className="ln" /><span className="v">{t('dashboard.outseam', { cm: '104' })}</span><span className="ln" /></span>
                </span>
              </Link>

            <Link to="/studio/tech-pack" className="hm-cc" style={{ background: 'var(--hm-putty)' }}>
              <span className="hm-copy"><span className="hm-t"><i className="cx-disc" aria-hidden="true"><FileText /></i>{label('Tech pack')}</span><span className="hm-d">{t('dashboard.techPackDesc')}</span></span>
              <span className="hm-go cx-btn cx-btn-sm cx-btn-line">{label('Upload')} <ArrowRight size={13} /></span>
              <span className="hm-art" aria-hidden="true">
                <span className="hm-spec hm-lift">
                  <span className="hd"><b>CERIGA<em>.</em></b><span>{t('dashboard.specAnorak')}</span></span>
                  <span className="bd">
                    <span className="fl"><GarmentFlatIcon type="Anorak" /></span>
                    <table><tbody>
                      {[['A', 'Chest', '62'], ['B', 'Length', '70'], ['C', 'Sleeve', '64'], ['D', 'Hood', '36']].map(([k, l, v]) => <tr key={k}><td><span className="p">{k}</span>{label(l)}</td><td>{v}</td></tr>)}
                    </tbody></table>
                  </span>
                </span>
                <img className="hm-photo hm-lift hm-anorak" src={checkAnorak} alt="" />
              </span>
            </Link>

            <Link to="/create/new/design" className="hm-cc" style={{ background: 'var(--hm-sand)' }}>
              <span className="hm-copy"><span className="hm-t"><i className="cx-disc" aria-hidden="true"><PenLine /></i>{label('From a design')}</span><span className="hm-d">{t('dashboard.fromDesignDesc')}</span></span>
              <span className="hm-go cx-btn cx-btn-sm cx-btn-line">{label('Upload')} <ArrowRight size={13} /></span>
              <span className="hm-art" aria-hidden="true">
                <span className="hm-lift hm-sketch tp-mini"><span className="tp-mini-h"><b>CERIGA<em>.</em></b><i>{label('Tech pack')}</i></span><span className="tp-mini-art"><GarmentFlatIcon type="Hoodie" /></span><span className="tp-mini-rows"><i /><i /><i /></span></span>
                <svg className="hm-arrow" viewBox="0 0 30 12"><path d="M1 6h24M20 1l5 5-5 5" fill="none" stroke="#171717" strokeWidth="1.4" /></svg>
                <img className="hm-photo hm-lift hm-fleece" src={stripeFleece} alt="" />
              </span>
            </Link>

            <Link to="/create/new/artwork" className="hm-cc cx-desk-only" style={{ background: 'var(--hm-cloud)' }}>
              <span className="hm-copy"><span className="hm-t"><i className="cx-disc" aria-hidden="true"><ImageIcon /></i>{label('Artwork Studio')}</span><span className="hm-d">{t('dashboard.artworkDesc')}</span></span>
              <span className="hm-go cx-btn cx-btn-sm cx-btn-line">{label('Open')} <ArrowRight size={13} /></span>
              <span className="hm-art" aria-hidden="true">
                <img className="hm-photo hm-lift hm-yj" src={yellowJogger} alt="" />
                <span className="hm-select hm-lift" aria-hidden="true"><i /><i /><i /><i /><span>{t('dashboard.patchSize')}</span></span>
              </span>
            </Link>

            <Link to="/create/new/packaging" className="hm-cc cx-desk-only" style={{ background: 'var(--hm-sage)' }}>
              <span className="hm-copy"><span className="hm-t"><i className="cx-disc" aria-hidden="true"><Package /></i>{label('Packaging')}</span><span className="hm-d">{t('dashboard.packagingDesc')}</span></span>
              <span className="hm-go cx-btn cx-btn-sm cx-btn-line">{t('dashboard.design')} <ArrowRight size={13} /></span>
              <span className="hm-art" aria-hidden="true">
                <svg className="hm-lift hm-pack" viewBox="0 0 200 130">
                  <ellipse cx="96" cy="124" rx="84" ry="5" fill="rgba(0,0,0,.08)" />
                  <path d="M14 70l60-24 60 24v44l-60 12-60-12z" fill="#f6f3ec" stroke="#cfc9bc" /><path d="M14 70l60 18 60-18" fill="none" stroke="#e1ddd4" /><path d="M74 88v38" stroke="#e1ddd4" />
                  <path d="M24 66c18 8 70 10 100 0l-8-10c-26 6-62 6-86 0z" fill="#f4f0e8" />
                  <path d="M44 58l60 22" stroke="#C81919" strokeWidth="6" />
                  <rect x="118" y="64" width="72" height="54" rx="3" fill="#171717" />
                  <text x="154" y="95" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="800" fontFamily="'Barlow Condensed', Inter, sans-serif" letterSpacing=".5">CERIGA<tspan fill="#C81919">.</tspan></text>
                  <g transform="rotate(14 160 30)"><rect x="150" y="6" width="28" height="44" rx="3" fill="#fff" stroke="#dcd8cf" /><circle cx="164" cy="13" r="2.4" fill="none" stroke="#bdb6aa" /><rect x="155" y="24" width="18" height="3" fill="#171717" /><rect x="155" y="31" width="12" height="2" fill="#cfc8bc" /></g>
                  <path d="M163 10C152-4 128 0 126 16" fill="none" stroke="#bdb6aa" />
                </svg>
              </span>
            </Link>
          </div>
        </section>

        {(loading || recent.length > 0 || making.length > 0) && (
          <div className="hm-row3" data-single={!loading && (recent.length === 0 || making.length === 0)}>
            {loading && (
              <section aria-busy="true" aria-label={t('dashboard.loadingProjects')}>
                <div className="hm-sec"><span className="hm-skel-line" /></div>
                <div className="hm-recent">{[0, 1, 2].map((i) => <span key={i} className="hm-skel-card" />)}</div>
              </section>
            )}
            {!loading && recent.length > 0 && (
              <section aria-labelledby="hm-recent">
                <div className="hm-sec"><h2 id="hm-recent">{t('dashboard.continueCreating')}</h2><Link to="/projects" className="hm-more">{label('All projects')}</Link></div>
                <div className="hm-recent">
                  {recent.map((p, i) => {
                    const done = p.progress >= 100;
                    const colour = colourOf(p);
                    const section = builderSection(p);
                    return (
                      <Link key={p.id} to={builderPath(p.product_id, p.flow_type, p.id)} className="hm-pc">
                        <span className="hm-ph" style={{ background: STAGE_BG[i % STAGE_BG.length] }}>
                          <span className="hm-status" data-tone={done ? 'ink' : undefined}><i />{done ? label('Finished') : projectSource(p) === 'Builder' ? label('Draft') : projectSource(p)}</span>
                          <span className="hm-hov">{label('Open')}</span>
                          <span className="hm-render"><span className="hm-hq"><ProjectThumb project={p} /></span></span>
                        </span>
                        <span className="hm-meta">
                          <b>{p.name}</b>
                          <span className="hm-ln">
                            {colour && <span className="hm-sw" style={{ background: colour }} />}
                            {done ? projectTypeLabel(p) : section ? label(section.title) : projectTypeLabel(p)}
                            <span className="hm-stg">{done || !section ? formatRelativeTime(p.updated_at) : `${section.n}/${SECTIONS.length}`}</span>
                          </span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {making.length > 0 && (
              <section aria-labelledby="hm-mfg">
                <div className="hm-sec"><h2 id="hm-mfg">{label('Manufacturing')}</h2><span className="hm-cnt">{t('dashboard.activeCount', { count: making.length })}</span><Link to="/orders" className="hm-more">{label('All orders')}</Link></div>
                <div className="hm-mfg" data-wide={recent.length === 0}>
                  {making.slice(0, 3).map((order, i) => {
                    const shipping = orderStage(order) === 'Shipping';
                    const at = shipping ? 4 : 2;
                    const qty = units(order);
                    return (
                      <Link key={order.id} to={`/orders/${order.id}`} className="hm-mo">
                        <span className="hm-r">
                          <OrderThumb order={order} bg={STAGE_BG[(i + 1) % STAGE_BG.length]} />
                          <span style={{ minWidth: 0 }}><b>{order.productName}</b><span className="hm-sub">{qty ? t('dashboard.unitsCount', { count: qty }) : garmentLabel(order.garmentType)}</span></span>
                          <span className="hm-when">{order.statusLabel}{shipping && order.tracking ? <small>{label('Tracking added')}</small> : null}</span>
                        </span>
                        <span className="hm-track" aria-hidden="true">{TRACK.map((t, k) => <i key={t} data-s={k < at ? 'on' : k === at ? 'now' : undefined} />)}</span>
                        {i === 0 && <span className="hm-tl" aria-hidden="true">{TRACK.map((t, k) => <span key={t} data-on={k <= at}>{label(t)}</span>)}</span>}
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
