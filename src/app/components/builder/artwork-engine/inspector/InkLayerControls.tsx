import { useEffect, useState } from 'react';
import { Eye, EyeOff, Minus, Plus } from 'lucide-react';
import type { DesignElement } from '../../PrintStudioEditor';
import { PaintInput } from '../../PrintStudioColorPopover';
import { useArtworkDocument } from '../../printsStudio/ArtworkDocumentContext';
import { usePrintsStudio } from '../../printsStudio/PrintsStudioContext';
import { StudioFold } from '../../shell/StudioControls';
import { ungroupDesignLayer, ungroupLayersIssue } from '../../../../lib/designGroups';
import { filteredImagePixels, paintFilteredImage } from '../../../../lib/imageFilterRendering';
import { inkLayerOf, inkName, isBase, joinInks, printColours, setInk, splitIntoInks, toggleBase } from '../../../../lib/printColours';
import './image-looks.css';

const MAX_INKS = 8;

/** Finds a picture's print colours and turns it into one layer per ink. */
export function SplitColourControls({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const [open, setOpen] = useState(false), [count, setCount] = useState<number>(), [colours, setColours] = useState<string[]>([]), [left, setLeft] = useState<string[]>([]), [error, setError] = useState('');
  const looks = JSON.stringify(element.imageFilter ?? null), grade = JSON.stringify(element.imageGrade ?? null), isInk = Boolean(inkLayerOf(element));
  useEffect(() => {
    if (!open || isInk) return;
    let live = true; setError('');
    const settings = JSON.parse(looks) as DesignElement['imageFilter'] | null;
    filteredImagePixels(element.content, settings ?? { id: 'none' }, 512, JSON.parse(grade) ?? undefined).then(pixels => {
      if (!live) return;
      // Read the picture as it looks now, with its effects on.
      const canvas = document.createElement('canvas'); paintFilteredImage(canvas, pixels, settings?.intensity ?? 100);
      const result = printColours(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data, count);
      setColours(result.colours); setLeft(value => value.filter(colour => result.colours.includes(colour)));
    }).catch(() => { if (live) setError('This picture could not be read. Upload it again, then retry.'); });
    return () => { live = false; };
  }, [open, isInk, element.content, looks, grade, count]);
  if (isInk) return null;
  const kept = colours.filter(colour => !left.includes(colour));
  return <StudioFold title="Split into print colours" rowHeight={40}>
    <SplitWatcher onOpen={setOpen} />
    <div className="cx-inks__count"><span>{colours.length ? `${colours.length} colour${colours.length === 1 ? '' : 's'} found` : error ? 'No colours found' : 'Finding colours…'}</span>
      <button type="button" aria-label="Fewer colours" disabled={colours.length < 2} onClick={() => setCount(Math.max(1, colours.length - 1))}><Minus size={14} /></button>
      <button type="button" aria-label="More colours" disabled={!colours.length || (count ?? colours.length) >= MAX_INKS} onClick={() => setCount(Math.min(MAX_INKS, Math.max(count ?? 0, colours.length) + 1))}><Plus size={14} /></button></div>
    <div className="cx-inks__found" role="group" aria-label="Colours to keep">{colours.map(colour => <button key={colour} type="button" aria-pressed={!left.includes(colour)} onClick={() => setLeft(value => value.includes(colour) ? value.filter(item => item !== colour) : [...value, colour])}><i style={{ background: colour }} /><span>{inkName(colour)}</span></button>)}</div>
    {error ? <p className="artwork-library-hint" role="alert">{error}</p> : <p className="artwork-library-hint">Tap a colour to leave it out, such as the background.</p>}
    <button type="button" className="studio-solid-action" disabled={!kept.length || element.locked || Boolean(element.color)} onClick={() => update(splitIntoInks(element, colours, kept))}>{kept.length ? `Split into ${kept.length} layer${kept.length === 1 ? '' : 's'}` : 'Split into layers'}</button>
    {element.color && <p className="artwork-library-hint">This picture prints in one colour. Choose Original colours in Appearance to split it.</p>}
  </StudioFold>;
}
/** The fold only mounts its content while open, so colours are read when they are needed. */
function SplitWatcher({ onOpen }: { onOpen: (open: boolean) => void }) { useEffect(() => { onOpen(true); return () => onOpen(false); }, [onOpen]); return null; }

/** The inks of a split picture: recolour, hide, add a white base, or go back to one picture. */
export function InkLayerControls({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const artwork = useArtworkDocument(), studio = usePrintsStudio(), children = element.children ?? [], base = children.some(isBase), issue = ungroupLayersIssue(element);
  const change = (id: string, edit: (child: DesignElement) => DesignElement) => update({ children: children.map(child => child.id === id ? edit(child) : child) });
  const separate = () => {
    if (!artwork || issue) return;
    const ids = new Set(children.map(child => child.id)), next = ungroupDesignLayer(artwork.elements, element.id, () => crypto.randomUUID());
    const first = next.find(item => ids.has(item.id))?.id ?? next.find(item => !artwork.elements.some(old => old.id === item.id))?.id;
    studio.setSelectionIds([]); artwork.onChange(next, first); artwork.onSelect(first ?? null);
  };
  const inks = children.filter(child => !isBase(child));
  return <StudioFold title="Print colours" open value={`${inks.length} ink${inks.length === 1 ? '' : 's'}${base ? ' + base' : ''}`}><fieldset disabled={element.locked}>
    <div className="cx-inks" role="list" aria-label="Print colours, first printed at the top">{children.map(child => {
      const ink = inkLayerOf(child)?.inkColor ?? '#171717', name = child.layerName ?? 'Ink';
      return <div key={child.id} role="listitem" className="cx-inks__row" data-hidden={child.hidden || undefined}>
        <PaintInput allowGradients={false} ariaLabel={`${name} colour`} className="cx-ink-swatch" value={ink} onChange={event => { const colour = event.target.value; change(child.id, item => ({ ...setInk(item, { inkColor: colour }), colourSlots: undefined, layerName: item.layerName === `${inkName(ink)} ink` ? `${inkName(colour)} ink` : item.layerName })); }} />
        <span>{name}<small>{ink.toUpperCase()}</small></span>
        <button type="button" aria-label={`${child.hidden ? 'Show' : 'Hide'} ${name}`} aria-pressed={!child.hidden} onClick={() => change(child.id, item => ({ ...item, hidden: item.hidden ? undefined : true }))}>{child.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
      </div>;
    })}</div>
    <label className="studio-switch"><span>White base for dark garments</span><input type="checkbox" checked={base} onChange={() => update(toggleBase(element))} /></label>
    <div className="cx-inks__actions">
      {artwork && <button type="button" className="studio-outline-action" disabled={Boolean(issue)} onClick={separate}>Edit inks separately</button>}
      <button type="button" className="studio-outline-action" onClick={() => update(joinInks(element))}>Back to one picture</button>
    </div>
  </fieldset></StudioFold>;
}
