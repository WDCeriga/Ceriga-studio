import { PaintInput } from '../../PrintStudioColorPopover';
import { useContext, useMemo, useRef, useState } from 'react';
import { ArtworkSurfaceContext } from '../../printsStudio/ArtworkSurfaceContext';
import { useArtworkScene } from '../state/scene';
import { applyTextRecipe, clearTextRecipe } from '../typography/recipes';
import type { DesignElement } from '../../PrintStudioEditor';
import { alignArtwork, arrangeArtwork, distributeArtwork, type Area } from '../../../../lib/artworkArrange';
import { ContextToolbar, useSelectionAnchor } from './ContextToolbar';
import { contextActionsFor, type ContextHandlers } from './contextActions';
import { inkOf, selectionColours, recolourSelection, inkPatch } from '../state/sharedProperties';
import { groupDesignLayers, groupLayersIssue } from '../../../../lib/designGroups';
import { useCombine } from './useCombine';
import { startShapeBuilder } from '../state/shapeBuilder';
import { createRepeat } from '../geometry/repeat';
import { blendIssue, createBlend } from '../geometry/blend';
import { applyOverlap, overlapModeOf, overlapParts } from '../geometry/overlapModes';
import { createReflection } from '../geometry/fade';
import { placeTextInside, textAndShape, warpTextToShape, bendTextInShape } from '../geometry/textFit';
import { outlineTextForCombine } from '../geometry/combine';
import { createBoolean } from '../../../../lib/booleanArtwork';
import { loadFontLibrary } from '../../printsStudio/designLibrary';
import { usePrintsStudio } from '../../printsStudio/PrintsStudioContext';
import { revealImageTool } from '../state/imageTool';
import { clearRestyle, restyleDrawing } from '../../../../lib/drawingRestyle';
import { BRUSH_PRESETS, type BrushPreset } from '../../../../lib/drawingBrush';
import { TEXT_EFFECTS, createShapeEffect, type TextEffectId } from '../../../../lib/textEffects';

const QUICK_DRAWING_EFFECTS = (['distressed', 'halftone', 'riso', 'screen-print', 'sticker', 'glow', 'long-shadow', 'gradient'] as TextEffectId[]).map(id => ({ id, label: TEXT_EFFECTS.find(effect => effect.id === id)?.label ?? id }));
const QUICK_RESTYLES = ['inflate', 'stipple-tube', 'puffy-paint', 'balloon', 'chrome-tube', 'neon-tube', 'halo-line', 'hairline', 'spray', 'chalk', 'marker', 'pen'].map(id => ({ id, label: BRUSH_PRESETS.find(brush => brush.id === id)?.label ?? id }));
import { SIMILAR_LABELS, canPasteStyle, copyStyle, pasteStyle, similarChoices, similarTo, useCopiedStyle } from '../state/artworkStyle';
import { toast } from 'sonner';
import { finishPicture } from '../image/turnIntoActions';
import { TURN_TILES, runTurnInto } from '../image/TurnInto';
import { FinishPicker } from './FinishPicker';
import { materialOf, setMaterial, takesMaterial } from '../../../../lib/artworkMaterial';
import { useNewObjectInk } from '../state/useNewObjectInk';
import { cutLook, imageFilterControls, retouchStrokes, setCutLook, setTopLook, topLook, type ImageFilterId } from '../../../../lib/imageFilters';

const IMAGE_LOOKS: { id: ImageFilterId; label: string }[] = [{ id: 'none', label: 'Original' }, { id: 'bw', label: 'B&W' }, { id: 'vintage', label: 'Vintage' }, { id: 'film', label: 'Film' }, { id: 'washed', label: 'Washed' }, { id: 'duotone', label: 'Duotone' }, { id: 'halftone', label: 'Halftone dots' }, { id: 'see-through-halftone', label: 'See-through dots' }, { id: 'dither', label: 'Dither' }, { id: 'screen-print', label: 'Screen print' }, { id: 'threshold', label: 'Stencil' }];

/** Every colour in the selection as its own swatch. Changing one recolours it everywhere it is used. */
function SelectionColours({ elements, ids, onChange }: { elements: DesignElement[]; ids: string[]; onChange: (next: DesignElement[]) => void }) {
  const colours = selectionColours(elements.filter(element => ids.includes(element.id)));
  if (!colours.length) return null;
  const shown = colours.slice(0, 5);
  return <span className="cx-selection-colours" role="group" aria-label="Selection colours">{shown.map(group => <ColourWell key={group.colour + group.uses.map(use => use.key).join()} label={group.labels.join(', ') + (group.uses.length > 1 ? ` · ${group.uses.length} places` : '')} value={group.colour} onChange={colour => onChange(recolourSelection(elements, group.uses, colour))} />)}{colours.length > shown.length && <small>+{colours.length - shown.length}</small>}</span>;
}

/** A quiet round colour well for the context toolbar. */
function ColourWell({ value, onChange, label }: { value: string; onChange: (hex: string) => void; label: string }) {
  return <PaintInput className="cx-colour-well" ariaLabel={label} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#171717'} onChange={event => onChange(event.target.value)} />;
}

/**
 * Hosts the engine's context toolbar inside an Artwork canvas. The editor supplies its existing
 * operations; this component decides the actions (plan §7) and where the bar sits.
 */
export function ArtworkContextBar({ elements, selectedId, selectionIds, hidden, printArea, onChange, onDuplicate, onRemove, onUpdate, onEditText, onCrop }: {
  elements: DesignElement[];
  selectedId: string | null;
  selectionIds: string[];
  hidden: boolean;
  printArea?: Area;
  onChange: (elements: DesignElement[], selectedId?: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: Partial<DesignElement>) => void;
  onEditText: (id: string) => void;
  onCrop: (id: string) => void;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const studio = usePrintsStudio(), latest = useRef({ elements, onChange }), ink = useNewObjectInk(studio.color);
  latest.current = { elements, onChange };
  const scene = useArtworkScene();
  const onSurface = useContext(ArtworkSurfaceContext);
  const multi = selectionIds.length > 1;
  const ids = multi ? selectionIds : selectedId ? [selectedId] : [];
  const anchor = useSelectionAnchor(host, hidden ? [] : ids);
  const selected = !multi && selectedId ? elements.find(element => element.id === selectedId) : undefined;
  const area = printArea && printArea.width > 0 ? printArea : undefined;
  const pair = multi && !hidden ? textAndShape(elements, ids) : null;
  const fonts = useMemo(() => loadFontLibrary(), []);
  const knockoutId = useRef<string | null>(null);
  const fitRun = async (work: () => Promise<DesignElement[]>, selectId: string | undefined) => {
    try { const next = await work(); onChange(next, selectId ?? knockoutId.current ?? undefined); studio.setSelectionIds([]); studio.setSelectionAdditive(false); }
    catch (error) { console.warn('Text + shape', error); }
  };
  const crossing = multi && !hidden ? overlapParts(elements, ids) : null;
  const combine = useCombine(elements, multi && !hidden ? ids : [], (next, id) => { onChange(next, id); studio.setSelectionIds([]); studio.setSelectionAdditive(false); studio.setBooleanPreview([]); });


  const styleSource = useCopiedStyle();
  const handlers: ContextHandlers = {
    copyStyle: selected ? () => copyStyle(selected) : undefined,
    pasteStyle: styleSource && elements.some(element => ids.includes(element.id) && canPasteStyle(element) && element.id !== styleSource.id) ? () => onChange(pasteStyle(elements, ids, styleSource), selectedId ?? undefined) : undefined,
    selectSimilar: selected ? similarChoices(selected).map(by => ({ by, ids: similarTo(elements, selected, by) })).filter(item => item.ids.length > 1).map(item => ({ label: SIMILAR_LABELS[item.by], count: item.ids.length, run: () => studio.setSelectionIds(item.ids) })) : undefined,
    duplicate: () => {
      if (!multi && selectedId) { onDuplicate(selectedId); return; }
      const copies = elements.filter(element => ids.includes(element.id)).map((element, index) => ({ ...element, id: `${Date.now()}-${index}`, x: element.x + 12, y: element.y + 12, locked: false }));
      onChange([...elements, ...copies], copies[0]?.id);
    },
    remove: () => {
      if (!multi && selectedId) { onRemove(selectedId); return; }
      onChange(elements.filter(element => !ids.includes(element.id) || element.locked), undefined);
    },
    flip: axis => { if (selected) onUpdate(selected.id, axis === 'x' ? { flipHorizontal: !selected.flipHorizontal } : { flipVertical: !selected.flipVertical }); },
    toggleLock: () => { if (selected) onUpdate(selected.id, { locked: !selected.locked }); },
    arrange: direction => onChange(arrangeArtwork(elements, ids, direction), selectedId ?? undefined),
    editText: selected?.type === 'text' ? () => onEditText(selected.id) : undefined,
    crop: selected?.type === 'image' ? () => onCrop(selected.id) : undefined,
    chooseArea: selected?.type === 'image' ? () => studio.setAreaEditing({ id: selected.id, area: { parts: [] } }) : undefined,
    retouch: selected?.type === 'image' ? () => studio.setAreaEditing({ id: selected.id, area: { parts: [] }, retouch: retouchStrokes(selected.imageFilter) }) : undefined,
    finish: selected && takesMaterial(selected) ? <FinishPicker active={materialOf(selected)} onPick={id => { if (selected.type === 'image') { void finishPicture(selected, id).then(next => { if (next) onUpdate(selected.id, next); else toast('This picture has all the effects it can hold. Remove one first.'); }); return; } const patch = setMaterial(selected, id); if (patch) onUpdate(selected.id, patch); }} onAdjust={() => {
      if (selected.type === 'image') { revealImageTool('look'); return; }
      const panel = document.querySelector<HTMLDetailsElement>('.studio-effects-panel'); if (panel) { panel.open = true; requestAnimationFrame(() => panel.scrollIntoView({ block: 'start', behavior: 'smooth' })); }
    }} /> : undefined,
    makeVector: selected?.type === 'drawing' && selected.drawing?.strokes.length ? () => revealImageTool('vector') : undefined,
    drawingEffects: selected?.type === 'drawing' && selected.drawing?.strokes.length ? {
      options: QUICK_DRAWING_EFFECTS, active: (selected.shapeEffects ?? []).map(effect => effect.type),
      toggle: id => { const current = selected.shapeEffects ?? [], has = current.some(effect => effect.type === id); onUpdate(selected.id, { shapeEffects: has ? current.filter(effect => effect.type !== id) : [...current, { ...createShapeEffect(id as TextEffectId), id: crypto.randomUUID() }] }); },
    } : undefined,
    restyle: selected?.type === 'drawing' && selected.drawing?.strokes.length ? {
      active: selected.drawingRestyle?.preset ?? selected.drawing.strokes[0].settings.brushPreset, options: QUICK_RESTYLES,
      apply: id => onUpdate(selected.id, restyleDrawing(selected, id as BrushPreset)),
      clear: selected.drawingRestyle ? () => onUpdate(selected.id, clearRestyle(selected)) : undefined,
    } : undefined,
    image: selected?.type === 'image' ? {
      looks: IMAGE_LOOKS, look: topLook(selected.imageFilter)?.id ?? 'none',
      setLook: id => {
        onUpdate(selected.id, { imageFilter: setTopLook(selected.imageFilter, id as ImageFilterId) });
        // Looks printed in inks open their colours, so the ink can be chosen straight away.
        if (imageFilterControls(id as ImageFilterId).some(control => control.key === 'shadowColor')) revealImageTool('look');
      },
      cutout: Boolean(selected.imageGrade?.cutout) || cutLook(selected.imageFilter)?.id === 'remove-background',
      toggleCutout: () => {
        const looked = cutLook(selected.imageFilter)?.id === 'remove-background', on = Boolean(selected.imageGrade?.cutout) || looked;
        onUpdate(selected.id, { imageGrade: { ...selected.imageGrade, cutout: on ? undefined : { id: 'remove-background', intensity: 100 } }, ...(looked ? { imageFilter: setCutLook(selected.imageFilter) } : {}) });
      },
      recolour: () => revealImageTool('recolour'),
      turnInto: TURN_TILES.map(({ id, label, hint, icon: Icon }) => ({ id, label, hint, icon: <Icon size={16} />, run: () => void runTurnInto(id, selected, studio, { elements: () => latest.current.elements, onChange: (next, select) => latest.current.onChange(next, select) }, ink) })),
    } : undefined,
    align: (to, scope) => onChange(alignArtwork(elements, ids, to, scope === 'print-area' ? area : undefined), selectedId ?? undefined),
    distribute: axis => onChange(distributeArtwork(elements, ids, axis), selectedId ?? undefined),
    group: multi && !groupLayersIssue(elements, ids) ? () => { const id = crypto.randomUUID(); onChange(groupDesignLayers(elements, ids, id), id); studio.setSelectionIds([]); studio.setSelectionAdditive(false); } : undefined,
    combine: multi && !combine.issue ? { previews: combine.previews, run: op => void combine.run(op), builder: () => { studio.setBooleanPreview([]); startShapeBuilder(ids); } } : undefined,
    overlap: crossing ? { modes: crossing.modes, active: overlapModeOf(elements, crossing.front, crossing.behind), run: mode => { const made = { id: crossing.front.id }; void fitRun(async () => { const result = await applyOverlap(elements, ids, mode, { fonts }); made.id = result.selectedId; knockoutId.current = result.selectedId; return result.elements; }, undefined); } } : undefined,
    repeat: selected && !selected.artworkRepeat && selected.type !== 'group' ? mode => { const id = crypto.randomUUID(); onChange(createRepeat(elements, selected.id, mode, id), id); } : undefined,
    textInShape: pair ? {
      inside: () => void fitRun(() => placeTextInside(elements, pair.textId, pair.shapeId, fonts), pair.textId),
      warp: () => void fitRun(() => warpTextToShape(elements, pair.textId, pair.shapeId, fonts), pair.textId),
      bend: () => void fitRun(() => bendTextInShape(elements, pair.textId, pair.shapeId, fonts), pair.textId),
      knockout: () => void fitRun(async () => {
        // Text must sit above the shape for Cut out; then outline it behind the scenes and subtract.
        const ordered = [...elements.filter(e => e.id !== pair.textId)]; ordered.splice(ordered.findIndex(e => e.id === pair.shapeId) + 1, 0, elements.find(e => e.id === pair.textId)!);
        const prepared = await outlineTextForCombine(ordered, ids, fonts), id = crypto.randomUUID();
        knockoutId.current = id; return createBoolean(prepared, ids, 'subtract', id);
      }, undefined),
    } : undefined,
    reflect: selected && !selected.reflectionOf && !elements.some(element => element.reflectionOf?.of === selected.id) ? () => onChange(createReflection(elements, selected.id, crypto.randomUUID(), studio.unitsPerCm * .2), selected.id) : undefined,
    stretchLetters: selected?.type === 'text' ? { on: studio.adjustLettersId === selected.id, toggle: () => studio.setAdjustLettersId(studio.adjustLettersId === selected.id ? null : selected.id) } : undefined,
    textRecipes: selected?.type === 'text' ? {
      active: selected.textRecipe?.id,
      apply: id => onUpdate(selected.id, applyTextRecipe(selected, id, onSurface ? undefined : scene.surfaceColour, studio.unitsPerCm)),
      clear: selected.textRecipe ? () => onUpdate(selected.id, clearTextRecipe(selected)) : undefined,
    } : undefined,
    blend: multi && !hidden && !blendIssue(elements, ids) ? () => { const id = crypto.randomUUID(); onChange(createBlend(elements, ids, id, studio.unitsPerCm, onSurface ? undefined : scene.surfaceColour), id); studio.setSelectionIds([]); studio.setSelectionAdditive(false); } : undefined,
    centreOnGarment: () => { if (!area) return; onChange(alignArtwork(alignArtwork(elements, ids, 'center', area), ids, 'middle', area), selectedId ?? undefined); },
  };

  const colourable = selected && (selected.type === 'text' || selected.type === 'shape');
  const { actions, overflow } = multi
    ? contextActionsFor({ kind: 'multi', count: ids.length, colourControl: <SelectionColours elements={elements} ids={ids} onChange={next => onChange(next, selectedId ?? undefined)} /> }, handlers)
    : contextActionsFor({ kind: 'single', type: selected?.type ?? '', locked: selected?.locked,
        colourControl: colourable && selected ? <SelectionColours elements={elements} ids={[selected.id]} onChange={next => onChange(next, selected.id)} /> : undefined }, handlers);

  return <div ref={setHost} data-editor-chrome className="cx-context-host" aria-hidden={!anchor}>
    {(multi || selected) && <ContextToolbar anchor={anchor} hostWidth={host?.offsetWidth ?? 0} hostHeight={host?.offsetHeight ?? 0} actions={actions} overflow={overflow}
      label={multi ? `${ids.length} objects selected` : `${selected?.type ?? 'Artwork'} actions`} hidden={hidden} />}
  </div>;
}
