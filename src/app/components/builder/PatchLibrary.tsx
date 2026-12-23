import { useEffect, useRef, useState } from 'react';
import { PATCH_PRESETS, PATCH_PRESET_GROUPS, presetDetail, type PatchPreset } from '../../data/patchPresets';
import type { GarmentDetail } from '../../data/garmentDetails';
import { PatchPicture } from './PatchPicture';
import './patches.css';

function Card({ preset, onAdd }: { preset: PatchPreset; onAdd: (overrides: Partial<GarmentDetail>) => void }) {
  const card = useRef<HTMLButtonElement>(null), [seen, setSeen] = useState(false), [look] = useState(() => presetDetail(preset));
  useEffect(() => { if (!card.current) return; const watch = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setSeen(true); watch.disconnect(); } }, { rootMargin: '200px' }); watch.observe(card.current); return () => watch.disconnect(); }, []);
  return <button ref={card} type="button" aria-label={`Add ${preset.label}`} onClick={() => onAdd(presetDetail(preset))}>{seen ? <PatchPicture look={look} ratio={preset.ratio} /> : <span className="patch-picture" />}<span>{preset.label}</span></button>;
}

/** Ready-made patches and pins. Whatever is added stays fully editable. */
export function PatchLibrary({ onAdd }: { onAdd: (overrides: Partial<GarmentDetail>) => void }) {
  const [group, setGroup] = useState<'All' | PatchPreset['group']>('All');
  return <section className="patch-library" aria-label="Patches and pins">
    <div className="patch-tabs patch-library-tabs" role="group" aria-label="Patch kind">{(['All', ...PATCH_PRESET_GROUPS] as const).map(name => <button key={name} type="button" aria-pressed={group === name} onClick={() => setGroup(name)}>{name}</button>)}</div>
    <div className="patch-library-grid">
      <button type="button" aria-label="Start from a plain patch" onClick={() => onAdd({})}><span className="patch-picture patch-plain"><i /></span><span>Plain patch</span></button>
      {PATCH_PRESETS.filter(preset => group === 'All' || preset.group === group).map(preset => <Card key={preset.id} preset={preset} onAdd={onAdd} />)}
    </div>
    <p className="patch-hint">Every shape, stitch, word and colour can be changed once it is on the garment.</p>
  </section>;
}
