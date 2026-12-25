import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Gem, SlidersHorizontal } from 'lucide-react';
import tiles from '../assets/finish-tiles.webp';
import { MATERIALS, type MaterialId } from '../../../../lib/printMaterials';
import './finish-picker.css';

const COLUMNS = 8, ROWS = Math.ceil(MATERIALS.length / COLUMNS);
const GROUPS: [string, (typeof MATERIALS)[number]['group'][]][] = [['Stitch', ['Embroidery']], ['Puff', ['Puff']], ['Gems', ['Gems']], ['Metal', ['Metal']], ['Fabric', ['Fabric']], ['Colour', ['Colour']], ['Worn', ['Specialty', 'Treatment']]];
const spot = (index: number) => ({ backgroundImage: `url(${tiles})`, backgroundSize: `${COLUMNS * 100}% ${ROWS * 100}%`, backgroundPosition: `${index % COLUMNS / (COLUMNS - 1) * 100}% ${Math.floor(index / COLUMNS) / (ROWS - 1) * 100}%` });

/** Every surface as a picture. One tap applies it, another swaps it, the same one again takes it off. */
export function FinishPicker({ active, onPick, onAdjust }: { active?: MaterialId; onPick: (id: MaterialId | null) => void; onAdjust?: () => void }) {
  const [open, setOpen] = useState(false), [group, setGroup] = useState(0);
  const change = (next: boolean) => { if (next && active) setGroup(Math.max(0, GROUPS.findIndex(([, groups]) => groups.includes(MATERIALS.find(item => item.id === active)!.group)))); setOpen(next); };
  return <Popover.Root open={open} onOpenChange={change}>
    <Popover.Trigger asChild><button type="button" className="cx-context-bar__btn" aria-label="Finish" data-labelled aria-pressed={Boolean(active)}><Gem size={16} /><span>Finish</span></button></Popover.Trigger>
    <Popover.Portal><Popover.Content className="cx-finish" side="bottom" align="center" sideOffset={10} collisionPadding={12} aria-label="Finish" onOpenAutoFocus={event => event.preventDefault()}>
      <div className="cx-finish__groups" role="tablist" aria-label="Kind of finish">{GROUPS.map(([label], index) => <button key={label} type="button" role="tab" aria-selected={group === index} onClick={() => setGroup(index)}>{label}</button>)}</div>
      <div className="cx-finish__grid" role="group" aria-label={GROUPS[group][0]}>{MATERIALS.map((item, index) => GROUPS[group][1].includes(item.group) && <button key={item.id} type="button" aria-pressed={active === item.id} onClick={() => onPick(active === item.id ? null : item.id)}><i style={spot(index)} /><span>{item.label}</span></button>)}</div>
      {active && <div className="cx-finish__foot"><button type="button" onClick={() => onPick(null)}>Remove finish</button>{onAdjust && <button type="button" onClick={() => { setOpen(false); onAdjust(); }}><SlidersHorizontal size={14} />Adjust</button>}</div>}
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
