import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { BASES } from '../components/create/GarmentBases';
import '../../styles/create.css';

export type Kind = 'garment' | 'design' | 'photo' | 'artwork' | 'labels' | 'packaging';

const KINDS: Record<Kind, { title: string; sub: string; fallback: string; placeholder: string; to: (name: string, base: string) => string }> = {
  garment: {
    title: 'New garment', sub: 'Choose a starting garment and name your project. Next, you design the fit, fabric and artwork in the Builder.',
    fallback: 'Untitled garment', placeholder: 'e.g. Heavyweight hoodie SS27',
    to: (name, base) => `/builder/${base}?builder=redesign&name=${encodeURIComponent(name)}`,
  },
  design: {
    title: 'New garment from a design', sub: 'Next you upload your design (a sketch, flat, mockup or photo), and we turn it into a tech pack you can edit.',
    fallback: 'Untitled design', placeholder: 'e.g. Striped fleece',
    to: (name) => `/builder/sh-001?import=design&builder=redesign&name=${encodeURIComponent(name)}`,
  },
  photo: {
    title: 'New mockup from a photo', sub: 'Next you upload a photo of a garment, and it becomes a mockup you can edit.',
    fallback: 'Untitled mockup', placeholder: 'e.g. Check anorak',
    to: (name) => `/builder/sh-001?import=photo&builder=redesign&name=${encodeURIComponent(name)}`,
  },
  artwork: {
    title: 'New artwork', sub: 'Prints, graphics, patches and type. Add it to any garment when it is ready.',
    fallback: 'Untitled artwork', placeholder: 'e.g. Back print – Lisboa',
    to: (name) => `/builder/ts-001?builder=redesign&section=artwork&asset=new&name=${encodeURIComponent(name)}`,
  },
  labels: {
    title: 'New label set', sub: 'Neck, care and size labels, patches and hang tags.',
    fallback: 'Untitled labels', placeholder: 'e.g. Core neck and care labels',
    to: (name) => `/labels?name=${encodeURIComponent(name)}`,
  },
  packaging: {
    title: 'New packaging', sub: 'Mailers, boxes, polybags, tissue and tags.',
    fallback: 'Untitled packaging', placeholder: 'e.g. Webshop mailer',
    to: (name) => `/packaging?name=${encodeURIComponent(name)}`,
  },
};

export function isNewProjectKind(kind: string): kind is Kind { return kind in KINDS; }

/** Name the project (and pick a base for a garment), then open the editor. Used by the pop-up and the page. */
function NewProjectForm({ kind, initialBase, onCancel, onDone, titleId }: { kind: Kind; initialBase?: string | null; onCancel: () => void; onDone?: () => void; titleId: string }) {
  const navigate = useNavigate();
  const config = KINDS[kind];
  const [name, setName] = useState('');
  const [base, setBase] = useState(() => (BASES.some((b) => b.id === initialBase) ? initialBase! : BASES[0].id));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, [kind]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onDone?.();
    navigate(config.to(name.trim() || config.fallback, base));
  };

  return (
    <form className="np-form" onSubmit={submit}>
      <header className="np-head">
        <h1 id={titleId} className="cx-title">{config.title}</h1>
        <p className="cx-sub">{config.sub}</p>
      </header>

      {kind === 'garment' && (
        <fieldset className="np-field">
          <legend className="np-label">Starting garment</legend>
          <div className="np-bases" role="radiogroup" aria-label="Garment base">
            {BASES.map((b) => (
              <label key={b.id} className="np-base" data-on={b.id === base || undefined}>
                <input type="radio" name="base" value={b.id} checked={b.id === base} onChange={() => setBase(b.id)} className="sr-only" />
                <span className="np-base-stage" style={{ background: b.bg }}><img src={b.img} alt="" style={{ height: b.h * 0.8 }} /></span>
                <span className="np-base-name">{b.name}{b.id === base && <Check size={13} aria-hidden="true" />}</span>
              </label>
            ))}
          </div>
          <Link to="/create/garment" className="np-more" onClick={onCancel}>See all garments</Link>
        </fieldset>
      )}

      <label className="np-field">
        <span className="np-label">Project name</span>
        <input ref={input} className="np-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={config.placeholder} autoComplete="off" />
        <span className="np-hint">Leave it blank to call it “{config.fallback}”. You can rename it at any time.</span>
      </label>

      <div className="np-actions">
        <button type="button" className="cx-btn cx-btn-line" onClick={onCancel}>Cancel</button>
        <button type="submit" className="cx-btn cx-btn-dark">Create project <ArrowRight size={14} aria-hidden="true" /></button>
      </div>
    </form>
  );
}

/** The pop-up: opens over the current page when any "/create/new/…" link is clicked inside the app shell. */
export function NewProjectDialog({ kind, base, onClose }: { kind: Kind; base?: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="np-dialog"
      aria-labelledby="np-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <button type="button" className="np-close" aria-label="Close" onClick={onClose}><X size={16} /></button>
      <NewProjectForm kind={kind} initialBase={base} onCancel={onClose} onDone={onClose} titleId="np-title" />
    </dialog>
  );
}

/** The same step as a page, for a direct link or a new tab. */
export function NewProject() {
  const { kind = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  if (!isNewProjectKind(kind)) return <Navigate to="/create" replace />;
  return (
    <div className="cx-page cr np">
      <div className="np-wrap">
        <Link to="/create" className="cr-crumb"><ArrowLeft size={13} aria-hidden="true" /> Create</Link>
        <NewProjectForm kind={kind} initialBase={params.get('base')} onCancel={() => navigate('/create')} titleId="np-page-title" />
      </div>
    </div>
  );
}
