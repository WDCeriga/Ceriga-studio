import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Check, Lock, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useProjects } from '../../hooks/useProjects';
import { useUserOrders } from '../../data/userOrders';
import { getProject, STATE_PENDING, upsertProject, type ProjectListItem } from '../../lib/projectsDb';
import { getLocalProject } from '../../lib/localProjects';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { builderPath } from '../../lib/projectFlow';
import { brandStamp, itemsOf, type BrandItem, type BrandKit, type BrandStamp } from '../../lib/brandKit';
import { Drawer } from './Overlay';
import { friendlyError } from '../../lib/friendlyError';

type Choice = { item: BrandItem; label: string; detail: string; applies: boolean };

const kindOf = (p: ProjectListItem) => (p.product_id === 'labels' ? 'labels' : p.product_id === 'packaging' || p.flow_type === 'packaging' ? 'packaging' : 'garment');

export async function loadState(id: string): Promise<Record<string, unknown> | null> {
  if (!isSupabaseConfigured || id.startsWith('local-')) return ((await getLocalProject<Record<string, unknown>>(id))?.state as Record<string, unknown>) ?? null;
  return (await getProject(id))?.state ?? null;
}

/**
 * Apply chosen brand assets to one project. Assets are copied in, with a stamp of what came from the kit,
 * so later kit edits never change the project by themselves. Projects already in an order are locked.
 */
export function UseInProject({ kit, open, onOpenChange }: { kit: BrandKit; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { projects, loading, refresh } = useProjects({ designs: true });
  const orders = useUserOrders();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const ordered = useMemo(() => new Set(orders.map((o) => o.productId).filter(Boolean) as string[]), [orders]);
  const project = projects.find((p) => p.id === projectId) ?? null;
  const pk = project ? kindOf(project) : null;

  const list = projects.filter((p) => `${p.name} ${p.garment_type}`.toLowerCase().includes(q.trim().toLowerCase()));

  const choices: Choice[] = useMemo(() => {
    if (!pk) return [];
    const out: Choice[] = [];
    for (const l of itemsOf(kit, 'label')) out.push({ item: l, label: l.name || 'Label set', detail: pk === 'packaging' ? 'Labels go on garments, not packaging' : 'Adds copies of these labels', applies: pk !== 'packaging' && Boolean(l.data.projectId) });
    for (const p of itemsOf(kit, 'packaging')) out.push({ item: p, label: p.name || 'Packaging', detail: pk === 'labels' ? 'Not used in a label set' : 'Replaces this project’s packaging design', applies: pk !== 'labels' && Boolean(p.data.projectId) });
    const ref = (kind: BrandItem['kind'], text: string) => itemsOf(kit, kind).forEach((i) => out.push({ item: i, label: i.name || i.data.hex || i.data.family || text, detail: text, applies: true }));
    ref('logo', 'Shown first in the Builder’s saved assets');
    ref('colour', 'Shown first in every colour picker');
    ref('font', 'Shown first in every font picker');
    return out;
  }, [kit, pk]);

  const pick = (p: ProjectListItem) => {
    setProjectId(p.id);
    const k = kindOf(p);
    setPicked(new Set(itemsOf(kit, 'logo').concat(itemsOf(kit, 'colour'), itemsOf(kit, 'font')).map((i) => i.id).concat(k === 'labels' ? itemsOf(kit, 'label').map((i) => i.id) : [])));
  };

  const apply = async () => {
    if (!project) return;
    setBusy(true);
    try {
      // Never fall back to a listed design that hasn't arrived yet: that would save an empty design.
      const listed = (project.state as Record<string, unknown> | null)?.[STATE_PENDING] ? null : project.state;
      const state = { ...(await loadState(project.id) ?? listed ?? {}) };
      const chosen = choices.filter((c) => c.applies && picked.has(c.item.id)).map((c) => c.item);
      for (const item of chosen) {
        if (!item.data.projectId) continue;
        const source = await loadState(item.data.projectId);
        if (!source) { toast.error(`${item.name || 'A saved project'} could not be found. It may have been deleted.`); continue; }
        if (item.kind === 'label' && Array.isArray(source.garmentLabels)) {
          const copies = (source.garmentLabels as { id: string }[]).map((l) => ({ ...l, id: crypto.randomUUID() }));
          state.garmentLabels = [...((state.garmentLabels as unknown[]) ?? []), ...copies];
        }
        if (item.kind === 'packaging' && source.packagingDesign) state.packagingDesign = structuredClone(source.packagingDesign);
      }
      const previous = (state.brand as BrandStamp | undefined)?.items ?? [];
      const stamp = brandStamp(kit, chosen);
      stamp.items = [...previous.filter((p) => !stamp.items.some((s) => s.id === p.id)), ...stamp.items];
      state.brand = stamp;
      await upsertProject({ id: project.id, productId: project.product_id, name: project.name, garmentType: project.garment_type, flowType: project.flow_type, progress: project.progress, currentStep: project.current_step, state });
      void refresh();
      toast.success(`${kit.name} applied to ${project.name}.`, { action: { label: 'Open', onClick: () => navigate(openHref(project)) } });
      onOpenChange(false); setProjectId(null);
    } catch (error) {
      toast.error(friendlyError(error, 'The project could not be updated.'));
    } finally { setBusy(false); }
  };

  return (
    <Drawer open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setProjectId(null); }} width={480}
      title={project ? `Apply to ${project.name}` : 'Use in a project'}
      sub={project ? 'Choose what to bring in. These are copies: later Brand Kit changes won’t change this project.' : 'Pick a project. Nothing changes until you choose what to apply.'}
      footer={project ? (
        <>
          <button type="button" className="bx-btn bx-btn-line" onClick={() => setProjectId(null)}>Back</button>
          <span className="bx-grow" />
          <button type="button" className="bx-btn bx-btn-dark" disabled={busy || !choices.some((c) => c.applies && picked.has(c.item.id))} onClick={() => void apply()}>{busy ? 'Applying…' : 'Apply'}</button>
        </>
      ) : undefined}>
      {!project ? (
        <>
          <label className="bx-search"><Search size={14} /><input type="search" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" /></label>
          {loading ? <p className="bx-muted">Loading projects…</p> : list.length === 0 ? (
            <p className="bx-muted">{projects.length ? 'No projects match.' : <>No projects yet. <Link to="/create">Start one</Link> and your brand is ready in the Builder.</>}</p>
          ) : (
            <ul className="bk-projects">
              {list.map((p) => {
                const locked = ordered.has(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" disabled={locked} onClick={() => pick(p)}>
                      <span className="bk-projects-name">{p.name}<small>{kindOf(p) === 'garment' ? p.garment_type : kindOf(p) === 'labels' ? 'Label set' : 'Packaging'}</small></span>
                      {locked ? <span className="bk-projects-lock"><Lock size={12} /> In an order</span> : (p.state as { brand?: BrandStamp })?.brand?.brandId === kit.id ? <span className="bk-projects-tag">Uses this kit</span> : <ArrowRight size={14} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="bx-fine">Projects in an order are locked so approved specs never change. Ask for a revision from the order instead.</p>
        </>
      ) : (
        <ul className="bk-apply">
          {choices.length === 0 && <li className="bx-muted">Your kit has nothing to apply yet.</li>}
          {choices.map((c) => (
            <li key={c.item.id}>
              <label data-off={!c.applies || undefined}>
                <input type="checkbox" disabled={!c.applies} checked={c.applies && picked.has(c.item.id)} onChange={(e) => { const next = new Set(picked); if (e.target.checked) next.add(c.item.id); else next.delete(c.item.id); setPicked(next); }} />
                {c.item.kind === 'colour' ? <i className="bk-apply-sw" style={{ background: c.item.data.hex }} /> : <span className="bk-apply-kind">{c.item.kind}</span>}
                <span><b>{c.label}</b><small>{c.detail}</small></span>
                {c.applies && picked.has(c.item.id) && <Check size={14} />}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

export const openHref = (p: ProjectListItem) => builderPath(p.product_id, p.flow_type, p.id);
