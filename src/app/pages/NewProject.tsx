import { BackButton } from '../components/ui/BackButton';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowRight, Check, X } from 'lucide-react';
import { BASES } from '../components/create/GarmentBases';
import '../../styles/create.css';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

export type Kind = 'garment' | 'design' | 'photo' | 'artwork' | 'labels' | 'packaging';

const KINDS: Record<Kind, { titleKey: TranslationKey; subKey: TranslationKey; fallback: string; fallbackKey: TranslationKey; placeholderKey: TranslationKey; to: (name: string, base: string) => string }> = {
  garment: {
    titleKey: 'newProjectPage.garmentTitle', subKey: 'newProjectPage.garmentSub',
    fallback: 'Untitled garment', fallbackKey: 'newProjectPage.garmentFallback', placeholderKey: 'newProjectPage.garmentPlaceholder',
    to: (name, base) => `/builder/${base}?builder=redesign&name=${encodeURIComponent(name)}`,
  },
  design: {
    titleKey: 'newProjectPage.designTitle', subKey: 'newProjectPage.designSub',
    fallback: 'Untitled design', fallbackKey: 'newProjectPage.designFallback', placeholderKey: 'newProjectPage.designPlaceholder',
    to: (name) => `/studio/design-tech-pack?name=${encodeURIComponent(name)}`,
  },
  photo: {
    titleKey: 'newProjectPage.photoTitle', subKey: 'newProjectPage.photoSub',
    fallback: 'Untitled mockup', fallbackKey: 'newProjectPage.photoFallback', placeholderKey: 'newProjectPage.photoPlaceholder',
    to: (name) => `/builder/sh-001?import=photo&builder=redesign&name=${encodeURIComponent(name)}`,
  },
  artwork: {
    titleKey: 'newProjectPage.artworkTitle', subKey: 'newProjectPage.artworkSub',
    fallback: 'Untitled artwork', fallbackKey: 'newProjectPage.artworkFallback', placeholderKey: 'newProjectPage.artworkPlaceholder',
    to: (name) => `/builder/ts-001?builder=redesign&section=artwork&asset=new&name=${encodeURIComponent(name)}`,
  },
  labels: {
    titleKey: 'newProjectPage.labelsTitle', subKey: 'newProjectPage.labelsSub',
    fallback: 'Untitled labels', fallbackKey: 'newProjectPage.labelsFallback', placeholderKey: 'newProjectPage.labelsPlaceholder',
    to: (name) => `/labels?name=${encodeURIComponent(name)}`,
  },
  packaging: {
    titleKey: 'newProjectPage.packagingTitle', subKey: 'newProjectPage.packagingSub',
    fallback: 'Untitled packaging', fallbackKey: 'newProjectPage.packagingFallback', placeholderKey: 'newProjectPage.packagingPlaceholder',
    to: (name) => `/packaging?name=${encodeURIComponent(name)}`,
  },
};

export function isNewProjectKind(kind: string): kind is Kind { return kind in KINDS; }

/** Name the project (and pick a base for a garment), then open the editor. Used by the pop-up and the page. */
function NewProjectForm({ kind, initialBase, onCancel, onDone, titleId }: { kind: Kind; initialBase?: string | null; onCancel: () => void; onDone?: () => void; titleId: string }) {
  const navigate = useNavigate();
  const { t } = useCerigaTranslation();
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
        <h1 id={titleId} className="cx-title">{t(config.titleKey)}</h1>
        <p className="cx-sub">{t(config.subKey)}</p>
      </header>

      {kind === 'garment' && (
        <fieldset className="np-field">
          <legend className="np-label">{t('newProjectPage.startingGarment')}</legend>
          <div className="np-bases" role="radiogroup" aria-label={t('newProjectPage.garmentBase')}>
            {BASES.map((b) => (
              <label key={b.id} className="np-base" data-on={b.id === base || undefined}>
                <input type="radio" name="base" value={b.id} checked={b.id === base} onChange={() => setBase(b.id)} className="sr-only" />
                <span className="np-base-stage" style={{ background: b.bg }}><img src={b.img} alt="" style={{ height: b.h * 0.8 }} /></span>
                <span className="np-base-name">{b.name}{b.id === base && <Check size={13} aria-hidden="true" />}</span>
              </label>
            ))}
          </div>
          <Link to="/create/garment" className="np-more" onClick={onCancel}>{t('newProjectPage.seeAllGarments')}</Link>
        </fieldset>
      )}

      <label className="np-field">
        <span className="np-label">{t('newProjectPage.projectName')}</span>
        <input ref={input} className="np-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t(config.placeholderKey)} autoComplete="off" />
        <span className="np-hint">{t('newProjectPage.nameHint', { name: t(config.fallbackKey) })}</span>
      </label>

      <div className="np-actions">
        <button type="button" className="cx-btn cx-btn-line" onClick={onCancel}>{t('newProjectPage.cancel')}</button>
        <button type="submit" className="cx-btn cx-btn-dark">{t('newProjectPage.createProject')} <ArrowRight size={14} aria-hidden="true" /></button>
      </div>
    </form>
  );
}

/** The pop-up: opens over the current page when any "/create/new/…" link is clicked inside the app shell. */
export function NewProjectDialog({ kind, base, onClose }: { kind: Kind; base?: string | null; onClose: () => void }) {
  const { t } = useCerigaTranslation();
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
      <button type="button" className="np-close" aria-label={t('newProjectPage.close')} onClick={onClose}><X size={16} /></button>
      <NewProjectForm kind={kind} initialBase={base} onCancel={onClose} onDone={onClose} titleId="np-title" />
    </dialog>
  );
}

/** The same step as a page, for a direct link or a new tab. */
export function NewProject() {
  const { t } = useCerigaTranslation();
  const { kind = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  if (!isNewProjectKind(kind)) return <Navigate to="/create" replace />;
  return (
    <div className="cx-page cr np">
      <div className="np-wrap">
        <BackButton to="/create" className="cr-back">{t('newProjectPage.create')}</BackButton>
        <NewProjectForm kind={kind} initialBase={params.get('base')} onCancel={() => navigate('/create')} titleId="np-page-title" />
      </div>
    </div>
  );
}
