import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { addDays, count, daysBetween, dayShort, garmentLabel, garmentKey, planFactory, rangeLabel, s, stageLabel, virtualOrder, type Area, type FactoryFacts, type PlannedOrder } from '../../lib/schedule';
import { STAGE_COLORS } from '../../lib/schedule';
import { Btn, Labeled } from './scheduleParts';
import { KindArt } from './PlanArt';
import './floor-views.css';

export const DECORATIONS: Area[] = ['printing', 'embroidery', 'washes'];
/** The planner reads the method from words, the same way it reads them from an order. */
export const DECORATION_WORDS: Record<string, string> = { printing: 'Print', embroidery: 'Embroidery', washes: 'Wash' };
export type FitInput = { garment: string; units: string; decoration: string; needed: string };
export const checkFit = (facts: FactoryFacts, input: FitInput) => planFactory(facts, { extra: [virtualOrder({ garment: input.garment, units: Number(input.units), decoration: input.decoration ? [DECORATION_WORDS[input.decoration]] : [], dueOn: input.needed || null, today: facts.today })] }).orders.find(order => order.key === 'new')!;
/** Every distinct garment, once, by the planner's own idea of what is the same. */
export const distinctGarments = (names: string[]) => [...new Map(names.filter(Boolean).map(name => [garmentKey(name), name])).values()];

export function FitFields({ value, garments, today, onChange }: { value: FitInput; garments: string[]; today: string; onChange: (value: FitInput) => void }) {
  const list = useId(), set = (key: keyof FitInput) => (event: { target: { value: string } }) => onChange({ ...value, [key]: event.target.value });
  return <div className="sc-fields"><Labeled label={s('garment')}><input className="sa-input" required list={list} value={value.garment} onChange={set('garment')} maxLength={80} /><datalist id={list}>{garments.map(name => <option key={name} value={name}>{garmentLabel(name)}</option>)}</datalist></Labeled>
    <Labeled label={s('unitsLabel')}><input className="sa-input" required inputMode="numeric" pattern="[1-9][0-9]{0,6}" value={value.units} onChange={event => onChange({ ...value, units: event.target.value.replace(/\D/g, '').slice(0, 7) })} /></Labeled>
    <Labeled label={s('decoration')}><select className="sa-input sa-select" value={value.decoration} onChange={set('decoration')}><option value="">{s('none')}</option>{DECORATIONS.map(id => <option key={id} value={id}>{stageLabel(id as 'printing')}</option>)}</select></Labeled>
    <Labeled label={s('neededBy')}><input className="sa-input" type="date" min={today} value={value.needed} onChange={set('needed')} /></Labeled></div>;
}

export function FitCheck({ facts, canQuote, onPencil }: { facts: FactoryFacts; canQuote: boolean; onPencil: (input: FitInput, order: PlannedOrder) => Promise<boolean> }) {
  const navigate = useNavigate(), garments = distinctGarments([...facts.garments, ...facts.lines.flatMap(line => line.garments)]);
  const [input, setInput] = useState<FitInput>({ garment: garments[0] ?? '', units: '300', decoration: '', needed: addDays(facts.today, 60) }), [asked, setAsked] = useState<FitInput | null>(null), [busy, setBusy] = useState(false);
  const order = asked && checkFit(facts, asked), sewing = order?.stages.find(stage => stage.key === 'sewing'), line = facts.lines.find(item => item.id === order?.lineId);
  const spare = order?.finish && asked?.needed ? daysBetween(order.finish, asked.needed) : null, fits = !!order?.finish && (spare === null || spare >= 0);
  const useInQuote = async () => {
    const lines = [s('quoteText', { units: count(Number(asked!.units)), garment: garmentLabel(asked!.garment), start: dayShort(order!.start), finish: dayShort(order!.finish) }), ...order!.stages.map(stage => stageLabel(stage.key) + ': ' + rangeLabel(stage.start, stage.end))];
    await navigator.clipboard.writeText(lines.join('\n')).then(() => toast.success(s('quoteCopied')), () => toast.error(s('copyFailed')));
    navigate('/manufacturer/quotations');
  };
  return <section id="fit-check"><h2 className="fv-title">{s('fitTitle')}</h2><p className="fv-help">{s('fitHelp')}</p>
    {garments.length > 0 && <div className="fv-pick">{garments.slice(0, 8).map(name => <button type="button" key={name} aria-pressed={garmentKey(name) === garmentKey(input.garment)} onClick={() => { setInput({ ...input, garment: name }); setAsked(null); }}><KindArt garment={name} /><span>{garmentLabel(name)}</span></button>)}</div>}
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); setAsked(input); }}><FitFields value={input} garments={garments} today={facts.today} onChange={value => { setInput(value); setAsked(null); }} />
      <Btn type="submit" kind={asked ? 'outline' : 'primary'}>{s('checkFit')}</Btn></form>
    {order && <div className="fv-answer sc-result" data-fits={fits} role="status">
      <strong>{!order.finish ? s('fitNever') : fits ? s('fitYes', { date: dayShort(order.finish) }) : s('fitNo', { date: dayShort(order.finish) })}</strong>
      {sewing && order.finish && <p>{s(line ? 'fitSewingLine' : 'fitSewing', { date: dayShort(sewing.start), line: line?.name })}{spare !== null && ' · ' + (spare >= 0 ? s('daysSpare', { count: spare }) : s('daysLate', { count: -spare }))}</p>}
      {order.finish && <div className="fv-strip">{order.stages.map(stage => <div key={stage.key} style={{ '--days': daysBetween(stage.start, stage.end) + 1, '--stage': STAGE_COLORS[stage.key] } as CSSProperties}><i /><b>{stageLabel(stage.key)}</b><small>{rangeLabel(stage.start, stage.end)}</small></div>)}</div>}
      {order.estimate && <small>{s('fitEstimate')}</small>}
      {order.finish && <footer>{canQuote && <Btn kind="primary" onClick={() => void useInQuote()}>{s('useInQuote')}</Btn>}<Btn disabled={busy} onClick={async () => { setBusy(true); if (await onPencil(asked!, order)) setAsked(null); setBusy(false); }}>{s('pencilIn')}</Btn></footer>}
    </div>}
  </section>;
}
