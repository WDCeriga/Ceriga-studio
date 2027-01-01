import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PencilLine } from 'lucide-react';
import { HOODIE_HARDWARE, TIP_STYLES, type HoodieTrimSettings } from '../../../data/hoodieTrimAssets';
import type { GarmentDetail } from '../../../data/garmentDetails';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { currentAppScale } from '../../../lib/appScale';
import './cord-tip-picker.css';

type Tip = NonNullable<HoodieTrimSettings['tip']>;
/** The other ends a cord can have, offered beside the cord that was clicked. */
export function CordTipPicker({ at, cord, onPick, onDraw, onClose }: {
  at: { x: number; y: number }; cord: GarmentDetail; onPick: (tip: Tip) => void; onDraw?: () => void; onClose: () => void;
}) {
  const { t } = useCerigaTranslation(), name = (id: string) => t(`hoodCord.tip_${id}`);
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  const current = cord.hoodieTrim?.tip ?? 'cylinder', [shown, setShown] = useState<string>();
  const [place, setPlace] = useState({ left: at.x, top: at.y + 16 });
  useLayoutEffect(() => {
    const size = box.current?.getBoundingClientRect();
    if (!size) return;
    const below = at.y + 16 + size.height < window.innerHeight - 8;
    setPlace({ left: Math.max(8, Math.min(window.innerWidth - size.width - 8, at.x - size.width / 2)), top: below ? at.y + 16 : Math.max(8, at.y - size.height - 16) });
  }, [at.x, at.y]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus({ preventScroll: true });
    const press = (event: PointerEvent) => { if (!(event.target instanceof Node && box.current?.contains(event.target))) close.current(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); close.current(); before?.focus?.({ preventScroll: true }); } };
    const wheel = (event: WheelEvent) => { if (!(event.target instanceof Node && box.current?.contains(event.target))) close.current(); };
    document.addEventListener('pointerdown', press, true); document.addEventListener('keydown', key, true); document.addEventListener('wheel', wheel, { capture: true, passive: true });
    return () => { document.removeEventListener('pointerdown', press, true); document.removeEventListener('keydown', key, true); document.removeEventListener('wheel', wheel, true); };
  }, []);
  const tips = TIP_STYLES.filter(([id]) => id !== 'custom'), scale = currentAppScale();
  return createPortal(<div ref={box} className="cord-tips" role="radiogroup" aria-label={t('hoodCord.ends')} style={{ left: place.left / scale, top: place.top / scale }}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const buttons = [...box.current!.querySelectorAll<HTMLButtonElement>('button')], index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    }}>
    <div className="cord-tips-row">
      {tips.map(([id]) => <button key={id} type="button" role="radio" aria-checked={current === id} aria-label={name(id)} onClick={() => onPick(id)}
        onPointerEnter={() => setShown(name(id))} onPointerLeave={() => setShown(undefined)} onFocus={() => setShown(name(id))} onBlur={() => setShown(undefined)}
        style={{ '--detail-fill': cord.fill, '--detail-outline': '#1f1f1d', '--detail-stitch': cord.stitch === 'none' ? '#707070' : cord.stitch, '--detail-hardware': cord.hardware } as React.CSSProperties}
        dangerouslySetInnerHTML={{ __html: HOODIE_HARDWARE.aglet.find(tip => tip.id === `tip-${id}`)!.svg }} />)}
      {onDraw && <button type="button" className="cord-tips-draw" aria-label={t('hoodCord.drawOwn')} onClick={onDraw} onPointerEnter={() => setShown(t('hoodCord.drawOwn'))} onPointerLeave={() => setShown(undefined)} onFocus={() => setShown(t('hoodCord.drawOwn'))} onBlur={() => setShown(undefined)}><PencilLine size={16} /></button>}
    </div>
    <span className="cord-tips-name" aria-hidden="true">{shown ?? name(current)}</span>
  </div>, document.body);
}
