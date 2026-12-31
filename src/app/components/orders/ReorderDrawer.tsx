import { orderReference } from '../../lib/factoryOrderHistory';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Drawer } from '../brand/Overlay';
import { createOrderFromSubmit, type UserOrder } from '../../data/userOrders';
import { ORDER_SIZE_KEYS, FABRIC_COLOR_FAMILIES } from '../../data/builderSteps';
import { distributeQuantity, emptySizeBreakdown, sumBreakdown, type SizeBreakdown } from '../../data/orderQuantities';
import { formatMoney } from '../../lib/currency';
import type { ProjectListItem } from '../../lib/projectsDb';
import { isOrderPicture } from '../../lib/orderPaperwork';
import { recolouredSpecs } from '../../lib/reorderColour';
import '../../../styles/sample-review.css';

type Colour = { key: string; name: string; hex: string };

/**
 * Reorder a past production order: same spec, sizes pre-filled from the run that was made,
 * with the option to change sizes or colour. Creates a new order that goes to pricing like any other.
 */
export function ReorderDrawer({ order, project, open, onOpenChange }: { order: UserOrder; project?: ProjectListItem; open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  // A hat or a bag has one size: its units sit in one column, like the first order.
  const oneSize = order.specifications?.sizing === 'One size', keys = oneSize ? (['m'] as const) : ORDER_SIZE_KEYS;
  const made = useMemo<SizeBreakdown>(() => {
    const runs = order.orderQuantities?.bulkRuns ?? [];
    const run = runs.find((r) => r.id === order.selectedPriceOptionId) ?? runs[0];
    const spread = (units: number): SizeBreakdown => oneSize ? { ...emptySizeBreakdown(), m: units } : distributeQuantity(units);
    if (!run) return spread(100);
    const units = sumBreakdown(run.bySize);
    if (oneSize) return spread(units || (run.targetTotal ?? 100));
    return units > 0 ? { ...run.bySize } : spread(run.targetTotal ?? 100);
  }, [order, oneSize]);
  const [sizes, setSizes] = useState<SizeBreakdown>(made);
  const total = sumBreakdown(sizes);
  // What it cost last time, from the option that was made: a guide while the factory confirms.
  const lastRun = (order.priceOptions ?? []).find(option => option.id === order.selectedPriceOptionId && option.kind === 'bulk');
  const lastEach = lastRun && lastRun.totalUnits > 0 && lastRun.currency ? formatMoney(Math.round(lastRun.priceCents / lastRun.totalUnits), lastRun.currency) : null;

  const sp = order.specifications ?? {};
  const same: Colour = { key: 'same', name: sp.colorName ?? 'Same colour', hex: sp.color ?? '#d9d7d1' };
  const saved = ((project?.state as { savedColourways?: { id: string; name?: string; design?: { colors?: { hex?: string }[] } }[] } | null)?.savedColourways ?? [])
    .map((c) => ({ key: `cw-${c.id}`, name: c.name ?? 'Colourway', hex: c.design?.colors?.[0]?.hex ?? '' })).filter((c) => /^#[0-9a-f]{6}$/i.test(c.hex) && c.hex.toLowerCase() !== same.hex.toLowerCase());
  const others = FABRIC_COLOR_FAMILIES.map((f) => ({ key: `fc-${f.baseColor.hex}`, name: f.baseColor.name, hex: f.baseColor.hex })).filter((c) => c.hex.toLowerCase() !== same.hex.toLowerCase());
  const [colour, setColour] = useState<Colour>(same);
  const [notes, setNotes] = useState(''), [sending, setSending] = useState(false);

  const step = (k: (typeof ORDER_SIZE_KEYS)[number], by: number) => setSizes((s) => ({ ...s, [k]: Math.max(0, (s[k] ?? 0) + by) }));
  const setTo = (k: (typeof ORDER_SIZE_KEYS)[number], v: string) => { const n = Math.max(0, Math.floor(Number(v) || 0)); setSizes((s) => ({ ...s, [k]: n })); };

  const submit = async () => {
    if (total <= 0 || sending) return;
    setSending(true);
    const changedColour = colour.key !== 'same';
    let created;
    try {
    created = await createOrderFromSubmit({
      sourceOrderId: order.id,
      kind: 'production',
      productId: order.productId,
      productName: order.productName,
      garmentType: order.garmentType,
      delivery: order.delivery,
      // The original prints and references go with it: the factory makes the new run from them.
      referenceUploads: (order.quoteRequest?.storagePaths ?? []).map((path, index) => ({ path, name: order.quoteRequest?.fileNames?.[index] ?? path.split('/').pop() ?? 'file' }))
        // Pictures of the old colour would contradict a new one.
        .filter(file => !changedColour || !isOrderPicture(file.name)),
      notes: [`Reorder of ${orderReference(order.id)}.`, changedColour && `Colour changed from ${sp.colorName || sp.color || 'the last run'} to ${colour.name} (${colour.hex}).`, notes.trim()].filter(Boolean).join(' '),
      orderQuantities: {
        mode: order.orderQuantities?.mode ?? 'custom_clothing',
        sample: { id: 'sample', kind: 'sample', bySize: emptySizeBreakdown() },
        bulkRuns: [{ id: 'bulk-1', kind: 'bulk', targetTotal: total, bySize: sizes }],
      },
      specifications: changedColour ? recolouredSpecs(sp, colour) : { ...sp },
    });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the reorder. Try again.');
      return;
    } finally { setSending(false); }
    onOpenChange(false);
    toast.success('Reorder sent. The same factory confirms the price.');
    navigate(`/orders/${created.id}`);
  };

  const Swatch = ({ c }: { c: Colour }) => (
    <button type="button" className="ro-swatch" aria-pressed={colour.key === c.key} onClick={() => setColour(c)} aria-label={c.name}>
      <i style={{ background: c.hex }} /><span>{c.name}</span>
    </button>
  );

  return (
    <Drawer open={open} onOpenChange={onOpenChange} title="Reorder" sub={`${order.productName} · same spec as ${orderReference(order.id)}`} width={460}
      footer={<button type="button" className="bx-btn bx-btn-dark" disabled={total <= 0 || sending} onClick={submit}>{sending ? 'Sending…' : `Reorder ${total} ${total === 1 ? 'unit' : 'units'}`}</button>}>
      <div className="ro-last">
        <p>{lastEach ? <><b>{lastEach} each last time</b> for {lastRun!.totalUnits} {lastRun!.totalUnits === 1 ? 'unit' : 'units'}, delivery included.{lastRun!.leadTimeDays ? ` Made in about ${lastRun!.leadTimeDays} days.` : ''}</> : <b>Same design as last time</b>}</p>
        <p className="sr-muted">It goes back to the factory that made it. You see the price first and only pay once you approve it.</p>
      </div>
      <div className="ro-sec">
        <div className="ro-sec-h"><b>{oneSize ? 'Quantity' : 'Sizes'}</b>{(order.orderQuantities?.bulkRuns ?? []).length > 0 && <button type="button" className="sr-linkbtn" onClick={() => setSizes(made)}>Same as last run</button>}</div>
        <div className="ro-sizes">
          {keys.map((k) => (
            <div key={k} className="ro-size">
              <span>{oneSize ? 'One size' : k.toUpperCase()}</span>
              <div className="ro-stepper">
                <button type="button" aria-label={`Fewer ${k.toUpperCase()}`} onClick={() => step(k, -5)} disabled={!sizes[k]}><Minus size={12} /></button>
                <input inputMode="numeric" value={sizes[k] ?? 0} onChange={(e) => setTo(k, e.target.value)} aria-label={`${k.toUpperCase()} units`} />
                <button type="button" aria-label={`More ${k.toUpperCase()}`} onClick={() => step(k, 5)}><Plus size={12} /></button>
              </div>
            </div>
          ))}
        </div>
        <p className="sr-muted">{total} {total === 1 ? 'unit' : 'units'}{total !== sumBreakdown(made) ? ` · last run was ${sumBreakdown(made)}` : ''}</p>
      </div>
      <div className="ro-sec">
        <div className="ro-sec-h"><b>Colour</b></div>
        <div className="ro-swatches">
          <Swatch c={same} />
          {saved.map((c) => <Swatch key={c.key} c={c} />)}
        </div>
        <details className="ro-more"><summary>Another colour</summary><div className="ro-swatches">{others.map((c) => <Swatch key={c.key} c={c} />)}</div></details>
        {colour.key !== 'same' && <p className="sr-muted">The factory will match {colour.name}; a new colour may need a lab dip before production.</p>}
      </div>
      <div className="ro-sec">
        <div className="ro-sec-h"><b>Notes</b><span className="sr-muted">Optional</span></div>
        <textarea className="bx-input dr-textarea ro-notes" rows={3} placeholder="Anything to change from last time" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Drawer>
  );
}
