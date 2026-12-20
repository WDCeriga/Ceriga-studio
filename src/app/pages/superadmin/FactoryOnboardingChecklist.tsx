import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState } from 'react';
import { ChevronDown, ClipboardList } from 'lucide-react';
import { getSupabase } from '../../lib/supabaseClient';
import { CONTACT_EVENTS, factorySetup, SETUP_GROUPS } from '../../data/factorySetup';

type Checklist = {
  setup_complete: boolean;
  verification_status: 'not_submitted' | 'pending_review' | 'changes_required' | 'verified';
  verified?: boolean;
  setup?: unknown;
  capabilities?: Record<string, string>;
  members?: { id: string; name: string }[];
  requests?: { id: string; kind: 'call' | 'help' | 'video_tour'; language?: string | null; preferredAt?: string | null; message?: string | null; status: 'open' | 'in_progress' | 'done' | 'cancelled' }[];
};

/** What a factory has answered during setup, for the Ceriga team looking after it. */
export function FactoryOnboardingChecklist({ manufacturerId }: { manufacturerId: string }) {
  const { t, label } = useCerigaTranslation();
  const say = (key: string, values?: Record<string, unknown>) => String(t(('factorySetup.' + key) as never, values as never));
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await getSupabase().rpc('factory_onboarding_checklist', { p_manufacturer: manufacturerId });
        if (error) throw new Error(error.message);
        if (!data) throw new Error('No matching factory account was found.');
        if (active) { setChecklist(data); setError(''); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : cerigaTranslate('interface.text_eea4fb33efd38283'));
      }
    }
    void load();
    window.addEventListener('ceriga-manufacturer-data-updated', load);
    return () => { active = false; window.removeEventListener('ceriga-manufacturer-data-updated', load); };
  }, [manufacturerId, attempt]);

  const setup = factorySetup({ factorySetup: checklist?.setup } as never);
  const asks = Object.entries(checklist?.capabilities ?? {}).filter(([, answer]) => answer === 'ask').map(([name]) => name);
  const open = (checklist?.requests ?? []).filter(request => request.status === 'open' || request.status === 'in_progress');
  const who = (value: string | undefined) => !value || value === 'main' ? say('mainContact') : checklist?.members?.find(member => member.id === value)?.name ?? say('mainContact');
  const contacts = CONTACT_EVENTS.filter(([key]) => setup.values['contact_' + key]);
  const verification = checklist?.verified ? 'verified' : checklist?.verification_status ?? 'not_submitted';

  return (
    <details className="md-onboarding-checklist">
      <summary>
        <ClipboardList size={16} aria-hidden />
        <span>{cerigaTranslate('interface.text_0e469680e675b11f')}</span>
        <ChevronDown size={14} className="md-onboarding-chevron" aria-hidden />
      </summary>
      <div className="md-onboarding-content">
        {error ? (
          <div role="alert">
            <p>{cerigaTranslate('interface.text_80be3c3dab2d590b')}{' '}{cerigaTranslateLabel(error)}</p>
            <button type="button" onClick={() => { setError(''); setChecklist(null); setAttempt(value => value + 1); }}>{cerigaTranslate('interface.text_942087cc2d41e013')}</button>
          </div>
        ) : !checklist ? (
          <p role="status">{cerigaTranslate('interface.text_7bd44b721abda129')}</p>
        ) : (
          <dl>
            <div>
              <dt>{say('adminLevels')}</dt>
              <dd>
                <ul className="md-onboarding-levels">
                  {SETUP_GROUPS.map(group => {
                    const missing = group.steps.filter(step => !setup.done.includes(step));
                    const finished = group.id === 'ready' ? checklist.setup_complete || !missing.length : !missing.length;
                    return <li key={group.id}><b>{say('group_' + group.id)}</b>{' · '}{finished ? say('groupReady') : say('answered', { done: group.steps.length - missing.length, total: group.steps.length })}
                      {!finished && <small>{missing.map(step => say('step_' + step)).join(', ')}</small>}</li>;
                  })}
                </ul>
              </dd>
            </div>
            <div>
              <dt>{cerigaTranslate('interface.text_f9a0e7ca499dd4f2')}</dt>
              <dd><a href="#factory-verification">{say('verify_' + verification)}</a></dd>
            </div>
            {asks.length > 0 && <div>
              <dt>{say('adminAsk')}</dt>
              <dd>{asks.map(name => label(name)).join(', ')}</dd>
            </div>}
            {open.length > 0 && <div>
              <dt>{say('adminRequests')}</dt>
              <dd><ul>{open.map(request => <li key={request.id}>
                <b>{say('request_' + request.kind)}</b>{' · '}{say('status_' + request.status)}
                {(request.language || request.preferredAt) && <small>{[request.language, request.preferredAt && new Date(request.preferredAt).toLocaleString()].filter(Boolean).join(' · ')}</small>}
                {request.message && <small>{request.message}</small>}
              </li>)}</ul></dd>
            </div>}
            {contacts.length > 0 && <div>
              <dt>{say('adminContacts')}</dt>
              <dd><ul>{contacts.map(([key, name]) => <li key={key}>{label(name)}{': '}{who(setup.values['contact_' + key])}</li>)}</ul></dd>
            </div>}
          </dl>
        )}
      </div>
    </details>
  );
}
