import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { useCerigaTranslation } from '../../i18n/i18n';
import { AiBudgetPanel } from '../../components/superadmin/AiBudgetPanel';
import { WorkflowHealth } from '../../components/superadmin/WorkflowHealth';
import { CurrencyReviewQueue } from '../../components/superadmin/CurrencyReviewQueue';
import { NotificationsSection, ProfileSection, SecuritySection, timezones } from './settings/YouSections';
import { CompanySection, IntegrationsSection, MatchingSection, PlansSection, RatingSection } from './settings/CerigaSections';
import { AuditSection, PrivacySection, eventLabel } from './settings/RecordsSections';
import { MessagesSection } from './settings/MessagesSection';
import { SaveProvider, ss } from './settings/parts';
import './superadmin-settings.css';

/** Superadmin Settings (Figma "redesigned pages" → Settings · SA 01–10).
 *  One pattern everywhere: settings menu on the left, grouped cards, changes save automatically with an "All changes saved" confirmation. */
export const sections = ['profile', 'security', 'notifications', 'company', 'plans', 'matching', 'rating', 'messages', 'integrations', 'audit', 'privacy'] as const;
export type Section = (typeof sections)[number];
const groups: { id: string; items: Section[] }[] = [
  { id: 'you', items: ['profile', 'security', 'notifications'] },
  { id: 'ceriga', items: ['company', 'plans', 'matching', 'rating', 'messages', 'integrations'] },
  { id: 'records', items: ['audit', 'privacy'] },
];
const isNew: Partial<Record<Section, boolean>> = { plans: true, matching: true, messages: true };
/** Links saved before the redesign keep working. */
const renamed: Record<string, Section> = { workspace: 'company', operations: 'matching' };

export { timezones, eventLabel, ProfileSection, SecuritySection, NotificationsSection, CompanySection, PlansSection, MatchingSection, RatingSection, IntegrationsSection, AuditSection, PrivacySection };

export function SuperAdminSettings() {
  useCerigaTranslation();
  const [params, setParams] = useSearchParams();
  const requested = params.get('section') ?? '';
  const section: Section = (sections as readonly string[]).includes(requested) ? requested as Section : renamed[requested] ?? 'profile';
  const go = (next: Section) => { setParams(next === 'profile' ? {} : { section: next }); window.scrollTo?.({ top: 0 }); };
  return <SaveProvider>
    <div className="sa-page ss-page">
      <div className="ss-layout">
        <nav className="ss-nav" aria-label={ss('menu')}>
          <p className="ss-nav-title">{ss('settings')}</p>
          {groups.map(group => <div key={group.id} className="ss-nav-group">
            <p className="ss-nav-heading">{ss('group_' + group.id)}</p>
            {group.items.map(id => <button key={id} type="button" className="ss-nav-link" aria-current={section === id ? 'page' : undefined} onClick={() => go(id)}>
              {ss('nav_' + id)}{isNew[id] && <span className="ss-new">{ss('new')}</span>}
            </button>)}
          </div>)}
          <Link className="ss-nav-out" to="/superadmin/workers">{ss('teamRoles')}<ArrowUpRight size={12} aria-hidden /></Link>
        </nav>
        <div className="ss-main">
          {section === 'profile' ? <ProfileSection />
            : section === 'security' ? <SecuritySection />
            : section === 'notifications' ? <NotificationsSection />
            : section === 'company' ? <><CompanySection /><CurrencyHistory /></>
            : section === 'plans' ? <><PlansSection /><div className="ss-ops"><AiBudgetPanel /></div></>
            : section === 'matching' ? <><MatchingSection go={go} /><div className="ss-ops"><WorkflowHealth /></div></>
            : section === 'rating' ? <RatingSection />
            : section === 'messages' ? <MessagesSection />
            : section === 'integrations' ? <IntegrationsSection />
            : section === 'audit' ? <AuditSection />
            : <PrivacySection />}
        </div>
      </div>
    </div>
  </SaveProvider>;
}

/** Currency review history loads only when opened. */
function CurrencyHistory() {
  const [open, setOpen] = useState(false);
  return <details className="ss-card ss-history" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{ss('currencyHistory')}</summary><p className="ss-help">{ss('currencyHistoryHelp')}</p>{open && <CurrencyReviewQueue />}
  </details>;
}
