import { useRef, useState } from 'react';
import { Brush, Gem, Grid3x3, Palette, PenTool, Scan, ScanLine, Scissors, Waves, Sticker, UserRound, Crop, Layers2 } from 'lucide-react';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import { StudioFold } from '../../shell/StudioControls';
import { useArtworkDocument } from '../../printsStudio/ArtworkDocumentContext';
import { usePrintsStudio } from '../../printsStudio/PrintsStudioContext';
import { friendlyError } from '../../../../lib/friendlyError';
import { activeLooks } from '../../../../lib/imageFilters';
import type { TurnKind } from './turnIntoActions';
import './turn-into.css';

export type TurnTile = TurnKind | 'straighten' | 'objects';
export const TURN_TILES: { id: TurnTile; label: string; hint: string; icon: typeof Gem }[] = [
  { id: 'vector', label: 'Vector', hint: 'Sharp at any size, with editable shapes', icon: PenTool }, { id: 'lines', label: 'Clean lines', hint: 'Tidies a pencil or pen drawing', icon: ScanLine }, { id: 'silhouette', label: 'Silhouette', hint: 'One solid shape', icon: UserRound },
  { id: 'stencil', label: 'Stencil', hint: 'Cut-out shape with bridges', icon: Scissors }, { id: 'sticker', label: 'Sticker border', hint: 'White edge round the picture', icon: Sticker }, { id: 'pattern', label: 'Pattern', hint: 'Repeats it as a pattern', icon: Grid3x3 },
  { id: 'brush', label: 'Brush', hint: 'Paint with this picture', icon: Brush }, { id: 'stitches', label: 'Stitches', hint: 'Looks embroidered', icon: Waves }, { id: 'gems', label: 'Gems', hint: 'Looks like rhinestones', icon: Gem },
  { id: 'colours', label: 'Get colours', hint: 'Adds its colours to your recents', icon: Palette }, { id: 'trim', label: 'Trim edges', hint: 'Removes empty space', icon: Crop }, { id: 'straighten', label: 'Straighten', hint: 'Flattens a photo of a page', icon: Scan }, { id: 'objects', label: 'Split objects', hint: 'Each object on its own layer', icon: Layers2 },
];

type Studio = ReturnType<typeof usePrintsStudio>;
type Doc = { elements: () => DesignElement[]; onChange: (elements: DesignElement[], id?: string) => void; onSelect?: (id: string | null) => void };
let running = false;
/** Shared by the picture panel and the floating bar, so both always do the same thing. */
export async function runTurnInto(id: TurnTile, element: DesignElement, studio: Studio, doc: Doc, ink: string) {
  if (running || element.locked) return; running = true;
  // A short job finishes before a message would be read, so only a slow one says it is working.
  let note: string | number | undefined; const slow = window.setTimeout(() => { note = toast.loading('Converting your picture…'); }, 700);
  try {
    const tools = await import('./turnIntoActions');
    if (id === 'straighten') { const corners = await tools.findPage(element); studio.setTool('select'); studio.setAreaEditing({ id: element.id, area: { parts: [] }, corners }); return; }
    if (id === 'objects') { const issue = tools.splitIssue(element); if (issue) { toast(issue); return; } studio.setTool('select'); studio.setAreaEditing({ id: element.id, area: { parts: [] }, split: { detail: 50, objects: [] } }); return; }
    const result = await tools.turnInto(id, element, doc.elements, ink);
    if (!doc.elements().some(item => item.id === element.id)) return;
    if (result.elements) doc.onChange(result.elements, result.selectedId);
    if (result.brush) { doc.onSelect?.(null); studio.setSelectionIds([]); studio.setPanel('brush'); studio.setTool('brush'); studio.setBrushPreset(result.brush.base); studio.patchBrush(result.brush.settings); studio.setBrushSize(result.brush.size); studio.setGrain(result.brush.grain); }
    if (result.message) toast(result.message);
  } catch (error) { toast.error(friendlyError(error, 'This picture could not be converted. Try again.')); }
  finally { running = false; window.clearTimeout(slow); if (note !== undefined) toast.dismiss(note); }
}

/** One tap turns a picture into something else you can print, cut, stitch or draw with. */
export function TurnIntoControls({ element, ink }: { element: DesignElement; ink: string }) {
  const studio = usePrintsStudio(), artwork = useArtworkDocument(), latest = useRef(artwork), [busy, setBusy] = useState<TurnTile | null>(null); latest.current = artwork;
  if (!artwork) return null;
  const on = new Set(activeLooks(element.imageFilter).map(look => look.id)), pressed = (id: TurnTile) => id === 'stitches' ? on.has('satin-embroidery') : id === 'gems' ? on.has('crystal-gems') : undefined;
  const run = async (id: TurnTile) => { setBusy(id); await runTurnInto(id, element, studio, { elements: () => latest.current!.elements, onChange: (next, select) => latest.current!.onChange(next, select), onSelect: next => latest.current!.onSelect(next) }, ink); setBusy(null); };
  return <StudioFold title="Turn into" hint="Vector, stencil, sticker, pattern & more"><div className="cx-turn" role="group" aria-label="Turn this picture into">
    {TURN_TILES.map(({ id, label, icon: Icon }) => <button key={id} type="button" disabled={Boolean(busy)} data-busy={busy === id || undefined} aria-pressed={pressed(id)} onClick={() => void run(id)}><Icon size={17} strokeWidth={1.6} /><span>{label}</span></button>)}
  </div></StudioFold>;
}
