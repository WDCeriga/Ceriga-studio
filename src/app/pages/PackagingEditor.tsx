import {useTabletPanel,TabletPanelToggle} from '../components/builder/shell/TabletWorkspace';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { askToSaveChanges } from '../components/NativeUiLayers';
import { ArrowLeft, Check, Loader2 } from 'lucide-react';
import { PackagingPanelPreviewProvider } from '../components/builder/PackagingPanelPreviewContext';
import { PackagingStudioInspector, PackagingStudioPreview } from '../components/builder/shell/PackagingStudio';
import { PACKAGING_TOOLS, StudioWorkflowContext } from '../components/builder/shell/StudioWorkflow';
import { PackagingReview } from '../components/builder/PackagingReview';
// The shell module carries the editor chrome styles the packaging inspector and canvas are written against.
import '../components/builder/shell/BuilderShell';
import { createPackagingState, packagingTemplate, type PackagingDesign, type PackagingState } from '../data/packaging';
import { getProject, upsertProject } from '../lib/projectsDb';
import { getLocalProject } from '../lib/localProjects';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { RETURN_STATE, useEditorExit } from '../lib/navigation';
import { useStudioLight } from '../hooks/useStudioLight';
import '../../styles/packaging-editor.css';

type Status = 'loading' | 'new' | 'saved' | 'unsaved' | 'saving' | 'error';
type Mode = 'design' | 'review';

/** Saved packaging projects reuse the project store; the product id marks them as packaging, not a garment. */
const PRODUCT_ID = 'packaging';

function progressOf(design: PackagingDesign) {
  if (design.category === 'none') return 100;
  let done = 40;
  if (design.dimensionsConfirmed) done += 30;
  if (design.elements.length || design.artworkSurfaces && Object.keys(design.artworkSurfaces).length) done += 30;
  return done;
}

/**
 * Packaging Studio: polybags, mailers and boxes designed on their own, with no garment.
 * Uses the same packaging engine as the Builder's Packaging section, in its own workspace.
 */
export function PackagingEditor() {
  useStudioLight();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const projectId = params.get('projectId');
  const exit = useEditorExit(projectId ? { to: '/projects?type=packaging', label: 'Projects' } : { to: '/create', label: 'Create' });

  const [value, setValue] = useState<PackagingState>(() => createPackagingState());
  const [name, setName] = useState(() => params.get('name')?.trim() || 'Untitled packaging');
  const [status, setStatus] = useState<Status>(projectId ? 'loading' : 'new');
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<Mode>('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [limited, setLimited] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [tool, setTool] = useState<string>(PACKAGING_TOOLS[0]);
  const [selection, setSelection] = useState<string | null>(null);
  const tabletPanel=useTabletPanel(tool+'|'+mode);
  const [controlsHost, setControlsHost] = useState<HTMLElement | null>(null);
  const loadedFor = useRef<string | null>(null);

  // Reopen a saved packaging project.
  useEffect(() => {
    if (!projectId || loadedFor.current === projectId) return;
    loadedFor.current = projectId;
    let cancelled = false;
    setStatus('loading');
    const local = !isSupabaseConfigured || projectId.startsWith('local-');
    void (async () => {
      try {
        const row = local ? await getLocalProject<Record<string, unknown>>(projectId) : await getProject(projectId);
        if (cancelled) return;
        const saved = row?.state?.packagingDesign as PackagingState | undefined;
        if (!row || !saved?.designs) { setLoadError('This packaging project could not be found.'); setStatus('error'); return; }
        setValue(saved);
        setName(row.name || 'Untitled packaging');
        setStatus('saved');
      } catch {
        if (!cancelled) { setLoadError('This packaging project could not be loaded.'); setStatus('error'); }
      }
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  const design = value.designs[value.active];
  const dirty = status === 'unsaved' || status === 'saving';
  // Every change is saved automatically a moment after it is made.
  const versionRef = useRef(0);
  const createdIdRef = useRef<string | null>(null);
  const inFlightRef = useRef<Promise<string | null> | null>(null);
  const markChanged = () => { versionRef.current += 1; setStatus((s) => (s === 'loading' ? s : 'unsaved')); };

  const change = useCallback((next: PackagingState) => { setValue(next); markChanged(); }, []);
  const changeDesign = useCallback((next: PackagingDesign) => change({ ...value, designs: { ...value.designs, [value.active]: next } }), [change, value]);

  const saveOnce = useCallback(async () => {
    const version = versionRef.current;
    setStatus('saving');
    try {
      const row = await upsertProject({
        id: projectId ?? createdIdRef.current ?? undefined,
        productId: PRODUCT_ID,
        name: name.trim() || 'Untitled packaging',
        garmentType: 'packaging',
        flowType: 'packaging',
        progress: progressOf(design),
        currentStep: 1,
        state: { packagingDesign: value },
      });
      setStatus(versionRef.current === version ? 'saved' : 'unsaved');
      if (!projectId && !createdIdRef.current) {
        createdIdRef.current = row.id;
        loadedFor.current = row.id;
        setParams((prev) => { const next = new URLSearchParams(prev); next.set('projectId', row.id); return next; }, { replace: true });
      }
      return row.id;
    } catch {
      setStatus('error');
      return null;
    }
  }, [design, name, projectId, setParams, value]);
  const saveOnceRef = useRef(saveOnce);
  saveOnceRef.current = saveOnce;
  /** One save at a time, so a new project is never created twice. */
  const save = useCallback(async (): Promise<string | null> => {
    while (inFlightRef.current) await inFlightRef.current;
    const run = saveOnceRef.current();
    inFlightRef.current = run;
    try { return await run; } finally { inFlightRef.current = null; }
  }, []);
  useEffect(() => {
    if (status !== 'unsaved') return;
    const id = window.setTimeout(() => { void save(); }, 900);
    return () => window.clearTimeout(id);
  }, [status, value, name, save]);

  // Ctrl/Cmd+S saves, as in the Builder.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  // Refreshing or closing the tab saves straight away; the browser only asks if a save is still running.
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      if (status === 'unsaved') void save();
      if (inFlightRef.current || status === 'unsaved') event.preventDefault();
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, status, save]);

  const leave = (event: MouseEvent) => {
    if (!dirty) return;
    event.preventDefault();
    void (async () => {
      if (await save()) { navigate(exit.to, { state: RETURN_STATE }); return; }
      const choice = await askToSaveChanges('Your latest changes couldn’t be saved.');
      if (choice === 'stay') return;
      if (choice === 'save' && !(await save())) return;
      navigate(exit.to, { state: RETURN_STATE });
    })();
  };

  const toDelivery = async () => {
    const id = status === 'saved' && projectId ? projectId : await save();
    if (!id) { toast.error('Save your packaging before ordering.'); return; }
    setPreparing(true);
    try {
      // The factory gets the design as made, its original pictures and a drawing of every side.
      const [{ extractImages }, { packagingOrderPdf }] = await Promise.all([import('../lib/orderSnapshot'), import('../components/builder/PackagingReview')]);
      const { packed, files } = await extractImages({ packagingDesign: { ...value, designs: { [value.active]: design }, presets: [] } });
      const drawing = await packagingOrderPdf(design);
      const specifications = { schemaVersion: 3, source: 'builder', projectId: id, sizing: 'One size', imageFiles: Object.fromEntries([...files].map(([key, file]) => [key, file.name])), builderState: packed };
      navigate('/delivery', { state: { from: 'packaging', projectId: id, productName: name || 'Packaging', garmentType: 'Packaging', specifications, files: [...files.values(), drawing] } });
    } catch (error) {
      console.warn('[Packaging] order could not be prepared', error);
      toast.error('Could not prepare your packaging for the order. Try again.');
    } finally { setPreparing(false); }
  };

  const setWorkflowTool = (next: string) => { setTool(next); if (next !== 'Design') setSelection(null); setMode('design'); };

  const statusText = status === 'saving' ? 'Saving' : status === 'saved' ? 'Saved' : status === 'unsaved' ? 'Unsaved changes' : status === 'error' && !loadError ? 'Not saved' : '';

  return (
    <PackagingPanelPreviewProvider enabled>
      <StudioWorkflowContext.Provider value={{ tool, setTool: setWorkflowTool, selection, setSelection, controlsHost, setControlsHost }}>
        <div className="pk cx ceriga-builder-shell" data-tablet-portrait={tabletPanel.portrait} data-panel-expanded={tabletPanel.open} style={tabletPanel.viewportStyle} data-section="Packaging" data-tool={tool}>
          <header className="pk-top">
            <Link to={exit.to} state={RETURN_STATE} className="pk-back" onClick={leave}>
              <ArrowLeft size={14} aria-hidden="true" /> <span>{exit.label}</span>
            </Link>
            <span className="pk-sep" aria-hidden="true" />
            <label className="pk-name">
              <span className="sr-only">Packaging name</span>
              <input value={name} maxLength={80} onChange={(e) => { setName(e.target.value); markChanged(); }} />
            </label>
            <span className="pk-status" aria-live="polite" data-status={status}>
              {status === 'saving' ? <Loader2 size={12} className="pk-spin" aria-hidden="true" /> : status === 'saved' ? <Check size={12} aria-hidden="true" /> : null}
              {statusText}
            </span>
            <div className="pk-actions">
              <div className="pk-mode" role="tablist" aria-label="Workspace">
                <button type="button" role="tab" aria-selected={mode === 'design'} onClick={() => setMode('design')}>Design</button>
                <button type="button" role="tab" aria-selected={mode === 'review'} onClick={() => setMode('review')}>Review & export</button>
              </div>
              <button type="button" className="cx-btn cx-btn-line cx-btn-sm" disabled={status === 'saving' || status === 'loading' || Boolean(loadError)} onClick={() => void save()}>Save</button>
              <button type="button" className="cx-btn cx-btn-dark cx-btn-sm pk-continue" disabled={preparing || status === 'saving' || status === 'loading' || Boolean(loadError)} onClick={() => void toDelivery()}>{preparing ? 'Preparing…' : 'Continue to delivery'}</button>
            </div>
          </header>

          {loadError ? (
            <div className="pk-message">
              <strong>{loadError}</strong>
              <span>It may have been deleted, or saved in another browser.</span>
              <div>
                <Link to="/projects?type=packaging" className="cx-btn cx-btn-line cx-btn-sm">Back to projects</Link>
                <Link to="/packaging" className="cx-btn cx-btn-dark cx-btn-sm" onClick={() => { loadedFor.current = null; createdIdRef.current = null; setLoadError(''); setStatus('new'); setValue(createPackagingState()); setName('Untitled packaging'); }}>Start new packaging</Link>
              </div>
            </div>
          ) : status === 'loading' ? (
            <div className="pk-message" aria-busy="true"><Loader2 size={18} className="pk-spin" aria-hidden="true" /><span>Opening packaging</span></div>
          ) : (
            <div className="pk-grid" data-mode={mode}>
              <main className="pk-canvas builder-workspace" aria-label="Packaging canvas">
                <div className="builder-preview-persistent">
                  <PackagingStudioPreview
                    design={design}
                    onChange={changeDesign}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    limited={limited}
                    onBoundary={setLimited}
                    garmentColor="#d9d6cf"
                  />
                </div>
              </main>
              <aside className="pk-inspector builder-inspector" aria-label={mode === 'review' ? 'Review and export' : 'Packaging settings'}>
{tabletPanel.portrait&&<TabletPanelToggle open={tabletPanel.open} onToggle={tabletPanel.toggle} controls="packaging-tablet-controls" title={mode==='review'?'Review & export':'Packaging settings'}/>}
                <div id="packaging-tablet-controls" className="builder-inspector-content" hidden={!tabletPanel.open}>
                  {mode === 'review' ? (
                    <div className="pk-review">
                      <h2>Review & export</h2>
                      <p>{packagingTemplate(design.templateId).name}. Download the specification to share it, or continue to delivery to order.</p>
                      <PackagingReview design={design} />
                      <button type="button" className="cx-btn cx-btn-dark pk-review-go" disabled={status === 'saving'} onClick={() => void toDelivery()}>Continue to delivery</button>
                    </div>
                  ) : (
                    <PackagingStudioInspector value={value} onChange={change} selectedId={selectedId} onSelect={setSelectedId} onBoundary={setLimited} />
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      </StudioWorkflowContext.Provider>
    </PackagingPanelPreviewProvider>
  );
}
