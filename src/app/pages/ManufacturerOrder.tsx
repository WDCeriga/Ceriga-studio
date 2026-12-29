import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, FileText, Upload, X } from 'lucide-react';
import { RETURN_STATE, useEditorExit } from '../lib/navigation';
import { distributeQuantity, emptySizeBreakdown, type OrderQuantityPlan } from '../data/orderQuantities';
import '../../styles/orders.css';

/** Order production from a tech pack the customer already has: files, quantity, timing, notes, then delivery. */
export function ManufacturerOrder() {
  const exit = useEditorExit({ to: '/create', label: 'Create' });
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const productId = searchParams.get('productId') || '';
  const [files, setFiles] = useState<File[]>([]);
  const [quantity, setQuantity] = useState('');
  const [timeline, setTimeline] = useState('');
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);

  const qty = Number.parseInt(quantity, 10);
  const qtyOk = Number.isFinite(qty) && qty > 0;
  const filesOk = files.length > 0 || Boolean(productId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!qtyOk || !filesOk) return;
    const plan: OrderQuantityPlan = {
      mode: 'custom_clothing',
      sample: { id: 'sample', kind: 'sample', bySize: emptySizeBreakdown() },
      bulkRuns: [{ id: 'bulk-1', kind: 'bulk', targetTotal: qty, bySize: distributeQuantity(qty) }],
    };
    const lines = [
      timeline && `Target delivery: ${timeline}`,
      files.length > 0 && `Files: ${files.map((f) => f.name).join(', ')}`,
      notes,
    ].filter(Boolean);
    navigate('/delivery', {
      state: { from: 'manufacturer', productId: productId || undefined, productName: productId ? 'Reorder' : 'Tech pack order', garmentType: 'Garment', orderQuantities: plan, notes: lines.join('\n'), files },
    });
  };

  // Ordering with a tech pack you have goes through the upload-and-check flow; this form is for reorders only.
  if (!productId) return <Navigate to="/studio/tech-pack" replace />;
  return (
    <div className="cx-page fm">
      <form className="fm-wrap" onSubmit={submit} noValidate>
        <Link to={exit.to} state={RETURN_STATE} className="od-back"><ArrowLeft size={13} aria-hidden="true" /> {exit.label}</Link>
        <header>
          <h1 className="cx-title">{productId ? 'Reorder' : 'Order with your tech pack'}</h1>
          <p className="cx-sub">{productId ? 'Set the quantity and timing for this reorder. We review it and send a quote.' : 'Upload the tech pack you already have. We review it and send a quote.'}</p>
        </header>

        {productId && <p className="fm-note">Reordering product <span className="od-mono">{productId}</span></p>}

        <div className="fm-field">
          <span className="fm-label">Tech pack files{productId ? <small> (optional for a reorder)</small> : null}</span>
          <label className="fm-drop" data-invalid={tried && !filesOk || undefined}>
            <Upload size={18} aria-hidden="true" />
            <span><b>Choose files</b> or drop them here</span>
            <small>PDF, images or ZIP</small>
            <input type="file" multiple accept=".pdf,image/*,.zip" className="sr-only" onChange={(e) => { const list = e.target.files; if (list?.length) setFiles((prev) => [...prev, ...Array.from(list)]); e.target.value = ''; }} />
          </label>
          {files.length > 0 && (
            <ul className="fm-files">
              {files.map((file, i) => (
                <li key={`${file.name}-${file.size}-${i}`}>
                  <FileText size={14} aria-hidden="true" /><span>{file.name}</span>
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}><X size={13} /></button>
                </li>
              ))}
            </ul>
          )}
          {tried && !filesOk && <span className="fm-error" role="alert">Add at least one tech pack file.</span>}
        </div>

        <div className="fm-row">
          <label className="fm-field">
            <span className="fm-label">Quantity</span>
            <input className="fm-input" inputMode="numeric" placeholder="e.g. 500" value={quantity} aria-invalid={tried && !qtyOk} onChange={(e) => setQuantity(e.target.value.replace(/[^\d]/g, ''))} />
            {tried && !qtyOk && <span className="fm-error" role="alert">Enter how many units you need.</span>}
          </label>
          <label className="fm-field">
            <span className="fm-label">Target delivery <small>(optional)</small></span>
            <input className="fm-input" placeholder="e.g. June 2026" value={timeline} onChange={(e) => setTimeline(e.target.value)} />
          </label>
        </div>

        <label className="fm-field">
          <span className="fm-label">Notes for production <small>(optional)</small></span>
          <textarea className="fm-input fm-area" placeholder="Fabric substitutions, label placement, shipping regions" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        <div className="fm-actions">
          <button type="submit" className="cx-btn cx-btn-dark">Continue to delivery</button>
        </div>
      </form>
    </div>
  );
}
