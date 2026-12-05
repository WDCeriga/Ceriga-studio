import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, Link2, MonitorSmartphone } from 'lucide-react';
import { useBuilderDevice } from './builderDevice';
import { installTabletInput } from './tabletInput';
import './builder-input.css';
import './builder-device-gate.css';

/**
 * Design editors need an iPad or a computer. Phones and very narrow windows get this page instead.
 * The one exception is turning a finished design into a tech pack (`?import=design`), which works on a phone.
 */
export function BuilderDeviceGate({ children, editor = 'the Builder', what = 'Designing garments', back = { to: '/create', label: 'Back to Create' } }: { children: ReactNode; editor?: string; what?: string; back?: { to: string; label: string } }) {
  const { device } = useBuilderDevice(), [copied, setCopied] = useState(false);
  useEffect(() => installTabletInput(), []);
  const phoneAllowed = typeof location !== 'undefined' && new URLSearchParams(location.search).get('import') === 'design';
  if ((device !== 'phone' && device !== 'narrow') || phoneAllowed) return <>{children}</>;
  const phone = device === 'phone';
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setCopied(false); }
  };
  return <main className="builder-device-gate">
    <section aria-labelledby="builder-device-gate-title">
      <span className="builder-device-gate-icon" aria-hidden="true"><MonitorSmartphone size={28} strokeWidth={1.5} /></span>
      <h1 id="builder-device-gate-title">{phone ? `Open ${editor} on iPad or computer` : 'Make this window wider'}</h1>
      <p>{phone ? `${what} needs a bigger screen. Your work is saved, so you can pick up where you left off. On your phone you can still upload a tech pack or turn a design into one.` : `${editor[0].toUpperCase()}${editor.slice(1)} needs a window at least 768 pixels wide. Widen the window or use full screen.`}</p>
      <div className="builder-device-gate-actions">
        <a className="is-primary" href={back.to}><ArrowLeft size={16} />{back.label}</a>
        {phone && <button type="button" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Link2 size={16} />}{copied ? 'Link copied' : 'Copy link'}</button>}
      </div>
      {phone && <small>Works on iPad, iPad mini and up, and any laptop or desktop.</small>}
    </section>
  </main>;
}
