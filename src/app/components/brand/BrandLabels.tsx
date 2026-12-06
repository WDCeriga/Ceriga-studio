import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { itemsOf, useBrandKit } from '../../lib/brandKit';
import type { GarmentLabel } from '../../data/garmentLabels';
import { loadState } from './UseInProject';
import '../../../styles/brand-ui.css';

/**
 * Label sets saved in the Brand Kit, offered inside the Labels step. Picking one adds copies,
 * so editing them here never changes the saved set or other garments.
 */
export function BrandLabelSets({ onAdd }: { onAdd: (labels: GarmentLabel[]) => void }) {
  const { kit } = useBrandKit();
  const sets = itemsOf(kit, 'label').filter((s) => s.data.projectId);
  const [busy, setBusy] = useState<string | null>(null);
  if (!kit || !sets.length) return null;
  const add = async (id: string, projectId: string, name: string) => {
    setBusy(id);
    try {
      const state = await loadState(projectId);
      const labels = Array.isArray(state?.garmentLabels) ? (state.garmentLabels as GarmentLabel[]) : [];
      if (!labels.length) { toast.error(`${name} has no labels, or the saved set was deleted.`); return; }
      onAdd(labels.map((l) => ({ ...structuredClone(l), id: crypto.randomUUID() })));
      toast.success(`${labels.length} label${labels.length > 1 ? 's' : ''} added from ${kit.name}.`);
    } finally { setBusy(null); }
  };
  return (
    <div className="bx-brandsets">
      <span className="bx-brandrow-label">From {kit.name}</span>
      {sets.map((s) => (
        <button key={s.id} type="button" className="bx-brandset" disabled={busy === s.id} onClick={() => void add(s.id, s.data.projectId!, s.name || 'Label set')}>
          <span>{s.name || 'Label set'}{s.data.summary && <small>{s.data.summary}</small>}</span><Plus size={14} />
        </button>
      ))}
    </div>
  );
}
