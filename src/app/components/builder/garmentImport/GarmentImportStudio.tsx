import type {GarmentFade} from '../../../data/garmentFades';
import {designFades,designArtworkBoxes,designInsideLabel,designStitching,designPrintArtwork,designStructuralPrint,placePhotoPrints} from './designUpload';
import type { PhotoRead } from '../../../lib/printExtraction';
import { onArtwork } from '../../../lib/photoArtwork';
import { garmentPicture, designSourceViews,cropDesignSource,fillPartColours,sourcePartColours,readAsPhoto,type DesignSourceView} from '../../../lib/designSource';
import {getProject} from '../../../lib/projectsDb';
import {getLocalProject} from '../../../lib/localProjects';
import type {DesignSpecImage} from '../../../lib/designSpec';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ILLUSTRATOR_ACCEPT, illustratorToImage, isIllustratorFile } from '../../../lib/illustrator';
import { ArrowRight, Check, ImagePlus, PenLine, RotateCcw, ScanLine, Sparkles, Upload, Wand2, X } from 'lucide-react';
import { extractPrints, type ExtractedPrint } from '../../../lib/printExtraction';
import { Dialog, DialogContent, DialogTitle } from '../../ui/dialog';
import { toast } from 'sonner';
import { canAcceptImportedConstruction, importedBuilderCategories, type ImportedGarment, type ImportedInputType } from '../../../data/importedGarment';
import { constructionRegionsForView, reviewConstructionRegions } from '../../../data/importedConstructionRegions';
import { importedColourPanels } from '../../../data/importedGarmentColourPanels';
import { ImportedConstructionRegionReview } from '../ImportedConstructionRegionReview';
import { useGarmentImport, type ResultKind } from './useGarmentImport';
import { wantedColours, wantedMain } from './carryOver';
import { standInFor } from '../../../lib/assistant/redrawPrints';
import type { DesignElement } from '../PrintStudioEditor';
import { drawGarmentOptions, type DrawingOption } from '../../assistant/transport';
import { DrawingOptions, drawingFile } from './DrawingOptions';
import { asksForArtwork, colourFromWords, DESCRIBE_MAX, pastedPictures, garmentNounFrom, SKETCH_FILE_NAME } from '../../../lib/startHandoff';
import './garment-import.css';

type View = 'front' | 'back';
type Stage = 'upload' | 'reading' | 'check';
export type ImportMode = 'garment' | 'design';
/** A print cut out of an uploaded image. Kept prints go onto the garment as editable artwork. */
/** dpi is at the print's estimated size on the garment; rebuilt means it was redrawn from its flat colours at print size. */
export type FoundPrint = ExtractedPrint & { view: View; keep: boolean; dpi?: number; widthCm?: number; rebuilt?: boolean; /** A label on the inside of the garment: off unless it is ticked. */ inside?: boolean };
/** colour is the main fabric colour read from the upload's front. */
/** A picture handed over from another page (Mockup to Real view) to become this upload's front image. */
export const IMPORT_HANDOFF_KEY = 'ceriga.import.handoff';
export type AcceptedImport = { prints: FoundPrint[]; /** The prints as rough editable shapes, holding their place until Ceriga AI redraws them. */ artwork?: DesignElement[]; /** Opened before: only what is new goes on, everything changed since stays. */ again?: boolean; colour?: string; printViews?: View[]; notes?: string; /** Fading and dye seen in the picture. */ fades?: GarmentFade[] };
/** What the customer chose to carry over from the upload. The shape and parts always come over. */
export type BringOver = { colours: boolean; prints: boolean; stitching: boolean; fading: boolean };
type PendingImage = { file: File; src: string };

type ImportFlow = {
  enabled: boolean;
  references: DesignSpecImage[];
  useReference: (image:DesignSpecImage)=>void;
  mode: ImportMode;
  pending: Partial<Record<View, PendingImage>>;
  chooseBack: (file: File) => void;
  removeBack: () => void;
  start: () => void;
  notes: string;
  setNotes: (notes: string) => void;
  /** Ceriga AI is drawing the garment from the notes. */
  sketching: boolean;
  /** The design saved with a tech pack is being put in place. */
  openingSaved: boolean;
  setSketching: (sketching: boolean) => void;
  /** Drawings made from the notes, to choose one from. */
  drawings: DrawingOption[];
  setDrawings: (drawings: DrawingOption[]) => void;
  picked: number | null;
  pickDrawing: (index: number) => void;
  bring: BringOver;
  setBring: (bring: BringOver) => void;
  colour?: string;
  prints: FoundPrint[];
  findingPrints: boolean;
  togglePrint: (view: View, id: string) => void;
  stage: Stage;
  value?: ImportedGarment;
  view: View;
  onView: (view: View) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  preview: string;
  progress: string;
  error: string;
  imageType: ImportedInputType;
  setImageType: (type: ImportedInputType) => void;
  choose: (file: File) => void;
  chooseView: (file: File, view: View) => void;
  drawBack: () => void;
  /** What the back is doing while it is drawn from a front that is ready. */
  drawingBack: string;
  changeNotes: string;
  setChangeNotes: (words: string) => void;
  revise: () => void;
  canRevise: boolean;
  /** Back to this check from the Builder; everything changed there stays. */
  reopen: () => void;
  /** Prints as editable shapes in place, and those that could not be turned into shapes. */
  shapes: DesignElement[];
  makingShapes: boolean;
  /** What the customer wants on the back, in their own words. Used when it is drawn from the front. */
  backNotes: string;
  setBackNotes: (words: string) => void;
  canDrawBack: boolean;
  /** Splits the drawing already here into parts again, without redrawing it. */
  findParts: () => void;
  cancel: () => void;
  restart: () => void;
  accept: () => void;
  fixing: View | null;
  setFixing: (view: View | null) => void;
  onChange: (value: ImportedGarment) => void;
};

const ImportFlowContext = createContext<ImportFlow | null>(null);
export const useImportFlow = () => useContext(ImportFlowContext);

const sides: View[] = ['front', 'back'];
const hasView = (value: ImportedGarment | undefined, view: View) => Boolean(value?.parts.some(part => part.view === view));
const garmentName = (value: ImportedGarment) => {
  const type = value.manifest.garmentType.replace(/[-_]/g, ' ');
  return type.charAt(0).toUpperCase() + type.slice(1);
};

/** Reading steps, worked out from the server's progress labels. */
function readingStep(progress: string) {
  if (/part|region|neck|sleeve|pocket|hem|classif|rout/i.test(progress)) return 2;
  if (/trac|raster|key|svg|vector|draw|line|outline|clean/i.test(progress)) return 1;
  return 0;
}

export function GarmentImportProvider({ enabled, mode = 'garment', value, view, onView, selectedId, onSelect, onChange, onReplace, onAccept, onColour, children }: {
  enabled: boolean;
  /** 'design': a finished design becoming a tech pack. Same steps, design wording. */
  mode?: ImportMode;
  value?: ImportedGarment;
  view: View;
  onView: (view: View) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (value: ImportedGarment) => void;
  onReplace: () => void;
  onAccept: (value: ImportedGarment, extras: AcceptedImport) => void;
  /** The fabric colour read from the design, so the garment shows in it while it is being checked. */
  onColour?: (colour: string) => void;
  children: ReactNode;
}) {
  const [references,setReferences]=useState<DesignSpecImage[]>([]);
  useEffect(()=>{const projectId=new URLSearchParams(location.search).get('fromDesignProject');if(!enabled||mode!=='design'||!projectId)return;let live=true;(projectId.startsWith('local-')?getLocalProject<{designSpec?:{images:DesignSpecImage[]}}>(projectId):getProject(projectId)).then(p=>{if(!live)return;const found=((p?.state as {designSpec?:{images:DesignSpecImage[]}})?.designSpec?.images||[]).filter(i=>i.view!=='detail');setReferences(found);if(!found.length)setOpeningSaved(false)}).catch(()=>{if(live){setOpeningSaved(false);setReferenceError('Saved designs could not be opened. You can upload the originals here.')}});return()=>{live=false}},[enabled,mode]);
  const [referenceError,setReferenceError]=useState('');
  const [openingSaved,setOpeningSaved]=useState(()=>enabled&&mode==='design'&&!value&&new URLSearchParams(location.search).has('fromDesignProject'));
  const [sourceChoice,setSourceChoice]=useState<{file:File;views:DesignSourceView[];resolve:(file:File|null)=>void}|null>(null);
  const pendingChoice=useRef<((file:File|null)=>void)|null>(null),sourceFiles=useRef<Partial<Record<View,File>>>({});
  useEffect(()=>()=>{pendingChoice.current?.(null)},[]);
  const [preview, setPreview] = useState('');
  // Images wait here until the customer has said what they are and what to bring over; nothing is read before that.
  const [pending, setPending] = useState<Partial<Record<View, PendingImage>>>({});
  const pendingRef = useRef(pending); pendingRef.current = pending;
  useEffect(() => () => { Object.values(pendingRef.current).forEach(image => image && URL.revokeObjectURL(image.src)); }, []);
  const keepPending = (side: View, file: File | null) => setPending(previous => {
    const old = previous[side]; if (old) URL.revokeObjectURL(old.src);
    return { ...previous, [side]: file ? { file, src: URL.createObjectURL(file) } : undefined };
  });
  const [notes, setNotes] = useState('');
  const [bring, setBring] = useState<BringOver>({ colours: true, prints: true, stitching: true, fading: true });
  useEffect(() => {
    if (!enabled) return;
    const raw = sessionStorage.getItem(IMPORT_HANDOFF_KEY); if (!raw) return;
    sessionStorage.removeItem(IMPORT_HANDOFF_KEY);
    let live = true;
    try {
      const handoff = JSON.parse(raw) as { src?: string; name?: string; notes?: string; back?: string };
      if (handoff.notes) setNotes(handoff.notes.slice(0, 600));
      // Words only (from New project): the panel then offers to draw it.
      if (typeof handoff.src !== 'string' || !/^(data:image\/|https:\/\/|blob:)/.test(handoff.src)) return;
      const take = (src: string, side: View) => fetch(src).then(response => response.blob()).then(blob => {
        if (!live) return;
        const type = /^image\/(png|jpeg|webp)$/.test(blob.type) ? blob.type : 'image/jpeg';
        keepPending(side, new File([blob], handoff.name || 'Real view.jpg', { type }));
      });
      if (typeof handoff.back === 'string' && /^(data:image\/|https:\/\/|blob:)/.test(handoff.back)) void take(handoff.back, 'back').catch(() => undefined);
      void take(handoff.src, 'front').catch(() => { if (live) setReferenceError('The photo could not be opened here. Download it and upload it below.'); });
    } catch { /* not a handoff we made */ }
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  const bringRef = useRef(bring); bringRef.current = bring;
  const notesRef = useRef(notes); notesRef.current = notes;
  const [prints, setPrints] = useState<FoundPrint[]>([]);
  const [findingPrints, setFindingPrints] = useState(0);
  const printGeneration=useRef({front:0,back:0});
  const printJobs=useRef(0);
  const printViews=useRef(new Set<View>());
  const printTasks=useRef<Partial<Record<View,Promise<FoundPrint[]>>>>({});
  // What each picture showed besides its prints: the garment's shape, its thread, and its cloth without the artwork.
  const reads=useRef<Partial<Record<View,Promise<PhotoRead|undefined>>>>({});
  const [printError,setPrintError]=useState('');
  useEffect(()=>()=>{printGeneration.current.front++;printGeneration.current.back++},[]);
  const [fabricColour, setFabricColour] = useState<Partial<Record<View, string>>>({});
  const [sketching, setSketching] = useState(false);
  const [drawings, setDrawings] = useState<DrawingOption[]>([]), [picked, setPicked] = useState<number | null>(null), picking = useRef(0);
  const [backNotes, setBackNotes] = useState('');
  const [changeNotes, setChangeNotes] = useState('');
  // Prints are cut from the original image on this device while the garment is being read.
  // Only design uploads: in a photo, linings, shadows and hardware read as false prints.
  const asFound = (items: ExtractedPrint[], side: View): FoundPrint[] => items.map(print => ({ ...print, id: `${side}-${print.id}`, view: side, keep: true }));
  const findPrints = (file: File, side: View) => {
    if (mode !== 'design') return;
    // Ceriga's own line drawing is white: its colour is the one the words name, and it has no prints to find.
    // Either way the side counts as processed, so its colour is handed to the Builder on accept.
    if (file.name === SKETCH_FILE_NAME) { printViews.current.add(side); setFabricColour(previous => ({ ...previous, [side]: colourFromWords(notesRef.current) ?? '#34363B' })); return; }
    // Prints left behind still tell us the fabric colour, so the Colour row never waits forever.
    const wanted = bringRef.current.prints, generation = ++printGeneration.current[side], current = () => printGeneration.current[side] === generation;
    printViews.current.add(side);
    let read: PhotoRead | undefined;
    const options = { preserveSmallDetails: true, onFabric: (hex: string) => { if (current()) setFabricColour(previous => ({ ...previous, [side]: hex })); }, onRead: (found: PhotoRead) => { read = found; } };
    const found = garmentPicture(file).then(({ file: image, photo }) => extractPrints(image, { ...options, photo }));
    reads.current[side] = found.then(() => read, () => undefined);
    if (!wanted) { void found.catch(() => undefined); return; }
    printJobs.current++;setPrintError('');
    setPrints(previous => previous.filter(print => print.view !== side));
    setFindingPrints(count => count + 1);
    // Preserve the actual uploaded artwork pixels; automatic palette rebuilding damages worn prints.
    printTasks.current[side]=found.then(items => asFound(items, side))
      .then(ready => {if(current())setPrints(previous => [...previous.filter(print => print.view !== side), ...ready]);return ready})
      .catch(() => {if(current())setPrintError('The prints could not be read. You can ask Ceriga AI to draw them once your design is open.');return []}).finally(() => {printJobs.current--;setFindingPrints(count => Math.max(0,count - 1))});
  };

  const [imageType, setImageType] = useState<ImportedInputType>('auto');
  const [fixing, setFixing] = useState<View | null>(null);
  // A view added after the garment is in use joins it as it is: looking at it on the garment is the review.
  const valueRef = useRef(value); valueRef.current = value;
  const change = (next: ImportedGarment, kind?: ResultKind) => {
    if (!valueRef.current?.accepted) return onChange(next);
    if(mode==='design'&&kind==='upload')return onChange({...next,accepted:false,reviewed:false});
    let reviewed = next;
    for (const side of sides) if (constructionRegionsForView(reviewed, side)?.status === 'needs-review') reviewed = reviewConstructionRegions(reviewed, side);
    onChange({ ...reviewed, accepted: true, reviewed: true });
  };
  // A garment Ceriga AI drew from words is black line art: its parts take the colour the words name, not the white of
  // the drawing, and an unread garment type comes from the words ("Puffer jacket").
  const fromWords = (result: ImportedGarment, sides: readonly View[]): ImportedGarment => {
    if (!sides.some(side => sourceFiles.current[side]?.name === SKETCH_FILE_NAME)) return result;
    const words = notesRef.current, colour = colourFromWords(words) ?? '#34363B', noun = garmentNounFrom(words);
    const trim = new Set(['zip', 'button', 'rivet', 'label', 'decoration', 'stitch']);
    const parts = result.parts.map(part => part.colorable && !trim.has(part.semanticType) && !/construction.?ink|stitch/i.test(part.id) ? { ...part, color: colour, sourceColor: colour } : part);
    const unread = !result.manifest.garmentType || /^(unknown|other|garment)$/i.test(result.manifest.garmentType);
    return { ...result, parts, manifest: unread && noun ? { ...result.manifest, garmentType: noun.toLowerCase() } : result.manifest };
  };
  const askedColour = useRef(false);
  // The drawing is ready: give it the picture's colours, thread and prints.
  const finishDesign = async (result: ImportedGarment, updatedViews: readonly View[], kind: ResultKind) => {
    const asked = updatedViews.includes('front') ? wantedMain(result, 'front') : undefined;
    // The words named the main colour: it wins over the one in the picture.
    if (asked) { askedColour.current = true; setFabricColour(previous => ({ ...previous, front: asked })); printViews.current.add('front'); }
    // Redrawn with changes: the look was carried over from the drawing it replaces.
    if (kind === 'revision') return result;
    let garment = fromWords(result, updatedViews);
    for (const side of updatedViews) {
      const file = sourceFiles.current[side], bring = bringRef.current;
      if (!file) { if (bring.colours) garment = fillPartColours(garment, side); continue; }
      if (file.name === SKETCH_FILE_NAME) { garment = wantedColours(garment, side); continue; }
      const read = await (reads.current[side] ?? Promise.resolve(undefined)).catch(() => undefined);
      if (bring.colours && result.parts.some(part => part.view === side)) {
        try { garment = await sourcePartColours(garment, file, side, read?.plain); }
        catch { setPrintError('Source colours could not be transferred. Review the garment colours before continuing.'); }
        garment = wantedColours(garment, side);
      }
      if (bring.stitching) garment = designStitching(garment, side, read?.thread);
      if (!bring.prints) continue;
      let candidates = await (printTasks.current[side] ?? Promise.resolve([]));
      const { file: image, photo } = await garmentPicture(file), boxes = designArtworkBoxes(garment, side);
      if (photo && boxes?.length) {
        // The reader saw the artwork itself, so it says where to cut. What only the pixels suggested stays as an unticked choice.
        const seen = asFound(await extractPrints(image, { photo: true, preserveSmallDetails: true, boxes }).catch(() => []), side);
        const over = (a: FoundPrint, b: FoundPrint) => Math.min(a.box.x + a.box.width, b.box.x + b.box.width) > Math.max(a.box.x, b.box.x) && Math.min(a.box.y + a.box.height, b.box.y + b.box.height) > Math.max(a.box.y, b.box.y);
        if (seen.length) candidates = [...seen, ...candidates.filter(print => !seen.some(item => over(item, print))).map(print => ({ ...print, id: `${print.id}-maybe`, keep: false }))];
      } else if (photo && boxes) candidates = candidates.map(print => ({ ...print, keep: false }));
      // A product photo on plain white is still a photo: what the reader did not see as artwork there is a fold or a shadow.
      else if (boxes && readAsPhoto(garment, side)) candidates = candidates.map(print => ({ ...print, keep: print.keep && onArtwork(print.box, boxes) }));
      if (photo && read) candidates = await placePhotoPrints(garment, side, candidates, read.mask).catch(() => candidates);
      const drawn = garment, checked = await Promise.all(candidates.map(async print => {
        const inside = await designInsideLabel(drawn, print).catch(() => false);
        return { print: inside ? { ...print, inside, keep: false } : print, structural: !inside && await designStructuralPrint(drawn, print).catch(() => false) };
      }));
      if (sourceFiles.current[side] === file) setPrints(previous => [...previous.filter(print => print.view !== side), ...checked.filter(item => !item.structural).map(item => item.print)]);
    }
    return garment;
  };
  const flow = useGarmentImport({ value, view, onChange: change, onReplace, onSelect, prepareResult:mode==='design'?finishDesign:undefined,
    onUploaded: result => { if (!hasView(result, view)) onView(hasView(result, 'front') ? 'front' : 'back'); } });
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  // Illustrator files are drawn into a picture here first (first artboard, white behind it, like a flat drawing).
  const readable = async (file: File): Promise<File | null> => {
    flow.setError('');const illustrator=isIllustratorFile(file);
    try {const image=illustrator?await illustratorToImage(file,{background:'#ffffff',maxSide:3000,type:'image/png'}):file;
      if(mode==='design'&&image.type.startsWith('image/')){const views=await designSourceViews(image);if(views.length>1){pendingChoice.current?.(null);return await new Promise<File|null>(resolve=>{const finish=(chosen:File|null)=>{pendingChoice.current=null;resolve(chosen)};pendingChoice.current=finish;setSourceChoice({file:image,views,resolve:finish})})}}
      return image;
    } catch (failure) { flow.setError(failure instanceof Error ? failure.message : 'We couldn’t open this design.'); return null; }
  };
  // Coming from a tech pack, its design is already here: put it in place as the front and back. Nothing is read until asked.
  const savedPlaced = useRef(false);
  useEffect(() => {
    if (!references.length || savedPlaced.current) return;
    savedPlaced.current = true;
    if (value) { setOpeningSaved(false); return; }
    void (async () => {
      for (const side of sides) {
        const image = references.find(item => item.view === side);
        if (!image || pendingRef.current[side]) continue;
        try {
          const blob = await (await fetch(image.src)).blob();
          const file = await readable(new File([blob], image.name, { type: blob.type }));
          if (file) keepPending(side, file);
        } catch { setReferenceError('This saved image could not be opened. Please upload it here.'); }
      }
    })().finally(() => setOpeningSaved(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [references]);
  const foundColour = bring.colours ? fabricColour.front : undefined, checking = Boolean(value && !value.accepted);
  useEffect(() => { if (enabled && mode === 'design' && checking && foundColour && (!value?.openedOnce || askedColour.current)) onColour?.(foundColour);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, mode, checking, foundColour]);
  // What was read lives on the garment until it is opened, so a refresh or another device picks up where this one was.
  const findingsRestored = useRef(false);
  useEffect(() => {
    if (!enabled || mode !== 'design' || !value || value.accepted || flow.busy || findingPrints > 0) return;
    const saved = value.uploadFindings;
    if (!findingsRestored.current) {
      findingsRestored.current = true;
      if (saved && !printViews.current.size) {
        saved.views.forEach(side => printViews.current.add(side));
        setPrints(saved.prints as FoundPrint[]); setFabricColour(saved.colour);
        if (saved.notes) setNotes(saved.notes);
        return;
      }
    }
    if (!printViews.current.size) return;
    const views = [...printViews.current];
    const mark = (found: NonNullable<ImportedGarment['uploadFindings']>) => JSON.stringify([(found.prints as FoundPrint[]).map(print => [print.id, print.keep, print.dataUrl.length]), found.colour, found.views, found.notes ?? '']);
    const next = { prints, colour: fabricColour, views, ...(saved?.placed ? { placed: saved.placed } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) };
    if (!saved || mark(saved) !== mark(next)) onChange({ ...value, uploadFindings: next });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, mode, value, flow.busy, findingPrints, prints, fabricColour, notes]);
  // Prints never go on as pictures: each becomes rough editable shapes here, which Ceriga AI then redraws properly.
  const placedPrints = value?.uploadFindings?.placed ?? [];
  const wantedPrints = enabled && mode === 'design' && value && !value.accepted ? prints.filter(print => print.keep && !placedPrints.includes(print.id) && hasView(value, print.view)) : [];
  const standIns = useRef(new Map<string, DesignElement | null>()), shapesStarted = useRef(new Set<string>()), [shapesMade, setShapesMade] = useState(0);
  const shapeJobs = wantedPrints.flatMap(print => { const placed = designPrintArtwork(value!, print, 'To confirm'); return placed ? [{ print, placed, key: [print.id, print.dataUrl.length, placed.x, placed.y, placed.width].join('|') }] : []; });
  const missingShape = shapeJobs.find(job => !standIns.current.has(job.key))?.key;
  useEffect(() => {
    const job = shapeJobs.find(item => item.key === missingShape); if (!job) return;
    if (shapesStarted.current.has(job.key)) return;
    shapesStarted.current.add(job.key);
    // A picture that takes too long to read never holds up opening the garment.
    const late = new Promise<null>(resolve => setTimeout(resolve, 25_000, null));
    void Promise.race([standInFor(job.placed, `Print ${prints.indexOf(job.print) + 1} to redraw`).catch(() => null), late]).then(shape => { standIns.current.set(job.key, shape); setShapesMade(count => count + 1); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingShape]);
  const shapes = useMemo(() => shapeJobs.flatMap(job => standIns.current.get(job.key) ?? []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [shapesMade, shapeJobs.map(job => job.key).join()]);
  const showPreview = (file: File) => setPreview(previous => { if (previous) URL.revokeObjectURL(previous); return URL.createObjectURL(file); });
  const stage: Stage = flow.busy ? 'reading' : value && hasView(value, 'front') || value && hasView(value, 'back') ? 'check' : 'upload';
  const context = useMemo<ImportFlow>(() => ({
    enabled, mode, references,
    useReference: image=>{void fetch(image.src).then(r=>r.blob()).then(blob=>{const file=new File([blob],image.name,{type:blob.type});if(image.view==='front')context.choose(file);else if(!value)context.chooseBack(file);else context.chooseView(file,'back')}).catch(()=>setReferenceError('This saved image could not be opened. Please upload it below.'))},
    prints, findingPrints: findingPrints > 0,
    togglePrint: (side, id) => setPrints(previous => previous.map(print => print.view === side && print.id === id ? { ...print, keep: !print.keep } : print)),
    stage, value, view, onView, selectedId, onSelect, preview, progress: flow.progress, error: flow.error||printError||referenceError, imageType, setImageType,
    pending, openingSaved, notes, setNotes, sketching, setSketching, drawings, picked,
    setDrawings: next => { picking.current++; setDrawings(next); setPicked(null); if (next.length) keepPending('front', null); },
    pickDrawing: index => { const turn = ++picking.current; setPicked(index); void drawingFile(drawings[index]).then(file => { if (picking.current === turn) keepPending('front', file); }).catch(() => { if (picking.current === turn) { setPicked(null); setReferenceError('That drawing could not be opened. Pick it again.'); } }); },
    bring, setBring, colour: fabricColour.front,
    choose: file => void readable(file).then(file => { if (file) { picking.current++; setDrawings([]); setPicked(null); keepPending('front', file); } }),
    chooseBack: file => void readable(file).then(file => { if (file) keepPending('back', file); }),
    removeBack: () => keepPending('back', null),
    start: () => {
      const front = pending.front?.file, back = pending.back?.file;
      if (!front) return;
      askedColour.current = false;
      sourceFiles.current = back ? { front, back } : { front };printViews.current.clear();printGeneration.current.front++;printGeneration.current.back++; showPreview(front); setPrints([]); setFabricColour({});
      findPrints(front, 'front'); if (back) findPrints(back, 'back');
      void flow.upload({ file: front, back: back ?? null, frontType: imageType, backType: imageType, notes, drawnFromWords: front.name === SKETCH_FILE_NAME });
    },
    chooseView: (file, side) => void readable(file).then(file => {if(!file)return;sourceFiles.current[side]=file; showPreview(file); onView(side); findPrints(file, side); void flow.upload({ file, appendView: side, frontType:imageType, notes }); }),
    drawBack: () => { setPreview(''); onView('back'); flow.drawBack(backNotes); },
    backNotes, setBackNotes,
    canDrawBack: flow.canDrawBack,
    drawingBack: flow.drawingBack,
    changeNotes, setChangeNotes, canRevise: flow.canRevise,
    revise: () => { if (!changeNotes.trim()) return; setPreview(''); askedColour.current = false; flow.revise(changeNotes); setChangeNotes(''); },
    reopen: () => { if (value?.accepted) { flow.setError(''); onSelect(null); onChange({ ...value, accepted: false, openedOnce: true }); } },
    shapes, makingShapes: Boolean(missingShape),
    findParts: () => void flow.segmentConstruction(),
    cancel: flow.cancel,
    restart: () => {picking.current++;setDrawings([]);setPicked(null);sourceFiles.current={};printTasks.current={};printViews.current.clear();printGeneration.current.front++;printGeneration.current.back++;setPrintError(''); flow.cancel(); flow.setError(''); setPreview(''); setPrints([]); setFabricColour({}); onSelect(null); onView('front'); onReplace(); },
    accept: () => {
      if (!value || printJobs.current>0 || missingShape || !canAcceptImportedConstruction(value)) return;
      // Looking at the garment and choosing to use it is the review.
      let reviewed = value;
      for (const side of sides) if (constructionRegionsForView(reviewed, side)?.status === 'needs-review') reviewed = reviewConstructionRegions(reviewed, side);
      const processed=[...printViews.current];
      const again = Boolean(value.openedOnce), placedNow = shapeJobs.map(job => job.print), lost = shapeJobs.filter(job => !standIns.current.get(job.key)).length;
      if (lost) toast.message(`${lost === 1 ? 'One print was' : `${lost} prints were`} too detailed to turn into shapes here. Ceriga AI draws ${lost === 1 ? 'it' : 'them'} from scratch.`);
      // What was read stays with the garment, so this check can be opened again. Very large ones keep only what is needed.
      const size = prints.reduce((sum, print) => sum + print.dataUrl.length, 0), findings = { prints: size > 3_000_000 ? [] : prints, colour: fabricColour, views: processed, placed: [...placedPrints, ...placedNow.map(print => print.id)], ...(notes.trim() ? { notes: notes.trim() } : {}) };
      onAccept({ ...reviewed, ...(mode === 'design' ? { uploadFindings: { ...reviewed.uploadFindings, ...findings, notes: findings.notes ?? reviewed.uploadFindings?.notes } } : {}), openedOnce: true, accepted: true, reviewed: true }, { prints: placedNow, artwork: shapes, again, fades: mode === 'design' && bring.fading ? processed.flatMap(side => designFades(reviewed, side)) : undefined, colour:(bring.colours||askedColour.current)&&processed.includes('front')&&(!again||askedColour.current)?fabricColour.front:undefined,printViews:processed, notes: again ? undefined : notes.trim() || undefined });
      printViews.current.clear(); askedColour.current = false; if (!again) setNotes('');
    },
    fixing, setFixing, onChange,
  }), [shapes, missingShape, changeNotes, backNotes, enabled, mode, references, referenceError, openingSaved, sketching, drawings, picked, pending, notes, bring, prints, fabricColour, findingPrints, printError, stage, value, view, onView, selectedId, onSelect, preview, flow, imageType, fixing, onChange, onReplace, onAccept]);
  return <ImportFlowContext.Provider value={context}>{children}<Dialog open={Boolean(sourceChoice)} onOpenChange={open=>{if(!open){sourceChoice?.resolve(null);setSourceChoice(null)}}}><DialogContent className="gi-source-dialog"><DialogTitle>Choose the garment drawing</DialogTitle><p>This artboard contains separate drawings. Choose the view you want to import so colours and prints come from the same garment.</p><div className="gi-source-choices">{sourceChoice?.views.map((candidate,index)=><button type="button" key={candidate.id} onClick={()=>{const choice=sourceChoice;if(!choice)return;void cropDesignSource(choice.file,candidate).then(file=>{choice.resolve(file);setSourceChoice(null)}).catch(e=>{flow.setError(e.message);choice.resolve(null);setSourceChoice(null)})}}><img src={candidate.preview} alt={'Drawing '+(index+1)}/><span>Use drawing {index+1}<ArrowRight size={14}/></span></button>)}</div><small>The selected view keeps its original pixels. Upload the other view separately for the back.</small></DialogContent></Dialog></ImportFlowContext.Provider>;
}

function useDrop(onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  return { over, handlers: {
    onDragOver: (event: DragEvent) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); },
    onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); const file = event.dataTransfer.files?.[0]; if (file) onFile(file); },
  } };
}

const READING = ['Reading', 'Tracing', 'Finding parts'];

/** The canvas while a garment comes in: a drop zone, then the image being read, then the garment itself. */
export function GarmentImportCanvas({ children }: { children: ReactNode }) {
  const flow = useImportFlow()!;
  const drop = useDrop(flow.choose);
  if (flow.stage === 'upload' && flow.drawings.length && !flow.sketching) return <div className="gi-canvas">
    <DrawingOptions options={flow.drawings} picked={flow.picked} onPick={flow.pickDrawing}/>
    <small className="gi-pending-hint" role="status">{flow.picked === null ? 'Pick the one closest to what you want' : 'You can still ask for changes after it is read'}</small>
    {flow.error && <p className="gi-canvas-error" role="alert">{flow.error}</p>}
  </div>;
  if (flow.stage === 'upload' && flow.pending.front && !flow.sketching) return <div className="gi-canvas" data-illustrator="flat" {...drop.handlers}>
    <div className="gi-pending-row" data-over={drop.over || undefined}>{sides.map(side => { const image = flow.pending[side]; return image ? <figure key={side} className="gi-pending">
      <img src={image.src} alt={`${side === 'front' ? 'Front' : 'Back'} of your ${flow.mode === 'design' ? 'design' : 'garment'}`}/><figcaption>{side === 'front' ? 'Front' : 'Back'}</figcaption>
    </figure> : null; })}</div>
    <small className="gi-pending-hint">Drop another image to replace the front</small>
    {flow.error && <p className="gi-canvas-error" role="alert">{flow.error}</p>}
  </div>;
  if (flow.stage === 'upload' && flow.openingSaved) return <div className="gi-canvas" aria-busy="true"><p className="gi-pending-hint" role="status">Opening your design…</p></div>;
  if (flow.stage === 'upload' && flow.sketching) return <div className="gi-canvas" aria-busy="true">
    <figure className="gi-reading" data-step="0"><span className="gi-reading-blank"><GarmentGlyph/></span>
      <span className="gi-scan" aria-hidden="true"/><span className="gi-grid" aria-hidden="true"/><span className="gi-corners" aria-hidden="true"><i/><i/><i/><i/></span>
      <figcaption className="gi-sketching">Drawing three versions from your words…<small>About a minute. Then you pick one.</small></figcaption></figure>
  </div>;
  if (flow.stage === 'upload') return <div className="gi-canvas" data-illustrator="flat" {...drop.handlers}>
    <label className="gi-drop" data-over={drop.over || undefined}>
      <span className="gi-drop-art" aria-hidden="true"><GarmentGlyph/></span>
      <strong>{flow.mode === 'design' ? 'Drop your design here' : 'Drop a garment here'}</strong>
      <small>{flow.mode === 'design' ? 'Mockup, flat or photo · PNG, JPG, WebP, Illustrator' : 'Photo or flat drawing · PNG, JPG, WebP, Illustrator'}</small>
      <small>Front first. You can add the back before reading.</small>
      <span className="gi-drop-button"><Upload size={15} aria-hidden="true"/>Choose image</span>
      <input aria-label="Upload whole garment" className="sr-only" type="file" data-illustrator="flat" accept={`image/png,image/jpeg,image/webp,${ILLUSTRATOR_ACCEPT}`}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) flow.choose(file); }}/>
    </label>
    {flow.error && <p className="gi-canvas-error" role="alert">{flow.error}</p>}
  </div>;
  if (flow.stage === 'reading') {
    const step = readingStep(flow.progress);
    return <div className="gi-canvas" aria-busy="true">
      <figure className="gi-reading" data-step={step}>
        {flow.preview ? <img src={flow.preview} alt="Garment being read"/> : <span className="gi-reading-blank"><GarmentGlyph/></span>}
        <span className="gi-scan" aria-hidden="true"/>
        <span className="gi-grid" aria-hidden="true"/>
        <span className="gi-corners" aria-hidden="true"><i/><i/><i/><i/></span>
      </figure>
      <ol className="gi-reading-steps" aria-label="Reading progress">{READING.map((label, index) =>
        <li key={label} data-state={index < step ? 'done' : index === step ? 'now' : 'next'}>
          <span aria-hidden="true">{index < step ? <Check size={11} strokeWidth={3}/> : null}</span>{label}
        </li>)}</ol>
      <p className="sr-only" role="status">{flow.progress}</p>
    </div>;
  }
  // Checking: the garment sits on the canvas as it will in the Builder. A missing view gets its own drop zone.
  if (!hasView(flow.value, flow.view)) return <MissingView/>;
  return <div className="gi-canvas gi-canvas-garment">{children}</div>;
}

function MissingView() {
  const flow = useImportFlow()!;
  const side = flow.view;
  const drop = useDrop(file => flow.chooseView(file, side));
  if (side === 'back' && flow.drawingBack) return <div className="gi-canvas" aria-busy="true">
    <figure className="gi-reading" data-step="0"><span className="gi-reading-blank"><GarmentGlyph back/></span>
      <span className="gi-scan" aria-hidden="true"/><span className="gi-grid" aria-hidden="true"/><span className="gi-corners" aria-hidden="true"><i/><i/><i/><i/></span>
      <figcaption className="gi-sketching" role="status">{flow.drawingBack}…<small>About a minute. You can carry on with the front.</small></figcaption></figure>
  </div>;
  return <div className="gi-canvas" data-illustrator="flat" {...drop.handlers}>
    <SavedDesign side={side}/><label className="gi-drop gi-drop-small" data-over={drop.over || undefined}>
      <span className="gi-drop-art" aria-hidden="true"><GarmentGlyph back={side === 'back'}/></span>
      <strong>Add the {side}</strong>
      <small>Drop a {side} photo or drawing</small>
      <span className="gi-drop-button"><Upload size={15} aria-hidden="true"/>Choose image</span>
      <input aria-label={`Upload ${side} reference`} className="sr-only" type="file" data-illustrator="flat" accept={`image/png,image/jpeg,image/webp,${ILLUSTRATOR_ACCEPT}`}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) flow.chooseView(file, side); }}/>
    </label>
    {side === 'back' && flow.canDrawBack && <BackFromFront title="Or draw it from the front"/>}
    {flow.error && <p className="gi-canvas-error" role="alert">{flow.error}</p>}
  </div>;
}

const BACK_IDEAS = ['Same panels as the front', 'Plain back'];

/** Draws the back from the front, with a box to say what should be on it. */
function BackFromFront({ title }: { title: string }) {
  const flow = useImportFlow()!;
  return <section className="gi-back">
    <label className="gi-notes"><span>{title}<small>Optional</small></span>
      <textarea rows={2} maxLength={DESCRIBE_MAX} value={flow.backNotes} onChange={event => flow.setBackNotes(event.target.value)}
        placeholder="Say what the back should have, e.g. a ribbed panel across the shoulders"/></label>
    <div className="gi-back-row">
      {BACK_IDEAS.map(idea => <button key={idea} type="button" className="gi-idea" aria-pressed={flow.backNotes === idea} onClick={() => flow.setBackNotes(flow.backNotes === idea ? '' : idea)}>{idea}</button>)}
      <button type="button" className="gi-back-go" onClick={flow.drawBack}><Wand2 size={14} aria-hidden="true"/>Draw the back</button>
    </div>
  </section>;
}

const CHANGE_MAX = DESCRIBE_MAX;
/** Another go at the side on screen, with what should change in the customer's own words. */
function ChangeBox() {
  const flow = useImportFlow()!, ready = Boolean(flow.changeNotes.trim());
  return <section className="gi-back gi-change">
    <label className="gi-notes"><span>What should change?<small>{flow.view === 'front' ? 'Front' : 'Back'}</small></span>
      <textarea rows={3} maxLength={CHANGE_MAX} value={flow.changeNotes} onChange={event => flow.setChangeNotes(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && ready) { event.preventDefault(); flow.revise(); } }}
        placeholder={flow.view === 'front' ? 'e.g. make it 8 panels, longer sleeves, add a chest pocket, cream cuffs' : 'e.g. add a yoke across the shoulders, plain back'}/></label>
    <div className="gi-back-row"><button type="button" className="gi-back-go" disabled={!ready || Boolean(flow.drawingBack)} onClick={flow.revise}><Wand2 size={14} aria-hidden="true"/>Redraw with changes</button></div>
    <p className="gi-tip">{flow.drawingBack ? 'Ready when the back is drawn.' : 'Everything you don’t mention stays the same.'}</p>
  </section>;
}

/** In the Builder: back to the check, to look at the drawing again or ask for changes. Edits made since are kept. */
export function GarmentBackToCheck() {
  const flow = useImportFlow(), error = flow?.error, accepted = Boolean(flow?.value?.accepted);
  useEffect(() => { if (accepted && error) toast.error(error); }, [accepted, error]);
  if (!flow || !accepted || flow.stage === 'reading') return null;
  return <button type="button" className="cx-dock-toggle" onClick={flow.reopen}>Change garment</button>;
}

/** In the Builder, a garment used without its back still gets one: the Back view offers the same upload or draw-from-front. */
export function GarmentBackCanvas({ children }: { children: ReactNode }) {
  const flow = useImportFlow();
  if (!flow?.value?.accepted || flow.view !== 'back' || hasView(flow.value, 'back') && flow.stage !== 'reading') return <>{children}</>;
  return <GarmentImportCanvas>{children}</GarmentImportCanvas>;
}

/** The right panel while importing. Same page list look as every Builder section. */
export function GarmentImportPanel() {
  const flow = useImportFlow()!;
  const value = flow.value;
  const steps = ['Upload', 'Read', 'Check'];
  const design = flow.mode === 'design';
  const current = flow.stage === 'upload' ? 0 : flow.stage === 'reading' ? 1 : 2;
  // No picture yet, only words ("a black ribbed beanie with a woven patch"): Ceriga AI sketches a flat front first,
  // then it is read like any drawing. One AI image, priced before it runs.
  const { sketching, setSketching } = flow, [sketchError, setSketchError] = useState('');
  const sketchAbort = useRef<AbortController | null>(null);
  useEffect(() => () => sketchAbort.current?.abort(), []);
  const words = flow.notes.trim(), choosing = flow.drawings.length > 0, canSketch = (choosing || !flow.pending.front) && words.length >= 3;
  const sketch = async () => {
    if (!canSketch || sketching) return;
    setSketching(true); setSketchError('');
    const controller = new AbortController(); sketchAbort.current = controller;
    try {
      const options = await drawGarmentOptions(words, controller.signal);
      flow.setImageType('trace-only');
      // Only bring prints over when the words asked for some.
      flow.setBring({ ...flow.bring, prints: asksForArtwork(words) });
      flow.setDrawings(options);
    } catch (cause) { if ((cause as Error).name !== 'AbortError') setSketchError((cause as Error).message || 'The drawings could not be made. Try again.'); }
    finally { setSketching(false); }
  };
  return <nav className="section-pages gi-panel" aria-label={design ? 'Design to tech pack' : 'Import garment'}>
    <header className="section-pages-heading"><span>{design ? 'Design to tech pack' : 'Import garment'}</span><h2>{flow.stage === 'upload' ? 'Upload' : flow.stage === 'reading' ? 'Reading…' : 'Check it'}</h2></header>
    <ol className="gi-steps" aria-label="Import steps">{steps.map((step, index) =>
      <li key={step} data-state={index < current ? 'done' : index === current ? 'now' : 'next'}>{step}</li>)}</ol>
    {flow.stage === 'upload' && <>
      <ul className="gi-images">
        <li><label className="gi-row"><span className="section-page-icon">{flow.pending.front ? <img src={flow.pending.front.src} alt=""/> : <ImagePlus size={20} strokeWidth={1.7}/>}</span>
          <span className="section-page-text"><strong>{choosing ? 'Use my own image' : flow.pending.front ? 'Front' : 'Choose image'}</strong><small>{choosing ? 'Instead of these drawings' : flow.pending.front ? flow.pending.front.file.name : design ? 'Front of your design' : 'Front of the garment'}</small></span>
          <input aria-label="Choose garment image" className="sr-only" type="file" data-illustrator="flat" accept={`image/png,image/jpeg,image/webp,${ILLUSTRATOR_ACCEPT}`}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) flow.choose(file); }}/></label></li>
        {flow.pending.front && !choosing && <li className="gi-image-back"><label className="gi-row"><span className="section-page-icon">{flow.pending.back ? <img src={flow.pending.back.src} alt=""/> : <ImagePlus size={20} strokeWidth={1.7}/>}</span>
          <span className="section-page-text"><strong>Back</strong><small>{flow.pending.back ? flow.pending.back.file.name : 'Optional. Drawn to match if you skip it'}</small></span>
          <input aria-label="Choose back image" className="sr-only" type="file" data-illustrator="flat" accept={`image/png,image/jpeg,image/webp,${ILLUSTRATOR_ACCEPT}`}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) flow.chooseBack(file); }}/></label>
          {flow.pending.back && <button type="button" className="gi-remove" aria-label="Remove back image" onClick={flow.removeBack}><X size={14} aria-hidden="true"/></button>}</li>}
      </ul>
      {!choosing && <div className="gi-field"><span>Image is a</span>
        <div className="gi-segment" role="radiogroup" aria-label="Image type">{([['auto', 'Auto'], ['photo', 'Photo or sketch'], ['trace-only', 'Flat']] as const).map(([id, label]) =>
          <button key={id} type="button" role="radio" aria-checked={flow.imageType === id} onClick={() => flow.setImageType(id)}>{label}</button>)}</div>
      </div>}
      <label className="gi-notes"><span>Describe it<small>{flow.notes.length >= DESCRIBE_MAX ? `Full: ${DESCRIBE_MAX} characters` : 'Optional'}</small></span>
        <textarea rows={4} maxLength={DESCRIBE_MAX}
          onPaste={event => { const [picture, second] = pastedPictures(event.clipboardData); if (!picture) return; event.preventDefault(); if (flow.pending.front) flow.chooseBack(picture); else { flow.choose(picture); if (second) flow.chooseBack(second); } }}
           value={flow.notes} onChange={event => flow.setNotes(event.target.value)}
          placeholder={flow.pending.front ? "What to follow or change: 8 panels, longer sleeves, black with cream cuffs" : "No picture? Describe the garment, e.g. black ribbed beanie, fold-over cuff, small woven patch"}/></label>
      {design && <fieldset className="gi-bring"><legend>Bring over</legend>
        <div className="gi-bring-row" data-locked=""><span>Shape and parts</span><small>Always</small></div>
        {([['colours', 'Colours'], ['prints', 'Prints and graphics'], ['stitching', 'Stitching'], ['fading', 'Washes and fades']] as const).map(([key, label]) =>
          <button key={key} type="button" role="switch" aria-checked={flow.bring[key]} className="gi-bring-row" onClick={() => flow.setBring({ ...flow.bring, [key]: !flow.bring[key] })}>
            <span>{label}</span><i aria-hidden="true"/></button>)}
      </fieldset>}
      <p className="gi-tip"><Sparkles size={13} aria-hidden="true"/>{choosing ? 'None of them right? Add detail above, then draw three more.' : canSketch ? 'Ceriga AI draws three versions from your words. You pick one, and the back is drawn to match.' : !flow.pending.front ? 'No picture? Describe any garment and Ceriga AI draws it.' : !flow.pending.back ? flow.notes.trim() ? 'Ceriga AI follows your description, and draws the back to match the front.' : 'The back is drawn to match once the front is read.' : 'Ceriga AI follows your description. It goes into the tech pack too.'}</p>
      {sketchError && <p className="gi-tip" role="alert">{sketchError}</p>}
      <footer className="gi-footer">{choosing && !sketching
        ? <><button type="button" className="gi-secondary" disabled={!canSketch} onClick={() => void sketch()}><RotateCcw size={15} aria-hidden="true"/>Three more</button>
          <button type="button" className="gi-primary" disabled={flow.picked === null || !flow.pending.front} onClick={flow.start}>{flow.picked === null ? 'Pick one' : 'Use this one'}<ArrowRight size={16} aria-hidden="true"/></button></>
        : canSketch || sketching ? <button type="button" className="gi-primary" disabled={sketching} onClick={() => void sketch()}>{sketching ? 'Drawing…' : 'Draw it from my words'}<PenLine size={16} aria-hidden="true"/></button>
        : <button type="button" className="gi-primary" disabled={!flow.pending.front} onClick={flow.start}>{design ? 'Read my design' : 'Read the garment'}<ArrowRight size={16} aria-hidden="true"/></button>}</footer>
    </>}
    {flow.stage === 'reading' && <>
      <p className="gi-tip">{flow.progress || 'Reading the image'}</p>
      <footer className="gi-footer"><button type="button" className="gi-secondary" onClick={flow.cancel}><X size={15} aria-hidden="true"/>Cancel</button></footer>
    </>}
    {flow.stage === 'check' && value && <CheckPanel value={value}/>}
    {flow.error && flow.stage !== 'upload' && <p className="gi-error" role="alert">{flow.error}</p>}
    {value && flow.fixing && <Dialog open onOpenChange={open => { if (!open) flow.setFixing(null); }}>
      <DialogContent className="gi-fix-dialog sm:max-w-5xl"><DialogTitle>Fix parts · {flow.fixing === "front" ? "Front" : "Back"}</DialogTitle>
        <ImportedConstructionRegionReview value={value} view={flow.fixing} selectedId={flow.selectedId} onSelect={flow.onSelect} onChange={flow.onChange} onReviewed={() => flow.setFixing(null)}/>
      </DialogContent></Dialog>}
  </nav>;
}

function CheckPanel({ value }: { value: ImportedGarment }) {
  const flow = useImportFlow()!;
  const regions = constructionRegionsForView(value, flow.view)?.regions.filter(region => region.view === flow.view && !region.decorative) ?? [];
  // One row per section; a left and right pair shows once.
  const groups = Object.entries(regions.reduce<Record<string, { label: string; ids: string[] }[]>>((all, region) => {
    const title = importedBuilderCategories[region.builderCategory as keyof typeof importedBuilderCategories]?.title ?? region.builderCategory;
    const label = region.label.replace(/^(left|right)\s+/i, '').replace(/^./, letter => letter.toUpperCase());
    const items = (all[title] ??= []), match = items.find(item => item.label === label);
    if (match) match.ids.push(region.id); else items.push({ label, ids: [region.id] });
    return all;
  }, {}));
  const estimate = value.manifest.backView?.inference;
  // The reader can come back with nothing usable (only the drawing's own outline): say so instead of an empty canvas.
  const nothing = !value.parts.some(part => part.colorable);
  // One side can be drawn without its parts (the part step was cut off): that side would open blank.
  const partless = sides.filter(side => hasView(value, side) && !value.parts.some(part => part.view === side && part.colorable));
  const canFindParts = partless.includes(flow.view) && !(flow.view === 'back' && estimate);
  const ready = canAcceptImportedConstruction(value) && !partless.length;
  return <>
    <div className="gi-found">
      <span className="gi-found-type"><ScanLine size={14} aria-hidden="true"/>{garmentName(value)}</span>
      {sides.map(side => <button key={side} type="button" className="gi-side" aria-pressed={flow.view === side} data-missing={!hasView(value, side) || undefined} onClick={() => flow.onView(side)}>
        {hasView(value, side) ? <Check size={12} strokeWidth={3} aria-hidden="true"/> : <span className="gi-dot" aria-hidden="true"/>}{side === 'front' ? 'Front' : 'Back'}{side === 'back' && flow.drawingBack ? ' · drawing…' : side === 'back' && estimate ? ' · drawn' : ''}
      </button>)}
    </div>
    {nothing ? <p className="gi-tip gi-nothing" role="alert">{flow.canDrawBack ? 'Your garment is drawn, but splitting it into parts didn’t finish. Try that step again: the drawing is kept.' : 'Ceriga AI couldn’t find the garment’s parts in this picture. Start again to redraw it, or upload a cleaner flat drawing.'}</p>
    : hasView(value, flow.view) ? <>
      {partless.map(side => <p key={side} className="gi-tip gi-nothing" role="alert">{side === 'back' && estimate ? 'The back didn’t finish. Redraw it to carry on; your front is kept.' : `The ${side} is drawn, but splitting it into parts didn’t finish. ${flow.view === side ? 'Try that step again' : `Open the ${side} and try that step again`}: the drawing is kept.`}</p>)}
      <FoundSummary value={value}/>
      {groups.length > 0 && <section className="gi-parts" aria-label="Parts found">
        <h3>{regions.length} parts found</h3>
        {groups.map(([title, items]) => <div key={title} className="gi-part-group">
          <span>{title}</span>
          <div>{items.map(item => { const on = item.ids.includes(flow.selectedId ?? ''); return <button key={item.label} type="button" aria-pressed={on}
            onClick={() => flow.onSelect(on ? null : item.ids[0])}>{item.label}{item.ids.length > 1 && <small>×{item.ids.length}</small>}</button>; })}</div>
        </div>)}
      </section>}
      <PrintsFound/>
      {flow.canRevise && <ChangeBox/>}
      <ul className="gi-actions">
        {regions.length > 0 && <li><button type="button" onClick={() => flow.setFixing(flow.view)}><span className="section-page-icon"><PenLine size={18} strokeWidth={1.7}/></span>
          <span className="section-page-text"><strong>Fix parts</strong><small>Rename, merge or repaint</small></span></button></li>}
        {flow.view === 'front' && !hasView(value, 'back') && !flow.drawingBack && <li><button type="button" onClick={() => flow.onView('back')}><span className="section-page-icon"><ImagePlus size={18} strokeWidth={1.7}/></span>
          <span className="section-page-text"><strong>Add the back</strong><small>{flow.canDrawBack ? 'Upload it, or draw it from the front' : 'Upload a back image'}</small></span></button></li>}
        <li><label className="gi-row"><span className="section-page-icon"><ImagePlus size={18} strokeWidth={1.7}/></span>
          <span className="section-page-text"><strong>Replace {flow.view}</strong><small>Use another image</small></span>
          <input aria-label={`Replace ${flow.view} image`} className="sr-only" type="file" data-illustrator="flat" accept={`image/png,image/jpeg,image/webp,${ILLUSTRATOR_ACCEPT}`}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) flow.chooseView(file, flow.view); }}/></label></li>
      </ul>
    </> : flow.view === 'back' && flow.drawingBack ? <p className="gi-tip">The back is being drawn to match your front. You can check the front, or open your design now: the back joins it when it’s done.</p> : <p className="gi-tip">No {flow.view} yet. Add one on the canvas{flow.view === 'back' ? ', or skip it' : ''}.</p>}
    <footer className="gi-footer">
      {!value.openedOnce && <button type="button" className={nothing && !flow.canDrawBack ? 'gi-primary' : 'gi-secondary'} onClick={flow.restart}><RotateCcw size={14} aria-hidden="true"/>Start again</button>}
      {canFindParts && flow.canDrawBack && <button type="button" className="gi-primary" onClick={flow.findParts}>Find the parts again<ArrowRight size={16} aria-hidden="true"/></button>}
      {!nothing && !canFindParts && <button type="button" className="gi-primary" disabled={!ready||flow.findingPrints||flow.makingShapes} onClick={flow.accept}>{flow.findingPrints||flow.makingShapes?'Reading the prints…':value.openedOnce?'Back to my design':flow.mode === 'design' ? 'Open editable mockup' : 'Use this garment'}<ArrowRight size={16} aria-hidden="true"/></button>}
    </footer>
  </>;
}

/** What came over from the upload besides the parts: colour, colour panels and the customer's own notes. */
function FoundSummary({ value }: { value: ImportedGarment }) {
  const flow = useImportFlow()!;
  const panels = importedColourPanels(value).filter(panel => value.parts.some(part => part.id === panel.partId && part.view === flow.view)).length;
  const design = flow.mode === 'design';
  const rows: [string, ReactNode][] = [];
  // After a reload the photo is no longer being read: the colour kept with the parts stands in.
  const colour = flow.colour ?? value.parts.find(part => part.sourceColor && part.view !== 'back')?.sourceColor;
  if (design) rows.push(['Colour', flow.bring.colours ? colour ? <span className="gi-swatch-row"><i style={{ background: colour }}/>{colour.toUpperCase()}</span> : 'Reading…' : 'Not brought over']);
  const thread = value.stitches?.color;
  if (design && thread) rows.push(['Stitching', <span className="gi-swatch-row"><i style={{ background: thread }}/>{thread.toUpperCase()}</span>]);
  if (panels) rows.push(['Colour panels', `${panels} found`]);
  if (design && !flow.bring.prints) rows.push(['Prints', 'Not brought over']);
  if (flow.notes.trim()) rows.push(['Your notes', <span className="gi-note-text">{flow.notes.trim()}<small>Followed, and kept in the tech pack</small></span>]);
  if (!rows.length) return null;
  return <dl className="gi-summary">{rows.map(([label, content]) => <div key={label}><dt>{label}</dt><dd>{content}</dd></div>)}</dl>;
}

/** Prints seen on the upload. Kept ones are drawn again on the garment as editable shapes and text; the picture itself is never used. */
function PrintsFound() {
  const flow = useImportFlow()!;
  const placed = flow.value?.uploadFindings?.placed ?? [], here = flow.prints.filter(print => print.view === flow.view && !placed.includes(print.id));
  if (!here.length && !flow.findingPrints) return null;
  const kept = here.filter(print => print.keep).length;
  return <section className="gi-prints" aria-label="Prints found">
    <h3>{flow.findingPrints && !here.length ? 'Finding prints…' : `${here.length} ${here.length === 1 ? 'print' : 'prints'} found`}{here.length > 0 && <small>{kept} to redraw</small>}</h3>
    {here.length > 0 && <ul>{here.map(print => <li key={print.id} data-keep={print.keep || undefined}>
      <button type="button" className="gi-print" aria-pressed={print.keep} aria-label={`${print.keep ? 'Leave out' : 'Redraw'} this print`} onClick={() => flow.togglePrint(print.view, print.id)}>
        <img src={print.dataUrl} alt=""/>
        <span className="gi-print-check" aria-hidden="true">{print.keep && <Check size={10} strokeWidth={3}/>}</span>
      </button>
    </li>)}</ul>}
    {here.some(print => print.inside) && <p className="gi-tip">Labels inside the garment are left off. Tick one to have it drawn.</p>}
    {here.length > 0 && <p className="gi-tip">Ceriga AI redraws ticked prints as shapes and text you can edit. No picture goes on the garment.</p>}
  </section>;
}

function GarmentGlyph({ back = false }: { back?: boolean }) {
  return <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
    <path d="M23 9 12 14 5 31l8 4 4-9v29h30V26l4 9 8-4-7-17-11-5c-1 4-5 7-9 7s-8-3-9-7Z"/>
    {!back && <path d="M23 9c1 4 5 7 9 7s8-3 9-7" opacity=".5"/>}
    <path d="M17 49h30" opacity=".35" strokeDasharray="2 3"/>
  </svg>;
}

/** The other side of a design saved with a tech pack, ready to use instead of uploading it again. */
function SavedDesign({ side }: { side: View }) {
  const flow = useImportFlow(), image = flow?.references.find(item => item.view === side);
  if (!image || !flow) return null;
  return <button type="button" className="gi-saved" onClick={() => flow.useReference(image)}><img src={image.src} alt=""/><span>Use the {side} from your tech pack</span><ArrowRight size={14} aria-hidden="true"/></button>;
}
