import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Download, Layers, Minus, Plus, X } from 'lucide-react';
import type { DesignElement } from '../../PrintStudioEditor';
import { ArtworkSurfaceContext } from '../../printsStudio/ArtworkSurfaceContext';
import { useAssetWorkspaceContext } from '../../printsStudio/AssetWorkspace';
import { usePrintsStudio } from '../../printsStudio/PrintsStudioContext';
import { StudioNumber, StudioRange } from '../../shell/StudioControls';
import { friendlyError } from '../../../../lib/friendlyError';
import { printColours } from '../../../../lib/printColours';
import { DEFAULT_FILM, exposeFilm, filmDpi, platesOf, proofPixels, type FilmMode, type FilmSettings } from '../../../../lib/printSeparations';
import type { PrintSource } from '../../../../lib/printFiles';
import { getArtworkScene } from '../state/scene';
import '../../tech-pack-export.css';
import './print-files.css';

const MODES: [FilmMode, string, string][] = [['solid', 'Solid', 'Clean edges, for flat colours.'], ['dots', 'Dots', 'Fades print as dots.'], ['soft', 'Grey tones', 'For printers who add their own dots.']];
/** Artwork from the studio has no garment yet, so it starts at a usual chest print. */
const CHEST_PRINT_CM = 28;
let lastFilm: FilmSettings = DEFAULT_FILM;
const isDark = (colour: string) => [1, 3, 5].reduce((sum, at, i) => sum + parseInt(colour.slice(at, at + 2), 16) * [.299, .587, .114][i], 0) < 140;

export function PrintFilesButton({ elements, title }: { elements: DesignElement[]; title?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="studio-outline-action cx-print-files-open" onClick={() => setOpen(true)}><Layers size={15} />Make print files</button>
    {open && <PrintFilesDialog elements={elements} title={title ?? elements[0]?.layerName ?? 'Artwork'} onClose={() => setOpen(false)} />}</>;
}

function PrintFilesDialog({ elements, title, onClose }: { elements: DesignElement[]; title: string; onClose: () => void }) {
  const studio = usePrintsStudio(), surface = useContext(ArtworkSurfaceContext), project = useAssetWorkspaceContext()?.project;
  const unitsPerCm = surface ? surface.surface.units === 'cm' ? 1 : 10 : project ? 0 : studio.unitsPerCm;
  const [source, setSource] = useState<PrintSource>(), [width, setWidth] = useState(CHEST_PRINT_CM), [count, setCount] = useState<number>(), [left, setLeft] = useState<string[]>([]);
  const [film, setFilm] = useState(lastFilm), [base, setBase] = useState(false), [show, setShow] = useState(-1), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null), lib = useRef<typeof import('../../../../lib/printFiles')>(undefined);
  const [inkNames, setInkNames] = useState<Record<string, string>>({});
  const scene = getArtworkScene().surfaceColour, ground = !surface && !project && /^#[0-9a-f]{6}$/i.test(scene ?? '') ? scene : undefined;
  // The design is read once: this window opens on it as it is now.
  useEffect(() => {
    let live = true;
    void import('../../../../lib/printFiles').then(async module => {
      lib.current = module;
      const read = await module.readArtwork(elements, module.previewScale); if (!live) return;
      setSource(read); if (unitsPerCm) setWidth(read.unitsWide / unitsPerCm);
      setBase(read.plates ? read.plates.some(plate => plate.base) : Boolean(ground && isDark(ground)));
    }).catch(reason => { if (live) setError(friendlyError(reason, 'The artwork could not be read. Close this and try again.')); });
    return () => { live = false; };
  }, []);
  const found = useMemo(() => source && !source.plates ? printColours(source.data, count) : undefined, [source, count]);
  const colours = useMemo(() => found && lib.current ? lib.current.namedColours(found.colours, left) : [], [found, left]);
  const sheet = useMemo(() => source && { width: source.width, height: source.height, widthMm: width * 10 }, [source, width]);
  const raw = useMemo(() => source && platesOf({ sheet: { width: source.width, height: source.height, widthMm: 280 }, base, ...(source.plates ? { plates: source.plates } : { picture: { data: source.data, colours } }) }), [source, colours, base]);
  const films = useMemo(() => sheet && raw?.map(plate => ({ ...plate, film: exposeFilm(plate.cover, sheet, film) })), [raw, sheet, film]);
  const shown = films?.[show] ? show : -1, height = source ? width * source.unitsHigh / source.unitsWide : 0;
  useEffect(() => {
    if (!canvas.current || !films || !sheet) return;
    const picture = shown < 0 ? proofPixels(films, sheet.width, sheet.height) : proofPixels([{ colour: '#111111', film: films[shown].film }], sheet.width, sheet.height, '#ffffff');
    canvas.current.width = sheet.width; canvas.current.height = sheet.height;
    canvas.current.getContext('2d')!.putImageData(new ImageData(picture as Uint8ClampedArray<ArrayBuffer>, sheet.width, sheet.height), 0, 0);
  }, [films, sheet, shown]);
  const change = (patch: Partial<FilmSettings>) => setFilm(value => lastFilm = { ...value, ...patch });
  const save = async () => {
    if (!source || !lib.current) return;
    setBusy(true); setError('');
    try {
      const file = await lib.current.printFilesZip({ title, elements, widthCm: width, preview: source, colours, film, base, ground, inkNames });
      const url = URL.createObjectURL(file.blob), link = document.createElement('a'); link.href = url; link.download = file.fileName; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (reason) { setError(friendlyError(reason, 'The print files could not be made. Try again.')); }
    setBusy(false);
  };
  const dpi = filmDpi(width * 10, height * 10);
  return <Dialog.Root open onOpenChange={value => { if (!value && !busy) onClose(); }}><Dialog.Portal><Dialog.Overlay className="tp-backdrop cx-print-files-back" />
    <Dialog.Content className="tp-dialog cx-print-files" aria-describedby={undefined} onKeyDown={event => event.stopPropagation()}>
      <header className="tp-head"><div><Dialog.Title asChild><h2>Print files</h2></Dialog.Title><p>One page for each ink, at real size, with marks to line them up.</p></div><Dialog.Close className="cx-print-files__close" aria-label="Close" disabled={busy}><X size={16} /></Dialog.Close></header>
      <div className="cx-print-files__body">
        <div className="cx-print-files__view" style={{ background: shown < 0 ? ground ?? '#f5f5f4' : '#fff' }}>{source ? <canvas ref={canvas} role="img" aria-label={shown < 0 ? 'All inks together' : `${films![shown].name} film`} /> : !error && <p role="status">Reading the artwork…</p>}</div>
        <div className="cx-print-files__side">
          {source && films && <>
            <div className="cx-print-files__plates" role="group" aria-label="Show">
              <button type="button" aria-pressed={shown < 0} onClick={() => setShow(-1)}><i className="is-all" /><span>All inks</span></button>
              {films.map((plate, i) => <button key={i} type="button" aria-pressed={shown === i} onClick={() => setShow(i)}><i style={{ background: plate.colour }} /><span>{inkNames[plate.colour]?.trim() || plate.name}</span><small>{plate.colour.toUpperCase()}</small></button>)}
            </div>
            {shown >= 0 && !films[shown].base && <label className="cx-print-files__name"><span>Ink name</span><input aria-label="Ink name" maxLength={40} placeholder="Your printer’s ink number" value={inkNames[films[shown].colour] ?? ''} onChange={event => setInkNames(value => ({ ...value, [films[shown].colour]: event.target.value }))} /></label>}
            {!source.plates && <section><div className="cx-inks__count"><span>{colours.length} colour{colours.length === 1 ? '' : 's'} found</span>
              <button type="button" aria-label="Fewer colours" disabled={colours.length < 2} onClick={() => { setCount(colours.length - 1); setShow(-1); }}><Minus size={14} /></button>
              <button type="button" aria-label="More colours" disabled={(count ?? colours.length) >= 8} onClick={() => { setCount(Math.min(8, Math.max(count ?? 0, colours.length) + 1)); setShow(-1); }}><Plus size={14} /></button></div>
              <div className="cx-inks__found" role="group" aria-label="Colours to print">{colours.map(item => <button key={item.colour} type="button" aria-pressed={item.keep} onClick={() => { setShow(-1); setLeft(value => item.keep ? [...value, item.colour] : value.filter(colour => colour !== item.colour)); }}><i style={{ background: item.colour }} /><span>{item.name.replace(' ink', '')}</span></button>)}</div>
              <p className="artwork-library-hint">Tap a colour to leave it out, such as one the garment already shows.</p></section>}
            <label className="studio-switch"><span>White base for dark garments</span><input type="checkbox" checked={base} onChange={event => { setBase(event.target.checked); setShow(-1); }} /></label>
            {films.filter(plate => !plate.base).length > 1 && <section><h3>Overlap</h3><div className="artwork-level-choices" role="group" aria-label="Overlap">{([[0, 'None'], [.15, 'Fine'], [.3, 'Wide']] as const).map(([trap, label]) => <button key={label} type="button" aria-pressed={(film.trap ?? 0) === trap} onClick={() => change({ trap })}>{label}</button>)}</div>
              <p className="artwork-library-hint">Lighter inks slip under darker ones, so no gap shows if the press shifts.</p></section>}
            <section><h3>Fades and shading</h3><div className="artwork-level-choices" role="group" aria-label="Fades and shading">{MODES.map(([id, label]) => <button key={id} type="button" aria-pressed={film.mode === id} onClick={() => change({ mode: id })}>{label}</button>)}</div>
              <p className="artwork-library-hint">{MODES.find(([id]) => id === film.mode)![2]}</p>
              {film.mode === 'dots' && <><StudioRange label="Dots per inch" min={20} max={65} unit="" value={film.lines} onChange={lines => change({ lines })} /><StudioRange label="Angle" min={0} max={90} step={.5} unit="°" value={film.angle} onChange={angle => change({ angle })} /></>}</section>
            <section className="cx-print-files__size"><StudioNumber label="Print width" unit="cm" min={1} max={60} value={width} onChange={setWidth} /><p>{width.toFixed(1)} × {height.toFixed(1)} cm<small>{dpi} dots per inch</small></p></section>
          </>}
          {error && <p className="artwork-library-hint" role="alert">{error}</p>}
        </div>
      </div>
      <footer className="cx-print-files__foot"><span>{films ? `${films.length} film${films.length === 1 ? '' : 's'}: a PDF, and a picture of each` : ''}</span><button type="button" className="tp-primary" disabled={busy || !films?.length} onClick={() => void save()}><Download size={14} />{busy ? 'Making films…' : 'Download'}</button></footer>
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
