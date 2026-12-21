import { useEffect } from 'react';
import { s } from '../../../lib/schedule';
import { AreasTable, CapacitySummary, LinesTable, MinutesTable, useCapacity, WorkingTime } from '../../../components/schedule/CapacityEditor';
import { Aside, Card, Head, useSetup, useText } from './parts';

/** Setup step "Production lines" (Figma "MF · 06"). Everything here saves on its own; continuing turns per-line counting on. */
export function LinesScreen() {
  const { beforeNext, can, profile } = useSetup(), { l } = useText(), api = useCapacity(), { capacity, error } = api, allowed = can('settings');
  const start = profile.garments?.length ?? 0;
  useEffect(() => { if (capacity && start && !capacity.garments.length) void api.load(); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    beforeNext.current = async () => {
      if (!allowed || !capacity || capacity.rules.method === 'lines' || !capacity.lines.some(line => line.area === 'sewing')) return;
      const failed = await api.save('factory_planning_save', { p_rules: { method: 'lines' } });
      if (failed) throw new Error(failed);
    };
    return () => { beforeNext.current = null; };
  });
  return <><Head title={s('setupTitle')} text={s('setupText')} /><div className="fs-columns"><div className="sa-portal st2 sc-setup">
    {error && <p role="alert" className="fs-error">{l(error)}</p>}
    {!allowed ? <p className="fs-note">{s('noAccess')}</p> : capacity && <><LinesTable api={api} capacity={capacity} Card={Card} /><AreasTable api={api} capacity={capacity} Card={Card} /><MinutesTable api={api} capacity={capacity} Card={Card} /><WorkingTime api={api} capacity={capacity} Card={Card} /></>}
  </div><Aside step="lines" title={s('whyLines')} text={s('whyLinesHelp')}>{capacity && <Card title={s('yourCapacity')}><div className="sa-portal st2"><CapacitySummary capacity={capacity} /></div></Card>}</Aside></div></>;
}
