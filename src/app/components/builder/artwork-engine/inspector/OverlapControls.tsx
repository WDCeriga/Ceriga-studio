import { useEffect, useRef, useState } from 'react';
import type { DesignElement } from '../../PrintStudioEditor';
import { StudioFold, StudioRange } from '../../shell/StudioControls';
import { useArtworkDocument } from '../../printsStudio/ArtworkDocumentContext';
import { useAssetWorkspaceContext } from '../../printsStudio/AssetWorkspace';
import { loadFontLibrary } from '../../printsStudio/designLibrary';
import { friendlyError } from '../../../../lib/friendlyError';
import { backdropLayer } from '../../../../lib/canvasBackdrop';
import { applyOverlap, crossedBy, overlapModeOf, overlapParts, OVERLAP_MODES, type OverlapMode } from '../geometry/overlapModes';
import { inkOf } from '../state/sharedProperties';
import { OverlapGlyph } from './OverlapGlyph';
import './overlap.css';

/** Tiles for how the chosen objects cross, with the gap and colour that belong to the choice. */
export function OverlapControls({ elements, ids, onChange, piece, keep }: { elements: DesignElement[]; ids: string[]; keep?: string; onChange: (elements: DesignElement[], id: string) => void; piece?: DesignElement }) {
  const [error, setError] = useState(''), latest = useRef(elements); latest.current = elements;
  const parts = overlapParts(elements, ids), workspace = useAssetWorkspaceContext();
  useEffect(() => setError(''), [ids.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!parts) return null;
  const { front, behind, modes } = parts, active = overlapModeOf(elements, front, behind), cut = front.cutOut ?? behind.find(item => item.cutOut?.ids.includes(front.id))?.cutOut, partner = new Set([front.id, ...behind.map(item => item.id)]);
  const run = async (mode: OverlapMode) => {
    const from = elements; setError('');
    try { const result = await applyOverlap(from, ids, mode, { fonts: loadFontLibrary() }); if (latest.current === from) onChange(result.elements, result.elements.some(item => item.id === keep) ? keep! : result.selectedId); }
    catch (reason) { setError(friendlyError(reason, 'That could not be applied here.')); }
  };
  const setGap = (gap: number) => onChange(elements.map(item => partner.has(item.id) && item.cutOut?.ids.some(id => partner.has(id)) ? { ...item, cutOut: { ...item.cutOut, gap: gap || undefined } } : item), keep ?? front.id);
  const pieces = elements.filter(item => item.overlapOf && partner.has(item.overlapOf.a) && partner.has(item.overlapOf.b)), canvas = backdropLayer(elements)?.canvasBackdrop?.colours[0] ?? workspace?.project?.background;
  const paint = (colour: string) => onChange(elements.map(item => pieces.includes(item) ? { ...item, color: colour, shapeFillColor: colour } : item), keep ?? (piece ?? pieces[0]!).id);
  const colours = [...new Set([canvas, '#ffffff', ...behind.map(inkOf), inkOf(front)].filter((colour): colour is string => Boolean(colour && /^#[\da-f]{6}$/i.test(colour))).map(colour => colour.toLowerCase()))].slice(0, 7);
  return <div className="cx-overlap">
    <div className="cx-overlap-modes" role="group" aria-label="Where they cross">{OVERLAP_MODES.filter(mode => modes.includes(mode.id)).map(mode => <button key={mode.id} type="button" aria-pressed={active === mode.id} data-tip={mode.hint} aria-label={`${mode.label}: ${mode.hint}`} onClick={() => void run(mode.id)}><OverlapGlyph mode={mode.id} /><span>{mode.label}</span></button>)}</div>
    {cut && (active === 'gap' || active === 'through' || active === 'hollow') && <StudioRange label="Gap" unit="" min={0} max={40} step={.5} value={cut.gap ?? 0} onChange={setGap} />}
    {active === 'colour' && pieces.length > 0 && <div className="cx-overlap-inks" role="group" aria-label="Overlap colour">{colours.map(colour => <button key={colour} type="button" aria-label={`Overlap colour ${colour}`} aria-pressed={pieces[0]!.shapeFillColor?.toLowerCase() === colour} style={{ background: colour }} onClick={() => paint(colour)} />)}</div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

/** For one selected object: how it meets everything underneath it. */
export function ObjectOverlapFold({ element }: { element: DesignElement }) {
  const artwork = useArtworkDocument();
  if (!artwork || element.locked || element.patternTarget) return null;
  const { elements } = artwork, link = element.overlapOf;
  const under = link ? [] : crossedBy(elements, element), ids = link ? [link.a, link.b] : under.length ? [...under.map(item => item.id), element.id] : [];
  const parts = overlapParts(elements, ids);
  if (!parts) return null;
  const active = overlapModeOf(elements, parts.front, parts.behind), names = parts.behind.length === 1 ? parts.behind[0]!.layerName ?? (parts.behind[0]!.type === 'text' ? parts.behind[0]!.content : 'the shape behind') : `${parts.behind.length} objects behind`;
  return <StudioFold title="Overlap" rowHeight={40} value={active ? OVERLAP_MODES.find(mode => mode.id === active)!.label : 'Mixed'}>
    <p className="cx-overlap-note">Where it crosses {names.slice(0, 40)}</p>
    <OverlapControls elements={elements} ids={ids} piece={link ? element : undefined} keep={element.id} onChange={artwork.onChange} />
  </StudioFold>;
}
