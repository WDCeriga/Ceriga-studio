import { tidyCanvasLayers } from '../../../lib/canvasBackdrop';
import {resizeCanvasTextures} from '../../../lib/canvasTexture';
import {artworkBounds} from '../../../lib/artworkGeometry';
import {placeNativeStudioAsset,type AssetPlacement} from '../../../lib/studioArtwork';
import {setFontWorkspace} from '../../../lib/workspaceFonts';
import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../../contexts/AuthContext';
import { listAssetProjects, listLocalAssetProjects, saveAssetProject, type AssetProject } from '../../../lib/assetLibrary';
import { deleteStoredAsset, readStoredAssets, withAssetLock, writeStoredAsset } from '../../../lib/assetLibraryStorage';
import { exportAssetArtboard } from '../../../lib/exportAssetArtboard';
import type { DesignElement } from '../PrintStudioEditor';
import { friendlyError } from '../../../lib/friendlyError';


type Point = { x: number; y: number };
/** What happens once artwork is saved. It only goes on a garment when the customer asked for that. */
export type AfterSave = { then: 'stay' } | { then: 'close' } | { then: 'garment'; placement?: AssetPlacement };
type Snapshot = { project: AssetProject; selectedId: string | null };
/** Same artwork? Compared part by part: pictures are megabytes of text, so they are never rebuilt just to compare them. */
const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every(key => sameValue(left[key], right[key]));
};
const sameArtwork = (a: AssetProject | null, b: AssetProject | null) => a === b || Boolean(a && b && a.name === b.name && a.width === b.width && a.height === b.height && a.background === b.background && sameValue(a.elements, b.elements));
const clone = <T,>(value: T): T => structuredClone(value);
const message = (error: unknown) => friendlyError(error, 'This artwork couldn’t be saved. Try again in a moment.');

/**
 * Asset Studio artboards are often large, and artwork added at the garment's default size looks tiny on them.
 * A single new piece of text starts at about a tenth of the artboard's short side in type size, and a new shape at
 * about 36% of it, scaled around its centre. Drawn paths, brush strokes, images and duplicates keep their size.
 */
export function sizeNewArtwork(project: { width: number; height: number; elements: DesignElement[] }, next: DesignElement[]): DesignElement[] {
  const before = new Set(project.elements.map(element => element.id)), added = next.filter(element => !before.has(element.id));
  if (added.length !== 1) return next;
  const element = added[0], short = Math.min(project.width, project.height), size = Math.max(element.width, element.height);
  if (!(element.type === 'text' || element.type === 'shape') || element.content === 'custom-path' || element.shapeBrush || element.booleanOperation || element.letteringSource || !short || !size) return next;
  if (project.elements.some(other => other.type === element.type && other.content === element.content && Math.abs(other.width - element.width) < .5 && Math.abs(other.height - element.height) < .5)) return next;
  const scale = element.type === 'text' ? short * .1 / Math.max(1, element.fontSize ?? 30) : short * .36 / size;
  if (scale <= 1.05) return next;
  const grown: DesignElement = { ...element, width: element.width * scale, height: element.height * scale, ...(element.type === 'text' ? { fontSize: (element.fontSize ?? 30) * scale } : {}), ...(element.borderWidth ? { borderWidth: element.borderWidth * Math.sqrt(scale) } : {}) };
  return next.map(item => item.id === element.id ? grown : item);
}

export function useAssetWorkspace({ onPlaceOnGarment, garmentSide = 'front' }: { onPlaceOnGarment: (asset: AssetProject, point?: Point, placement?: AssetPlacement) => void; garmentSide?: 'front' | 'back' }) {
  const { user, authReady } = useAuth();
  const userId = user?.id ?? null;
  useEffect(()=>{if(authReady)void setFontWorkspace(userId).catch(()=>{});},[userId,authReady]);
  const scope = `asset-draft:${userId ?? 'guest'}`;
  const scopeRef = useRef(scope);
  const documentScope = useRef(scope);
  scopeRef.current = scope;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const snapshotRef = useRef(snapshot);
  const [baseline, setBaseline] = useState<AssetProject | null>(null);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingNext = useRef<AfterSave>({ then: 'stay' });
  /** Set the moment a save is confirmed and the page moves to the garment: React has not redrawn yet, but nothing is unsaved. */
  const safeToLeave = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [library, setLibrary] = useState<AssetProject[]>([]);
  const [recovery, setRecovery] = useState<AssetProject | null>(null);
  const [confirmBack, setConfirmBack] = useState(false);
  const [nameRequest, setNameRequest] = useState<{ asNew: boolean } | null>(null);
  const [nameInput, setNameInput] = useState('');
  const project = snapshot?.project ?? null;
  const dirty = useMemo(() => project !== null && !sameArtwork(project, baseline), [project, baseline]);
  const updateSnapshot = useCallback((next: Snapshot | null) => { snapshotRef.current = next; setSnapshot(next); }, []);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    updateSnapshot(null); setPast([]); setFuture([]); setLibrary([]); setRecovery(null); setError(null); setLibraryError(null);
    setConfirmBack(false); setNameRequest(null);
    void listAssetProjects(userId).then(assets => { if (!cancelled) setLibrary(assets); }).catch(async error => {
      if (cancelled) return;
      setLibraryError(`Cloud library unavailable: ${message(error)} Local copies are shown; saves will require cloud confirmation.`);
      try { const assets = await listLocalAssetProjects(userId); if (!cancelled) setLibrary(assets); } catch { /* Keep the original failure visible. */ }
    });
    void readStoredAssets(scope).then(records => { if (!cancelled) setRecovery(records.find(record => record.id === 'current')?.asset ?? null); }).catch(error => { if (!cancelled) setError(message(error)); });
    return () => { cancelled = true; };
  }, [userId, scope, authReady, updateSnapshot]);

  useEffect(() => {
    if (!project || busy || documentScope.current !== scope) return;
    if (!dirty) {
      void withAssetLock(scope, () => deleteStoredAsset(scope, 'current')).catch(error => setError(message(error)));
      return;
    }
    // Artwork can hold megabytes of pictures: the safety copy is written once the edit settles, not on every step of a drag.
    // Edits never change a project in place, so it needs no copy of its own first.
    let written = false;
    const write = () => {
      if (written) return; written = true;
      void withAssetLock(scope, () => writeStoredAsset({ scope, id: 'current', asset: project, pending: true }))
        .catch(error => { if (scopeRef.current === scope) setError(`Draft recovery unavailable: ${message(error)}`); });
    };
    const timer = setTimeout(write, 700);
    window.addEventListener('pagehide', write);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', write); };
  }, [project, dirty, busy, scope]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const protect = (event: BeforeUnloadEvent) => { if (safeToLeave.current) return; event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty, busy]);

  const enter = useCallback((asset?: AssetProject) => {
    if (busyRef.current || snapshotRef.current || !authReady) return;
    const now = new Date().toISOString();
    const next = clone(asset ?? { id: crypto.randomUUID(), name: 'Untitled Asset', width: 600, height: 600, elements: [], preview: '', createdAt: now, updatedAt: now });
    next.elements = tidyCanvasLayers(next.elements);
    documentScope.current = scope;
    safeToLeave.current = false; setBaseline(next); setPast([]); setFuture([]); setError(null);
    updateSnapshot({ project: next, selectedId: null });
  }, [authReady, scope, updateSnapshot]);
  const resume = () => {
    if (!recovery || busyRef.current || snapshotRef.current) return;
    enter(recovery); setBaseline(null); setRecovery(null);
  };
  const changeProject = useCallback((patch: Partial<Pick<AssetProject, 'name' | 'width' | 'height' | 'background' | 'elements'>>, selectedId?: string | null,options?:{transient?:boolean}) => {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    const resized=patch.width!==undefined||patch.height!==undefined?{elements:resizeCanvasTextures(patch.elements??current.project.elements,patch.width??current.project.width,patch.height??current.project.height)}:{};
    const next = { project: { ...current.project, ...patch,...resized,...(patch.elements||resized.elements?{elements:tidyCanvasLayers(resized.elements??patch.elements!)}:{}) }, selectedId: selectedId === undefined ? current.selectedId : selectedId };
    if (!options?.transient&&!sameArtwork(next.project, current.project)) { setPast(items => [...items.slice(-99), current]); setFuture([]); }
    updateSnapshot(next);
  }, [updateSnapshot]);
  const change = useCallback((elements: DesignElement[], selectedId?: string | null,options?:{transient?:boolean}) => changeProject({ elements: options?.transient||!snapshotRef.current ? elements : sizeNewArtwork(snapshotRef.current.project, elements) }, selectedId,options), [changeProject]);
  const select = useCallback((id: string | null) => {
    if (snapshotRef.current && !busyRef.current) updateSnapshot({ ...snapshotRef.current, selectedId: id });
  }, [updateSnapshot]);
  const undo = useCallback(() => {
    if (busyRef.current || !snapshotRef.current || !past.length) return;
    setFuture(items => [...items, snapshotRef.current!]); updateSnapshot(past[past.length - 1]!); setPast(items => items.slice(0, -1));
  }, [past, updateSnapshot]);
  const redo = useCallback(() => {
    if (busyRef.current || !snapshotRef.current || !future.length) return;
    setPast(items => [...items, snapshotRef.current!]); updateSnapshot(future[future.length - 1]!); setFuture(items => items.slice(0, -1));
  }, [future, updateSnapshot]);
  const clearDraft = useCallback(() => withAssetLock(scope, () => deleteStoredAsset(scope, 'current')), [scope]);
  const discard = async () => {
    if (busyRef.current) return;
    try { await clearDraft(); updateSnapshot(null); setConfirmBack(false); setRecovery(null); setError(null); }
    catch (error) { setError(message(error)); }
  };
  const back = useCallback(() => {
    if (busyRef.current) return;
    if (dirty) setConfirmBack(true);
    else { updateSnapshot(null); void clearDraft().catch(error => setError(message(error))); }
  }, [dirty, clearDraft, updateSnapshot]);
  const save = useCallback(async ({ asNew = false, name: suppliedName, next }: { asNew?: boolean; name?: string; next?: AfterSave } = {}) => {
    const current = snapshotRef.current;
    if (!current || busyRef.current) return;
    // A name prompt finishes the same request, so it keeps what was asked for.
    if (suppliedName === undefined) pendingNext.current = next ?? { then: 'stay' };
    const typed = (suppliedName ?? current.project.name).trim();
    // A copy kept under the same name would look identical in the library.
    const name = asNew && !suppliedName && typed && library.some(item => item.id === current.project.id && item.name === typed) ? `${typed} copy`.slice(0, 120) : typed;
    if (!name || name === 'Untitled Asset') { setNameInput(''); setNameRequest({ asNew }); return; }
    busyRef.current = true; setBusy(true); setError(null); setNameRequest(null); setConfirmBack(false);
    const savingScope = scope;
    try {
      const preview = await exportAssetArtboard(current.project.width, current.project.height, current.project.elements, current.project.background);
      const now = new Date().toISOString();
      const saved = await saveAssetProject({ ...clone(current.project), name, preview, id: asNew ? crypto.randomUUID() : current.project.id, createdAt: asNew ? now : current.project.createdAt, updatedAt: now }, userId);
      if (scopeRef.current !== savingScope) throw new Error('The signed-in account changed. The saved asset remains in its original account.');
      setLibrary(items => [saved, ...items.filter(item => item.id !== saved.id)]);
      await clearDraft();
      setRecovery(null);
      const after = pendingNext.current;
      if (after.then === 'stay') {
        // Undo still works after saving; a copy's history belongs to the copy, never to the original.
        const own = (item: Snapshot): Snapshot => ({ ...item, project: { ...item.project, id: saved.id, createdAt: saved.createdAt, updatedAt: saved.updatedAt, group: saved.group } });
        setPast(items => items.map(own)); setFuture(items => items.map(own));
        setBaseline(saved); updateSnapshot({ project: saved, selectedId: snapshotRef.current?.selectedId ?? null });
        toast.success(asNew ? `Copy saved to your Asset Library as “${saved.name}”` : 'Saved to your Asset Library');
        return;
      }
      updateSnapshot(null); setPast([]); setFuture([]);
      safeToLeave.current = true;
      if (after.then === 'garment') onPlaceOnGarment(saved, undefined, after.placement);
      else toast.success('Saved to your Asset Library');
    } catch (error) { setError(message(error)); }
    finally { busyRef.current = false; setBusy(false); }
  }, [scope, userId, library, clearDraft, onPlaceOnGarment, updateSnapshot]);
  const insert = useCallback((asset: AssetProject, point?: Point) => {
    if (busyRef.current) return;
    const current = snapshotRef.current;
    // A saved asset arrives as its thumbnail shows it; its background is an editable layer.
    if (!current) { onPlaceOnGarment(asset, point, { background: asset.background }); return; }
    const width = Math.min(180, current.project.width * .5);
    const id = `asset-${crypto.randomUUID()}`;
    change([...current.project.elements, placeNativeStudioAsset(asset,{id,x:point?.x??current.project.width/2,y:point?.y??current.project.height/2,width,side:'front'},{background:asset.background})], id);
  }, [change, onPlaceOnGarment]);
  const saveSelectionToLibrary=useCallback(async(elements:DesignElement[],name:string)=>{
    const selected=elements.filter(element=>!element.hidden&&!element.tracingReference);if(!authReady||busyRef.current||!selected.length||!name.trim())throw new Error('Select artwork and give it a name first.');
    busyRef.current=true;setBusy(true);setError(null);const capturedScope=scope;
    try{const boxes=selected.map(artworkBounds),left=Math.min(...boxes.map(box=>box.x)),top=Math.min(...boxes.map(box=>box.y)),width=Math.max(32,Math.ceil(Math.max(...boxes.map(box=>box.x+box.width))-left+40)),height=Math.max(32,Math.ceil(Math.max(...boxes.map(box=>box.y+box.height))-top+40));
      const clean=(element:DesignElement):DesignElement=>({...clone(element),colourSlots:undefined,sketchOnly:false,side:'front',children:element.children?.map(clean)}),native=selected.map(element=>({...clean(element),x:element.x-left+20,y:element.y-top+20})),scale=Math.min(1,4096/width,4096/height),w=Math.max(32,Math.round(width*scale)),h=Math.max(32,Math.round(height*scale)),content=scale===1?native:[{id:crypto.randomUUID(),type:'group' as const,content:'saved-selection',x:w/2,y:h/2,width:w,height:h,rotation:0,groupSourceWidth:width,groupSourceHeight:height,children:native}],preview=await exportAssetArtboard(w,h,content);
      if(scopeRef.current!==capturedScope)throw new Error('The active workspace changed. Save the selection again in the intended workspace.');
      const now=new Date().toISOString(),asset=await saveAssetProject({id:crypto.randomUUID(),name:name.trim(),width:w,height:h,elements:content,preview,createdAt:now,updatedAt:now},userId);if(scopeRef.current===capturedScope)setLibrary(items=>[asset,...items]);return asset;
    }catch(error){setError(message(error));throw error}finally{busyRef.current=false;setBusy(false)}
  },[scope,userId,authReady]);
  return { garmentSide, placeOnGarment: onPlaceOnGarment, saveSelectionToLibrary,project, selectedId: snapshot?.selectedId ?? null, select, change, changeProject, undo, redo, canUndo: !busy && past.length > 0, canRedo: !busy && future.length > 0, busy, dirty, enter, back, save, insert, library, error, libraryError, recovery, resume, confirmBack, setConfirmBack, discard, nameRequest, setNameRequest, nameInput, setNameInput, authReady };
}
