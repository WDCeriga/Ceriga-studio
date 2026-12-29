import { useEffect, useRef, useState } from 'react';
import { Dices, ImagePlus, Minus, Plus } from 'lucide-react';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import { BACKDROP_ARTS, BACKDROP_EDGES, BACKDROP_EXTRAS, BACKDROP_LOOKS, BACKDROP_RANGES, BACKDROP_SURFACES, backdropLayer, defaultBackdrop, drawBackdrop, putBackdrop, readyBackdrop, type BackdropArt, type BackdropSettings } from '../../../lib/canvasBackdrop';
import { creasesOf, writePicture } from '../../../lib/surfaceTexture';
import { CreaseControls, Slide } from './CreaseControls';
import { readArtworkUploads } from '../../../lib/readArtworkUploads';
import type { useAssetWorkspace } from './useAssetWorkspace';

type Workspace = ReturnType<typeof useAssetWorkspace>;
type Range = keyof typeof BACKDROP_RANGES;

let lookPictures: Record<string, string> | null = null;
/** The real background drawn small, so the tile is what you get. Drawn once, a few at a time. */
function useLookPictures() {
  const [pictures, setPictures] = useState(lookPictures ?? {});
  useEffect(() => {
    if (lookPictures) return;
    let cancelled = false; const drawn: Record<string, string> = {}, queue = [...BACKDROP_LOOKS];
    const next = () => { if (cancelled) return; for (const item of queue.splice(0, 4)) drawn[item.id] = drawBackdrop(100, 100, item.settings, 112).toDataURL('image/png'); setPictures({ ...drawn }); if (queue.length) setTimeout(next, 0); else lookPictures = drawn; };
    const timer = setTimeout(next, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);
  return pictures;
}

/** Photos are kept no larger than the background can show, so saved artwork stays light. */
async function readPicture(file: File) {
  const [source] = await readArtworkUploads([file]), image = new Image(); image.src = source!; await image.decode();
  const ratio = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext('2d')!; context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.imageSmoothingQuality = 'high'; context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return writePicture(canvas, true);
}

export function CanvasBackdropControls({ workspace }: { workspace: Workspace }) {
  const project = workspace.project, looks = useLookPictures(), upload = useRef<HTMLInputElement>(null), dragStart = useRef<NonNullable<Workspace['project']>['elements'] | null>(null), latest = useRef(0), [error, setError] = useState('');
  if (!project) return null;
  const layer = backdropLayer(project.elements), settings = layer?.canvasBackdrop ?? defaultBackdrop(), uses = (BACKDROP_ARTS.find(item => item.id === settings.art)?.uses ?? []) as readonly string[];
  /** While dragging, a small quick drawing; on release the full one, as a single undo step. */
  const write = async (next: BackdropSettings, draft = false) => {
    const ticket = ++latest.current;
    try {
      await readyBackdrop(next);
      if (ticket !== latest.current) return;
      const elements = dragStart.current ?? project.elements;
      if (draft) { dragStart.current = elements; workspace.changeProject({ elements: putBackdrop(elements, project, next, true) }, undefined, { transient: true }); return; }
      if (dragStart.current) { workspace.changeProject({ elements: dragStart.current }, undefined, { transient: true }); dragStart.current = null; }
      workspace.changeProject({ elements: putBackdrop(elements, project, next) }); setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'That background could not be drawn.'); }
  };
  const set = (patch: Partial<BackdropSettings>, draft = false) => void write({ ...settings, ...patch }, draft);
  const setArt = (art: BackdropArt) => { if (art === 'picture' && !settings.picture) { upload.current?.click(); return; } set({ art, ...(art === 'solid' || art === 'picture' || settings.colours.length > 1 ? {} : { colours: [...settings.colours, '#141414'] }) }); };
  const slider = (key: Range, label: string, step = 1, unit = '') => { const [min, max] = BACKDROP_RANGES[key]; return <label key={key} className="as-slide"><span>{label}</span><input type="range" aria-label={`Background ${label.toLowerCase()}`} min={min} max={max} step={step} value={settings[key]} onChange={event => set({ [key]: Number(event.target.value) }, true)} onPointerUp={event => set({ [key]: Number(event.currentTarget.value) })} onKeyUp={event => { if (dragStart.current) set({ [key]: Number(event.currentTarget.value) }); }} onBlur={event => { if (dragStart.current) set({ [key]: Number(event.currentTarget.value) }); }} /><output>{settings[key]}{unit}</output></label>; };
  const extra = (key: keyof typeof BACKDROP_EXTRAS, label: string, name: string, step = 1, unit = '') => { const [min, max, normal] = BACKDROP_EXTRAS[key]; return <Slide label={label} name={`Background ${name}`} min={min} max={max} step={step} unit={unit} value={settings[key] ?? normal} onChange={(value, draft) => set({ [key]: value }, draft)} />; };
  const chips = <T extends string>(label: string, items: readonly { id: T; label: string }[], value: T, pick: (id: T) => void) => <div className="as-chips" role="group" aria-label={label}>{items.map(item => <button key={item.id} type="button" aria-pressed={value === item.id} onClick={() => pick(item.id)}>{item.label}</button>)}</div>;
  const few = settings.art === 'solid' || settings.art === 'picture' && !settings.tint ? 1 : 2, showColours = settings.art !== 'picture' || settings.tint;
  return <section className="as-backdrop" aria-label="Background design">
    <div className="as-looks" role="group" aria-label="Background looks">{BACKDROP_LOOKS.map(item => <button key={item.id} type="button" aria-label={item.label} onClick={() => void write({ ...item.settings, colours: [...item.settings.colours], ...(settings.picture ? { picture: settings.picture } : {}) })}>{looks[item.id] && <img alt="" src={looks[item.id]} />}</button>)}</div>
    <h4>Style</h4>
    {chips('Background style', BACKDROP_ARTS, settings.art, setArt)}
    <input ref={upload} type="file" accept="image/*" hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readPicture(file).then(picture => write({ ...settings, art: 'picture', picture, scale: 100, softness: 0 })).catch(() => setError('That picture could not be opened.')); }} />
    {settings.art === 'picture' && <div className="as-row"><button type="button" className="as-small" onClick={() => upload.current?.click()}><ImagePlus size={13} />Change picture</button><button type="button" className="as-small" aria-pressed={Boolean(settings.tint)} onClick={() => set({ tint: !settings.tint, ...(settings.colours.length < 2 ? { colours: [...settings.colours, '#f3eadb'] } : {}) })}>Use my colours</button></div>}
    {showColours && <><h4>Colours</h4><div className="as-inks">{settings.colours.map((colour, index) => <AdvancedColorPopover key={index} value={colour} onChange={value => set({ colours: settings.colours.map((item, i) => i === index ? value : item) })} contentClassName="as-colour-panel"><button type="button" aria-label={`Background colour ${index + 1}`} style={{ background: colour }} /></AdvancedColorPopover>)}
      {settings.art !== 'solid' && settings.colours.length < 5 && <button type="button" className="as-ink-edit" aria-label="Add a colour" onClick={() => set({ colours: [...settings.colours, settings.colours[0]!] })}><Plus size={13} /></button>}
      {settings.colours.length > few && <button type="button" className="as-ink-edit" aria-label="Remove the last colour" onClick={() => set({ colours: settings.colours.slice(0, -1) })}><Minus size={13} /></button>}</div></>}
    {uses.length > 0 && <div className="as-slides">
      {uses.includes('scale') && slider('scale', 'Size', 1, '%')}{uses.includes('angle') && slider('angle', 'Angle', 1, '°')}{uses.includes('position') && <>{slider('x', 'Across', 1, '%')}{slider('y', 'Down', 1, '%')}</>}{uses.includes('softness') && slider('softness', settings.art === 'picture' ? 'Blur' : 'Softness', 1, '%')}{uses.includes('warp') && slider('warp', 'Bend', 1, '%')}
    </div>}
    <h4>Surface</h4>
    {chips('Background surface', BACKDROP_SURFACES, settings.surface, surface => set({ surface, ...(surface === 'smooth' ? { creases: undefined } : {}) }))}
    <div className="as-slides">{settings.surface !== 'smooth' && slider('surfaceAmount', 'Strength', 1, '%')}{settings.surface !== 'smooth' && settings.surface !== 'creases' && extra('surfaceScale', 'Size', 'surface size', .1)}</div>
    {settings.surface !== 'smooth' && <CreaseControls name="Background" creases={creasesOf(settings.surface, settings.creases, settings.seed + 5)} onChange={(creases, draft) => set({ creases }, draft)} />}
    <h4>Grain</h4>
    <div className="as-slides">{slider('grain', 'Amount', 1, '%')}{settings.grain > 0 && <>{slider('grainSize', 'Size', .1)}{extra('grainPatchy', 'Clumping', 'grain clumping', 1, '%')}{extra('grainColour', 'Colour specks', 'grain colour specks', 1, '%')}</>}</div>
    <h4>Edges</h4>
    {chips('Background edges', BACKDROP_EDGES, settings.edge, edge => set({ edge }))}
    {settings.edge !== 'none' && <div className="as-slides">{slider('edgeAmount', 'Depth', 1, '%')}</div>}
    <div className="as-row">{(settings.art !== 'picture' || settings.surface !== 'smooth' || settings.grain > 0) && <button type="button" className="as-small" onClick={() => set({ seed: (settings.seed + 1) % 1000000 })}><Dices size={13} />New variation</button>}{settings.colours.length > 1 && settings.art !== 'picture' && <button type="button" className="as-small" onClick={() => set({ colours: [...settings.colours.slice(1), settings.colours[0]!] })}>Swap colours</button>}</div>
    {error && <p role="alert" className="as-error">{error}</p>}
  </section>;
}
