import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { ALL_GARMENT_CATEGORIES, DEFAULT_MATERIALS, GARMENT_STYLE_PRESETS, type CompleteManufacturerProfile, type GarmentCategory, type GarmentDetail } from '../../../data/manufacturerOnboardingTypes';
import { createGarmentDetail, garmentDraftError, garmentReviewError, getGarmentSuggestions, initializeGarmentDetails, isGarmentConfirmed, isManufacturerFit } from '../../../data/manufacturerGarmentDefaults';
import { getProfileStorageKey } from '../../../data/manufacturerOnboardingStore';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../../../components/ui/sheet';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import './compact-garment-capabilities.css';

type ChoiceField = 'styles' | 'materials' | 'constructionDetails';
const customKey = { styles: 'customStyles', materials: 'customMaterials', constructionDetails: 'customConstructionDetails' } as const;
const clone = (detail: GarmentDetail): GarmentDetail => structuredClone(detail);
const fingerprint = (detail?: GarmentDetail) => JSON.stringify(detail ?? null);

function GarmentChoices({ title, choices, selected, onToggle, onAdd, fitGuard = false }: { title: string; choices: string[]; selected: string[]; onToggle: (value: string) => void; onAdd: (value: string) => void; fitGuard?: boolean }) {
  const { t, label } = useCerigaTranslation();
  const [all, setAll] = useState(false), [adding, setAdding] = useState(false), [value, setValue] = useState(''), [error, setError] = useState('');
  const options = [...new Set([...selected, ...choices])], visible = all ? options : selected.length ? selected : options.slice(0, 5);
  const add = () => { const clean = value.trim(); if (!clean) return; if (fitGuard && isManufacturerFit(clean)) { setError(t('garmentList.fitCovered')); return; } onAdd(clean); setValue(''); setError(''); setAdding(false); };
  return <fieldset className="garment-choice-card"><legend>{title}</legend><div className="garment-choice-chips">{visible.map(option => <button key={option} type="button" aria-pressed={selected.includes(option)} onClick={() => onToggle(option)}>{selected.includes(option) && <Check size={13} aria-hidden="true" />}{label(option)}</button>)}</div><div className="garment-choice-tools">{options.length > visible.length || all ? <button type="button" onClick={() => setAll(v => !v)}>{all ? t('garmentList.showSelected') : t('garmentList.viewAll', { count: options.length })}</button> : null}<button type="button" onClick={() => setAdding(v => !v)} aria-expanded={adding}><Plus size={13} aria-hidden="true" />{t('garmentList.addCustom')}</button></div>{adding && <div className="garment-custom-entry"><input autoFocus aria-label={t('garmentList.customOption', { field: title })} maxLength={150} value={value} onChange={event => setValue(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add(); } }} /><button type="button" disabled={!value.trim()} onClick={add}>{t('garmentList.add')}</button></div>}{error && <p role="alert">{error}</p>}</fieldset>;
}

export function CompactGarmentCapabilities({ profile, onChange, errors = {} }: { profile: CompleteManufacturerProfile; onChange: (patch: Partial<CompleteManufacturerProfile>) => void; errors?: Record<string, string> }) {
  const { t, label } = useCerigaTranslation();
  const [search, setSearch] = useState(''), [category, setCategory] = useState<GarmentCategory | null>(null), [draft, setDraft] = useState<GarmentDetail | null>(null), [error, setError] = useState(''), [discard, setDiscard] = useState(false), [review, setReview] = useState(false), [notice, setNotice] = useState('');
  const scopeOwner = useRef(getProfileStorageKey()), reviewOwner = useRef('');
  const original = useRef(''), owner = useRef(''), selectAll = useRef<HTMLInputElement>(null), keepEditing = useRef<HTMLButtonElement>(null);
  const categories = [...new Set([...ALL_GARMENT_CATEGORIES, ...profile.garments])], selected = profile.garments, pending = selected.filter(cat => !isGarmentConfirmed(profile.garmentDetails[cat])), confirmed = selected.length - pending.length;
  const filtered = categories.filter(cat => !search.trim() || label(cat).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) || cat.toLowerCase().includes(search.trim().toLowerCase()));
  const dirty = draft !== null && fingerprint(draft) !== original.current;
  useEffect(() => { if (selectAll.current) selectAll.current.indeterminate = selected.length > 0 && selected.length < categories.length; }, [selected.length, categories.length]);
  useEffect(() => { if (discard) keepEditing.current?.focus(); }, [discard]);
  const weight = (detail?: GarmentDetail) => detail?.minGsm !== undefined && detail.maxGsm !== undefined ? `${detail.minGsm}–${detail.maxGsm} GSM` : detail?.minGsm !== undefined ? `≥ ${detail.minGsm} GSM` : detail?.maxGsm !== undefined ? `≤ ${detail.maxGsm} GSM` : t('garmentList.notSpecified');
  const open = (cat: GarmentCategory, detail = profile.garmentDetails[cat] ?? createGarmentDetail(cat)) => { if (scopeOwner.current !== getProfileStorageKey()) { setNotice(t('garmentList.conflict')); return; } original.current = fingerprint(detail); owner.current = getProfileStorageKey(); setDraft(clone(detail)); setCategory(cat); setError(''); setDiscard(false); };
  const close = () => { setCategory(null); setDraft(null); setError(''); setDiscard(false); };
  const toggle = (cat: GarmentCategory) => {
    if (scopeOwner.current !== getProfileStorageKey()) { setNotice(t('garmentList.conflict')); return; }
    setNotice(''); const wasSelected = selected.includes(cat), garments = wasSelected ? selected.filter(value => value !== cat) : [...selected, cat], garmentDetails = initializeGarmentDetails(garments, profile.garmentDetails);
    onChange({ garments, garmentDetails }); if (!wasSelected) open(cat, garmentDetails[cat]);
  };
  const update = (patch: Partial<GarmentDetail>) => { setError(''); setDiscard(false); setDraft(previous => previous ? { ...previous, ...patch, confirmed: false } : previous); };
  const toggleChoice = (field: ChoiceField, value: string) => {
    if (!draft) return; const key = customKey[field], values = [...new Set([...(draft[field] ?? []), ...(draft[key] ?? [])])], chosen = values.includes(value);
    update({ [field]: chosen ? values.filter(item => item !== value) : [...values, value], ...(chosen && draft[key]?.includes(value) ? { [key]: draft[key]!.filter(item => item !== value) } : {}) });
  };
  const addChoice = (field: ChoiceField, value: string) => { if (!draft) return; const key = customKey[field]; update({ [field]: [...new Set([...(draft[field] ?? []), value])], [key]: [...new Set([...(draft[key] ?? []), value])] }); };
  const save = () => {
    if (!category || !draft) return;
    if (owner.current !== getProfileStorageKey() || !selected.includes(category) || fingerprint(profile.garmentDetails[category]) !== original.current) { setError(t('garmentList.conflict')); return; }
    const invalid = garmentDraftError(draft); if (invalid) { setError(label(invalid)); return; }
    const saved = { ...draft, confirmed: draft.confirmed === true && !garmentReviewError(draft) };
    onChange({ garmentDetails: { ...profile.garmentDetails, [category]: saved } }); close();
  };
  const confirmReviewed = () => {
    if (reviewOwner.current !== getProfileStorageKey() || scopeOwner.current !== getProfileStorageKey()) { setReview(false); setNotice(t('garmentList.conflict')); return; }
    const targets = selected.filter(cat => !isGarmentConfirmed(profile.garmentDetails[cat]));
    if (targets.some(cat => garmentReviewError(profile.garmentDetails[cat]))) return;
    const details = { ...profile.garmentDetails }; for (const cat of targets) details[cat] = { ...details[cat], confirmed: true };
    onChange({ garmentDetails: details }); setReview(false); setNotice(t('garmentList.confirmationSaved'));
  };
  const defaults = category ? getGarmentSuggestions(category) : null;
  return <div className="compact-garments">
    <p className="compact-garment-summary"><strong>{t('garmentList.selected', { count: selected.length })}</strong><span>·</span><span>{t('garmentList.confirmedCount', { count: confirmed })}</span><span>·</span><strong>{t('garmentList.reviewCount', { count: pending.length })}</strong></p>
    <label className="compact-garment-search"><span className="sr-only">{t('garmentList.search')}</span><input type="search" value={search} placeholder={t('garmentList.search')} onChange={event => setSearch(event.target.value)} /></label>
    {errors.garments && <p role="alert" className="compact-garment-error">{label(errors.garments)}</p>}
    <div className="compact-garment-table-wrap"><table className="compact-garment-table"><thead><tr><th><input ref={selectAll} type="checkbox" aria-label={t('garmentList.selectAll')} checked={selected.length === categories.length} onChange={event => { if (scopeOwner.current !== getProfileStorageKey()) return; const garments = event.target.checked ? categories : []; onChange({ garments, garmentDetails: initializeGarmentDetails(garments, profile.garmentDetails) }); setNotice(''); }} /></th><th scope="col">{t('garmentList.garment')}</th><th scope="col" className="garment-styles-column">{t('garmentList.styles')}</th><th scope="col" className="garment-weight-column">{t('garmentList.weight')}</th><th scope="col">{t('garmentList.status')}</th><th scope="col"><span className="sr-only">{t('garmentList.edit')}</span></th></tr></thead><tbody>{filtered.map(cat => {
      const produces = selected.includes(cat), detail = profile.garmentDetails[cat], ready = produces && isGarmentConfirmed(detail), styles = [...new Set([...(detail?.styles ?? []), ...(detail?.customStyles ?? [])])].filter(value => !isManufacturerFit(value)).length;
      return <tr key={cat} data-selected={produces}><td><input type="checkbox" checked={produces} aria-label={t('garmentList.produces', { garment: label(cat) })} onChange={() => toggle(cat)} /></td><th scope="row"><button type="button" disabled={!produces} onClick={() => open(cat)}>{label(cat)}</button><small className="garment-mobile-summary">{produces ? weight(detail) : t('garmentList.notSelected')}</small></th><td className="garment-styles-column">{produces && styles ? t('garmentList.stylesCount', { count: styles }) : '—'}</td><td className="garment-weight-column">{produces ? weight(detail) : '—'}</td><td><span className={produces && !ready ? 'garment-review-status' : 'garment-neutral-status'}>{!produces ? t('garmentList.notSelected') : ready ? t('garmentList.confirmed') : t('garmentList.review')}</span></td><td><button className="garment-edit-button" type="button" disabled={!produces} aria-label={t('garmentList.editGarment', { garment: label(cat) })} onClick={() => open(cat)}><Pencil size={14} aria-hidden="true" /><span>{t('garmentList.edit')}</span></button></td></tr>;
    })}</tbody></table>{!filtered.length && <p className="compact-garment-empty">{t('garmentList.noResults')}</p>}</div>
    <div className="compact-garment-footer"><button type="button" className="setup-primary" disabled={!pending.length} onClick={() => { if (scopeOwner.current !== getProfileStorageKey()) { setNotice(t('garmentList.conflict')); return; } reviewOwner.current = getProfileStorageKey(); setReview(true); }}>{pending.length ? t('garmentList.reviewAndConfirm', { count: pending.length }) : t('garmentList.allReviewed')}</button><p>{t('garmentList.reviewHint')}</p></div>{notice && <p role="status">{notice}</p>}

    <Sheet open={category !== null} onOpenChange={value => { if (!value) { if (dirty) setDiscard(true); else close(); } }}><SheetContent side="right" className="garment-editor"><SheetHeader><SheetTitle>{t('garmentList.editGarment', { garment: category ? label(category) : '' })}</SheetTitle><SheetDescription>{t('garmentList.changesApply', { garment: category ? label(category) : '' })}</SheetDescription></SheetHeader>
      {draft && category && defaults && <div className="garment-editor-body">
        <GarmentChoices key={category + ':styles'} title={t('garmentList.styles')} choices={[...new Set([...defaults.styles, ...(GARMENT_STYLE_PRESETS[category] ?? []), ...(draft.customStyles ?? [])])].filter(value => !isManufacturerFit(value))} selected={[...new Set([...(draft.styles ?? []), ...(draft.customStyles ?? [])])].filter(value => !isManufacturerFit(value))} onToggle={value => toggleChoice('styles', value)} onAdd={value => addChoice('styles', value)} fitGuard />
        <section className="garment-choice-card"><h3>{t('garmentList.mainWeight')}</h3><div className="garment-weight-inputs"><label>{t('garmentList.minGsm')}<input type="number" min="1" step="any" value={draft.minGsm ?? ''} onChange={event => update({ minGsm: event.target.value === '' ? undefined : Number(event.target.value) })} /></label><label>{t('garmentList.maxGsm')}<input type="number" min="1" step="any" value={draft.maxGsm ?? ''} onChange={event => update({ maxGsm: event.target.value === '' ? undefined : Number(event.target.value) })} /></label></div><p>{t('garmentList.weightHint')}</p></section>
        <GarmentChoices key={category + ':materials'} title={t('garmentList.fabrics')} choices={[...new Set([...defaults.materials, ...DEFAULT_MATERIALS, ...(draft.customMaterials ?? [])])]} selected={[...new Set([...(draft.materials ?? []), ...(draft.customMaterials ?? [])])]} onToggle={value => toggleChoice('materials', value)} onAdd={value => addChoice('materials', value)} />
        <GarmentChoices key={category + ':construction'} title={t('garmentList.construction')} choices={[...new Set([...(defaults.constructionDetails ?? []), 'Flatlock stitching', ...(draft.customConstructionDetails ?? [])])]} selected={[...new Set([...(draft.constructionDetails ?? []), ...(draft.customConstructionDetails ?? [])])]} onToggle={value => toggleChoice('constructionDetails', value)} onAdd={value => addChoice('constructionDetails', value)} />
        <label className="garment-review-checkbox"><input type="checkbox" checked={draft.confirmed === true} disabled={!!garmentReviewError(draft)} onChange={event => setDraft({ ...draft, confirmed: event.target.checked })} /><span>{t('garmentList.reviewedDeclaration')}</span></label>{garmentReviewError(draft) && <p className="garment-editor-hint">{label(garmentReviewError(draft)!)}</p>}
      </div>}
      <SheetFooter className="garment-editor-footer">{error && <p role="alert">{error}</p>}{discard ? <div className="garment-discard" role="alert"><p>{t('garmentList.discardQuestion')}</p><button ref={keepEditing} type="button" onClick={() => setDiscard(false)}>{t('garmentList.keepEditing')}</button><button type="button" onClick={close}>{t('garmentList.discard')}</button></div> : <><p>{t('garmentList.reviewHint')}</p><div><button type="button" onClick={close}>{t('garmentList.cancel')}</button><button type="button" className="garment-save-button" disabled={!dirty} onClick={save}>{t('garmentList.save')}</button></div></>}</SheetFooter>
    </SheetContent></Sheet>

    <Dialog open={review} onOpenChange={setReview}><DialogContent className="garment-review-dialog"><DialogHeader><DialogTitle>{t('garmentList.reviewAndConfirm', { count: pending.length })}</DialogTitle><DialogDescription>{t('garmentList.reviewedDeclaration')}</DialogDescription></DialogHeader><ul>{pending.map(cat => <li key={cat}><strong>{label(cat)}</strong><span>{weight(profile.garmentDetails[cat])}</span><span>{(profile.garmentDetails[cat]?.materials ?? []).map(label).join(', ')}</span>{garmentReviewError(profile.garmentDetails[cat]) && <p role="alert">{label(garmentReviewError(profile.garmentDetails[cat])!)}</p>}</li>)}</ul><DialogFooter><button type="button" onClick={() => setReview(false)}>{t('garmentList.cancel')}</button><button type="button" className="garment-save-button" disabled={!pending.length || pending.some(cat => !!garmentReviewError(profile.garmentDetails[cat]))} onClick={confirmReviewed}>{t('garmentList.confirmReviewed')}</button></DialogFooter></DialogContent></Dialog>
  </div>;
}
