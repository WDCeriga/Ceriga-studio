import { Check } from 'lucide-react';
import { changeWords, FACTORY_STAGES, orderDateWords, useOrderDates } from '../../lib/orderDates';

/** When the order should be ready, where it is in the factory, and every change of date with its reason. */
export function OrderDates({ orderId }: { orderId: string }) {
  const info = useOrderDates(orderId);
  if (!info) return null;
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const { title, line, moved } = orderDateWords(info, today), stage = FACTORY_STAGES.findIndex(([id]) => id === info.stage);
  return (
    <section className="od-block od-dates" aria-labelledby="od-dates">
      <div className="od-block-head"><h2 id="od-dates">Delivery</h2></div>
      <p className="od-dates-title">{title}</p>
      {line && <p className="od-dates-line">{line}</p>}
      {moved && <p className="od-dates-line">First planned for {moved.was}, now <b data-late={moved.late || undefined}>{moved.gap}</b>.</p>}
      {stage >= 0 && (
        <ol className="od-line" aria-label="In the factory">
          {FACTORY_STAGES.map(([id, label], i) => (
            <li key={id} data-state={i < stage ? 'done' : i === stage ? 'now' : 'todo'} aria-current={i === stage ? 'step' : undefined}>
              <i aria-hidden="true">{i < stage && <Check size={10} strokeWidth={3} />}</i>{label}
            </li>
          ))}
        </ol>
      )}
      {info.changes.length > 0 && (
        <ul className="od-changes" aria-label="Changes to the date">
          {info.changes.slice(0, 5).map(change => (
            <li key={change.at}>
              <time dateTime={change.at}>{new Date(change.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</time>
              <span><b>{changeWords(change, today)}</b>{change.reason && <small>{change.reason}</small>}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
