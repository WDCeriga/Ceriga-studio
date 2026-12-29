import {useTabletPanel,TabletPanelToggle} from '../components/builder/shell/TabletWorkspace';
import { HangCord, LabelMaterial, LabelShadow, MaterialLayer } from '../components/builder/ItemMaterial';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { askToSaveChanges } from '../components/NativeUiLayers';
import { ArrowLeft, Check, Download, Loader2 } from 'lucide-react';
import { LabelStarts } from '../components/builder/shell/LabelStarts';
import { LabelsInspector } from '../components/builder/shell/LabelsInspector';
import { LABEL_TOOLS, StudioWorkflowContext, useStudioWorkflow } from '../components/builder/shell/StudioWorkflow';
import { EmbeddedSurfaceArtworkEditor } from '../components/builder/SurfaceArtworkEditor';
import { LabelArtwork, CareInstructionSample, showsCareSample } from '../components/builder/LabelArtwork';
import { LabelCanvasGuides, LabelGuidesToggle } from '../components/builder/shell/LabelCanvasGuides';
import { downloadLabelArtwork, downloadLabelSpecs } from '../components/builder/GarmentLabelsPanel';
// The shell module carries the editor chrome styles the label inspector and canvas are written against.
import '../components/builder/shell/BuilderShell';
import { labelWarnings, type GarmentLabel } from '../data/garmentLabels';
import { readLabelSurface, saveLabelSurface, reconcileLabelSurface } from '../lib/surfaceMigration';
import { shapePathData } from '../lib/shapeGeometry';
import { getProject, upsertProject } from '../lib/projectsDb';
import { getLocalProject } from '../lib/localProjects';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { LABELS_PRODUCT_ID } from '../lib/appOverview';
import { RETURN_STATE, useEditorExit } from '../lib/navigation';
import { useStudioLight } from '../hooks/useStudioLight';
import '../../styles/packaging-editor.css';

/** Same names the label inspector shows. */
const KIND_NAME: Record<GarmentLabel['category'], string> = { neck: 'Main label', care: 'Care label', tag: 'Sleeve / hem tag', hand: 'Hangtag' };
const TYPE_NAME: Record<GarmentLabel['category'], string> = { neck: 'Neck label', care: 'Care label', tag: 'Sleeve / hem tag', hand: 'Hang tag' };
const titleOf = (label: GarmentLabel) => label.name || KIND_NAME[label.category];
/** The sheet draws every label at one scale, so their real sizes compare. */
const PX_PER_MM = 4;

type Status = 'loading' | 'new' | 'saved' | 'unsaved' | 'saving' | 'error';
type Mode = 'design' | 'review';

/** The canvas: every label in the set, or the selected one large; in Design, the label's artwork editor. */
function LabelsCanvas({ labels, selectedId, onSelect, onChange }: { labels: GarmentLabel[]; selectedId: string | null; onSelect: (id: string | null) => void; onChange: (labels: GarmentLabel[]) => void }) {
  const workflow = useStudioWorkflow();
  const [zoomHost, setZoomHost] = useState<HTMLElement | null>(null);
  const selected = labels.find((label) => label.id === selectedId) ?? null;
  const surface = useMemo(() => (selected ? readLabelSurface(selected) : null), [selected]);

  if (selected && surface && workflow.tool === 'Design') {
    const box = surface.surface;
    // The label's real shape is drawn on the artboard and everything outside it fades, as in the Builder.
    const outline = box.outline ? (
      <svg data-label-preview-outline="" aria-hidden="true" viewBox={`0 0 ${box.width} ${box.height}`} className="h-full w-full overflow-visible">
        <path d={`M${-box.width * 6} ${-box.height * 6}H${box.width * 7}V${box.height * 7}H${-box.width * 6}Z${shapePathData({ ...box.outline, closed: true })}`} fill="#fff" fillOpacity=".88" fillRule="evenodd" />
        <path d={shapePathData({ ...box.outline, closed: true })} fill="none" stroke="#00000038" strokeWidth=".07" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    ) : undefined;
    return (
      <div className="lbx-stage">
        <EmbeddedSurfaceArtworkEditor
          key={`${selected.id}:${selected.artworkFace ?? 'front'}`}
          title="Label artwork"
          artboardFinish={<MaterialLayer width={selected!.widthMm} height={selected!.heightMm}><LabelMaterial label={selected!}/></MaterialLayer>}
          artboardBackground={<>{outline}<MaterialLayer width={selected!.widthMm} height={selected!.heightMm}><LabelShadow label={selected!}/><HangCord label={selected!}/></MaterialLayer>{showsCareSample(selected) && <svg data-editor-chrome aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${box.width} ${box.height}`}><CareInstructionSample label={selected} width={box.width} height={box.height} /></svg>}<LabelCanvasGuides label={selected} width={box.width} height={box.height} /></>}
          zoomHost={zoomHost}
          value={surface}
          selectedId={workflow.selection}
          controlsHost={workflow.controlsHost}
          onSelection={workflow.setSelection}
          onCommit={(value) => onChange(labels.map((label) => (label.id === selected.id ? saveLabelSurface(label, value) : label)))}
        />
        <div className="cx cx-canvas-toolbar canvas-dock label-canvas-dock" role="toolbar" aria-label="Label canvas controls">
          <span ref={setZoomHost} className="label-dock-zoom" onPointerDown={(event) => event.stopPropagation()} />
          <span className="cx-toolbar-sep" aria-hidden="true" />
          <LabelGuidesToggle />
        </div>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="lbx-stage lbx-single" onClick={(event) => { if (event.target === event.currentTarget) onSelect(null); }}>
        <figure>
          <svg viewBox={`0 0 ${selected.widthMm} ${selected.heightMm}`} style={{ aspectRatio: `${selected.widthMm} / ${selected.heightMm}`, ['--lbx-ar' as string]: selected.widthMm / selected.heightMm }} role="img" aria-label={`${titleOf(selected)} preview`}>
            <LabelArtwork label={selected} careSample={showsCareSample(selected)} />
          </svg>
          <figcaption>{titleOf(selected)} · {selected.widthMm} × {selected.heightMm} mm</figcaption>
        </figure>
      </div>
    );
  }

  return (
    <div className="lbx-stage">
      {labels.length ? (
        <div className="lbx-sheet" role="list" aria-label="Labels in this set">
          {labels.map((label) => (
            <button key={label.id} type="button" role="listitem" className="lbx-item" onClick={() => onSelect(label.id)} aria-label={`Edit ${titleOf(label)}`}>
              <span className="lbx-item-art">
                <svg viewBox={`0 0 ${label.widthMm} ${label.heightMm}`} width={label.widthMm * PX_PER_MM} height={label.heightMm * PX_PER_MM} aria-hidden="true"><LabelArtwork label={label} /></svg>
              </span>
              <span className="lbx-item-name">{titleOf(label)}</span>
              <span className="lbx-item-meta">{TYPE_NAME[label.category]} · {label.widthMm} × {label.heightMm} mm</span>
            </button>
          ))}
        </div>
      ) : (
        <LabelStarts onPick={(label) => { onChange([label]); onSelect(label.id); workflow.setSelection(null); workflow.setTool('Design'); }} />
      )}
    </div>
  );
}

/**
 * Labels Studio: a brand's neck, care, size and hand-tag labels, designed on their own, with no garment.
 * Uses the Builder's label engine (inspector, label artwork and its artwork editor) in its own workspace.
 */
export function LabelsEditor() {
  useStudioLight();
  const [params, setParams] = useSearchParams();
  const projectId = params.get('projectId');
  const exit = useEditorExit(projectId ? { to: '/projects?type=labels', label: 'Projects' } : { to: '/create', label: 'Create' });

  const [labels, setLabels] = useState<GarmentLabel[]>([]);
  const [name, setName] = useState(() => params.get('name')?.trim() || 'Untitled labels');
  const [status, setStatus] = useState<Status>(projectId ? 'loading' : 'new');
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<Mode>('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<string>(LABEL_TOOLS[0]);
  const [selection, setSelection] = useState<string | null>(null);
  const tabletPanel=useTabletPanel(tool+'|'+mode);
  const [controlsHost, setControlsHost] = useState<HTMLElement | null>(null);
  const [exportError, setExportError] = useState('');
  const loadedFor = useRef<string | null>(null);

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
        const saved = row?.state?.garmentLabels as GarmentLabel[] | undefined;
        if (!row || !Array.isArray(saved)) { setLoadError('This label set could not be found.'); setStatus('error'); return; }
        setLabels(saved);
        setName(row.name || 'Untitled labels');
        setStatus('saved');
      } catch {
        if (!cancelled) { setLoadError('This label set could not be loaded.'); setStatus('error'); }
      }
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  const dirty = status === 'unsaved' || status === 'saving';
  // Every change is saved automatically a moment after it is made.
  const versionRef = useRef(0);
  const createdIdRef = useRef<string | null>(null);
  const inFlightRef = useRef<Promise<string | null> | null>(null);
  const markChanged = () => { versionRef.current += 1; setStatus((s) => (s === 'loading' ? s : 'unsaved')); };
  const change = useCallback((next: GarmentLabel[]) => { setLabels(next.map(reconcileLabelSurface)); markChanged(); }, []);

  const saveOnce = useCallback(async () => {
    const version = versionRef.current;
    setStatus('saving');
    try {
      const done = labels.length > 0 && labels.every((label) => labelWarnings(label).length === 0);
      const row = await upsertProject({
        id: projectId ?? createdIdRef.current ?? undefined,
        productId: LABELS_PRODUCT_ID,
        name: name.trim() || 'Untitled labels',
        garmentType: 'labels',
        flowType: 'techpack',
        progress: labels.length ? (done ? 100 : 60) : 10,
        currentStep: 1,
        state: { garmentLabels: labels },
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
  }, [labels, name, projectId, setParams]);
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
  }, [status, labels, name, save]);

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

  const navigateTo = useNavigate();
  const leave = (event: MouseEvent) => {
    if (!dirty) return;
    event.preventDefault();
    void (async () => {
      if (await save()) { navigateTo(exit.to, { state: RETURN_STATE }); return; }
      const choice = await askToSaveChanges('Your latest changes couldn’t be saved.');
      if (choice === 'stay') return;
      if (choice === 'save' && !(await save())) return;
      navigateTo(exit.to, { state: RETURN_STATE });
    })();
  };

  const setWorkflowTool = (next: string) => { setTool(next); if (next !== 'Design') setSelection(null); setMode('design'); };
  const download = async (label: GarmentLabel) => {
    setExportError('');
    try { await downloadLabelArtwork(label); } catch { setExportError(`${titleOf(label)} could not be exported. Try again.`); }
  };

  const statusText = status === 'saving' ? 'Saving' : status === 'saved' ? 'Saved' : status === 'unsaved' ? 'Unsaved changes' : status === 'error' && !loadError ? 'Not saved' : '';
  const busy = status === 'saving' || status === 'loading' || Boolean(loadError);

  return (
    <StudioWorkflowContext.Provider value={{ tool, setTool: setWorkflowTool, selection, setSelection, controlsHost, setControlsHost }}>
      <div className="pk lbx cx ceriga-builder-shell" data-tablet-portrait={tabletPanel.portrait} data-panel-expanded={tabletPanel.open} style={tabletPanel.viewportStyle} data-section="Labels & Branding" data-tool={tool}>
        <header className="pk-top">
          <Link to={exit.to} state={RETURN_STATE} className="pk-back" onClick={leave}>
            <ArrowLeft size={14} aria-hidden="true" /> <span>{exit.label}</span>
          </Link>
          <span className="pk-sep" aria-hidden="true" />
          <label className="pk-name">
            <span className="sr-only">Label set name</span>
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
            <button type="button" className="cx-btn cx-btn-dark cx-btn-sm" disabled={busy} onClick={() => void save()}>Save</button>
          </div>
        </header>

        {loadError ? (
          <div className="pk-message">
            <strong>{loadError}</strong>
            <span>It may have been deleted, or saved in another browser.</span>
            <div>
              <Link to="/projects?type=labels" className="cx-btn cx-btn-line cx-btn-sm">Back to projects</Link>
              <Link to="/labels" className="cx-btn cx-btn-dark cx-btn-sm" onClick={() => { loadedFor.current = null; createdIdRef.current = null; setLoadError(''); setStatus('new'); setLabels([]); setName('Untitled labels'); }}>Start new labels</Link>
            </div>
          </div>
        ) : status === 'loading' ? (
          <div className="pk-message" aria-busy="true"><Loader2 size={18} className="pk-spin" aria-hidden="true" /><span>Opening labels</span></div>
        ) : (
          <div className="pk-grid" data-mode={mode}>
            <main className="pk-canvas builder-workspace" aria-label="Label canvas">
              <div className="builder-preview-persistent">
                <LabelsCanvas labels={labels} selectedId={selectedId} onSelect={setSelectedId} onChange={change} />
              </div>
            </main>
            <aside className="pk-inspector builder-inspector" aria-label={mode === 'review' ? 'Review and export' : 'Label settings'}>
{tabletPanel.portrait&&<TabletPanelToggle open={tabletPanel.open} onToggle={tabletPanel.toggle} controls="labels-tablet-controls" title={mode==='review'?'Review & export':'Label settings'}/>}
              <div id="labels-tablet-controls" className="builder-inspector-content" hidden={!tabletPanel.open}>
                {mode === 'review' ? (
                  <div className="pk-review lbx-review">
                    <h2>Review & export</h2>
                    <p>Download each label as print-ready SVG, or the specifications for the whole set. Use them on any garment.</p>
                    {labels.length ? (
                      <>
                        <ul>
                          {labels.map((label) => {
                            const warnings = labelWarnings(label);
                            return (
                              <li key={label.id}>
                                <span className="lbx-review-art"><svg viewBox={`0 0 ${label.widthMm} ${label.heightMm}`} aria-hidden="true"><LabelArtwork label={label} /></svg></span>
                                <span className="lbx-review-txt">
                                  <b>{titleOf(label)}</b>
                                  <span>{TYPE_NAME[label.category]} · {label.widthMm} × {label.heightMm} mm</span>
                                  {warnings.length > 0 && <span className="lbx-warn">{warnings[0]}</span>}
                                </span>
                                <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => void download(label)}><Download size={13} aria-hidden="true" /> SVG</button>
                              </li>
                            );
                          })}
                        </ul>
                        <button type="button" className="cx-btn cx-btn-dark pk-review-go" onClick={() => downloadLabelSpecs(labels)}><Download size={14} aria-hidden="true" /> Download specifications</button>
                        {exportError && <p role="alert" className="lbx-warn">{exportError}</p>}
                      </>
                    ) : (
                      <p className="lbx-hint">Add a label first.</p>
                    )}
                  </div>
                ) : (
                  <LabelsInspector labels={labels} selectedId={selectedId} onSelect={setSelectedId} onChange={change} />
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </StudioWorkflowContext.Provider>
  );
}
