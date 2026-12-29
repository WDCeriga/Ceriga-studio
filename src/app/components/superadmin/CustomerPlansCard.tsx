import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { loadPlans, type PlansOverview } from '../../lib/adminSettingsV2';
import { errorText, money, ss } from '../../pages/superadmin/settings/parts';

/** What customers pay for plans and credit packs. Read only here: Settings → Plans & AI credits is the one place to change it. */
export function CustomerPlansCard() {
  const [data, setData] = useState<PlansOverview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; loadPlans().then(value => { if (live) setData(value); }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, []);
  return <div className="rounded-2xl border border-[#252528] bg-[#111113] p-5 sm:p-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="text-sm font-semibold text-white">{ss('nav_plans')}</h2>
      <Link to="/superadmin/settings?section=plans" className="text-[11px] font-medium text-[#CC2D24] hover:underline">{ss('changeInSettings')}</Link>
    </div>
    {error ? <p role="alert" className="mt-4 text-sm text-white/60">{error}</p> : !data ? <p role="status" className="mt-4 text-sm text-white/45">{ss('loading')}</p> :
      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
        {data.plans.map(plan => <div key={plan.id}><dt className="font-medium text-white">{plan.name}</dt>
          <dd className="mt-1 text-white/60">{ss('perMonth', { price: money(plan.priceCents, plan.currency) })} · {ss('creditsCount', { count: plan.credits.toLocaleString() })}</dd></div>)}
        {data.topups.map(pack => <div key={pack.id}><dt className="font-medium text-white">{ss('creditsCount', { count: pack.credits.toLocaleString() })}</dt>
          <dd className="mt-1 text-white/60">{money(pack.priceCents, pack.currency)}</dd></div>)}
      </dl>}
  </div>;
}
