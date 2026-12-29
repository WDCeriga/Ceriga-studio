import type { ReactNode } from 'react';
import {
  Copy, Bandage, LassoSelect, FlipHorizontal2, FlipVertical2, Trash2, Lock, Unlock, Type, Crop, ArrowUpToLine, ArrowUp, ArrowDown, ArrowDownToLine,
  AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, LayoutGrid, Target, Layers, Group, Blend, MousePointerClick, Flower2, ALargeSmall, Waves, Sparkles, TypeOutline, SquareDot, Spline, SquareDashed, Eraser, Palette, Brush, Shapes,
} from 'lucide-react';
import type { ContextAction } from './ContextToolbar';
import type { BooleanOperation } from '../../../../lib/booleanArtwork';
import { COMBINE_OPS, type CombineOperation, type CombinePreview } from '../geometry/combine';
import { OverlapGlyph } from '../inspector/OverlapGlyph';
import { OVERLAP_MODES, type OverlapMode } from '../geometry/overlapModes';
import { CombineThumb } from '../inspector/CombineChoices';
import { REPEAT_MODES, type RepeatMode } from '../geometry/repeat';
import { RECIPE_FAMILIES, TEXT_RECIPES } from '../typography/recipes';
import { RepeatGlyph } from '../inspector/RepeatControls';

export type ArrangeDirection = 'front' | 'forward' | 'backward' | 'back';
export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** What the editor can do for the current selection (supplied by the host editor). */
export type ContextHandlers = {
  duplicate: () => void;
  remove: () => void;
  flip: (axis: 'x' | 'y') => void;
  toggleLock: () => void;
  arrange: (direction: ArrangeDirection) => void;
  editText?: () => void;
  crop?: () => void;
  chooseArea?: () => void;
  retouch?: () => void;
  align?: (to: AlignTo, scope: 'selection' | 'print-area') => void;
  distribute?: (axis: 'x' | 'y') => void;
  centreOnGarment?: () => void;
  /** Multi-select: group into one editable group (absent when grouping isn't possible). */
  group?: () => void;
  /** Multi-select: combine into one shape (absent when the selection can't combine). Text is allowed. */
  combine?: { previews: CombinePreview[]; run: (op: CombineOperation) => void; builder?: () => void };
  /** What happens where the chosen objects cross; everything stays live. */
  overlap?: { modes: OverlapMode[]; active: OverlapMode | null; run: (mode: OverlapMode) => void };
  /** Single object: make a live repeat (around a centre, mirror, 4-way, 180° turn). */
  repeat?: (mode: RepeatMode) => void;
  /** Multi-select of one text + one shape: words take the shape (plan F.2). */
  /** Single text: one-tap styles (plan §9.6). */
  /** Single text: stretch individual letters on the canvas. */
  stretchLetters?: { on: boolean; toggle: () => void };
  /** Single object: add a linked reflection below it. */
  copyStyle?: () => void;
  pasteStyle?: () => void;
  selectSimilar?: { label: string; count: number; run: () => void }[];
  reflect?: () => void;
  textRecipes?: { active?: string; apply: (id: string) => void; clear?: () => void };
  /** Multi-select of paths: make a live blend. */
  blend?: () => void;
  textInShape?: { warp: () => void; bend: () => void; inside: () => void; knockout: () => void };
  /** Single drawing: swap the brush on every stroke. */
  restyle?: { active?: string; options: { id: string; label: string }[]; apply: (id: string) => void; clear?: () => void };
  /** Text, shape, picture or drawing: the surface menu. */
  finish?: ReactNode;
  /** Single drawing: open conversion to an editable vector. */
  makeVector?: () => void;
  /** Single drawing: add or remove popular effects. */
  drawingEffects?: { options: { id: string; label: string }[]; active: string[]; toggle: (id: string) => void };
  /** Single image: quick look, background removal, recolour and conversions. */
  image?: { looks: { id: string; label: string }[]; look: string; setLook: (id: string) => void; cutout: boolean; toggleCutout: () => void; recolour: () => void; turnInto?: { id: string; label: string; hint: string; icon: ReactNode; run: () => void }[] };
};

export type ContextSelection =
  | { kind: 'single'; type: string; locked?: boolean; colourControl?: ReactNode }
  | { kind: 'multi'; count: number; colourControl?: ReactNode };

const ICON = 16;
const arrangeMenu = (h: ContextHandlers): ContextAction => ({
  id: 'arrange', label: 'Arrange', icon: <Layers size={ICON} />, menu: [
    { id: 'front', label: 'Bring to front', icon: <ArrowUpToLine size={ICON} />, onSelect: () => h.arrange('front') },
    { id: 'forward', label: 'Bring forward', icon: <ArrowUp size={ICON} />, onSelect: () => h.arrange('forward') },
    { id: 'backward', label: 'Send backward', icon: <ArrowDown size={ICON} />, onSelect: () => h.arrange('backward') },
    { id: 'back', label: 'Send to back', icon: <ArrowDownToLine size={ICON} />, onSelect: () => h.arrange('back') },
  ],
});

const alignMenu = (h: ContextHandlers, scope: 'selection' | 'print-area', label: string): ContextAction => ({
  id: `align-${scope}`, label, icon: scope === 'selection' ? <AlignHorizontalJustifyCenter size={ICON} /> : <Target size={ICON} />, showLabel: scope === 'selection',
  menu: [
    { id: 'l', label: 'Align left', icon: <AlignHorizontalJustifyStart size={ICON} />, onSelect: () => h.align?.('left', scope) },
    { id: 'c', label: 'Align centre', icon: <AlignHorizontalJustifyCenter size={ICON} />, onSelect: () => h.align?.('center', scope) },
    { id: 'r', label: 'Align right', icon: <AlignHorizontalJustifyEnd size={ICON} />, onSelect: () => h.align?.('right', scope) },
    { id: 'sep-a', label: '' },
    { id: 't', label: 'Align top', icon: <AlignVerticalJustifyStart size={ICON} />, onSelect: () => h.align?.('top', scope) },
    { id: 'm', label: 'Align middle', icon: <AlignVerticalJustifyCenter size={ICON} />, onSelect: () => h.align?.('middle', scope) },
    { id: 'b', label: 'Align bottom', icon: <AlignVerticalJustifyEnd size={ICON} />, onSelect: () => h.align?.('bottom', scope) },
  ],
});

/**
 * Plan §7: one action set per selection type — the most frequent actions near the object,
 * everything else in ⋯. Returns { actions, overflow } for <ContextToolbar>.
 */
export function contextActionsFor(selection: ContextSelection, h: ContextHandlers): { actions: ContextAction[]; overflow: ContextAction[] } {
  if (selection.kind === 'multi') {
    return {
      actions: [
        ...(selection.colourControl ? [{ id: 'colour', label: 'Colours', render: selection.colourControl } as ContextAction] : []),
        ...(h.textInShape ? [{ id: 'text-shape', label: 'Text + shape', icon: <TypeOutline size={ICON} />, showLabel: true, menu: [
          { id: 'inside', label: 'Place inside', icon: <SquareDot size={ICON} />, onSelect: h.textInShape.inside },
          { id: 'bend', label: 'Bend along shape', icon: <Spline size={ICON} />, onSelect: h.textInShape.bend },
          { id: 'warp', label: 'Fill whole shape', icon: <Spline size={ICON} />, onSelect: h.textInShape.warp },
          { id: 'knockout', label: 'Cut out of shape', icon: <SquareDashed size={ICON} />, onSelect: h.textInShape.knockout },
        ] } as ContextAction] : []),
        ...(h.blend ? [{ id: 'blend', label: 'Blend', icon: <Waves size={ICON} />, showLabel: true, onSelect: h.blend } as ContextAction] : []),
        ...(h.overlap ? [{ id: 'overlap', label: 'Overlap', icon: <OverlapGlyph mode="colour" size={ICON} />, showLabel: true, menu: OVERLAP_MODES.filter(mode => h.overlap!.modes.includes(mode.id)).map((mode): ContextAction => ({ id: `overlap-${mode.id}`, label: mode.label, icon: <OverlapGlyph mode={mode.id} size={22} />, pressed: h.overlap!.active === mode.id, onSelect: () => h.overlap!.run(mode.id) })) } as ContextAction] : []),
        ...(h.combine ? [{ id: 'combine', label: 'Combine', icon: <Blend size={ICON} />, showLabel: true, menu: COMBINE_OPS.map(({ op, label }): ContextAction => { const preview = h.combine!.previews.find(item => item.op === op); return { id: op, label, icon: <CombineThumb preview={preview} size={26} />, disabled: Boolean(preview && 'empty' in preview), onSelect: () => h.combine!.run(op) }; }).concat(h.combine.builder ? [{ id: 'sep-builder', label: '' }, { id: 'builder', label: 'Shape builder', icon: <MousePointerClick size={ICON} />, onSelect: h.combine.builder }] : []) } as ContextAction] : []),
        ...(h.group ? [{ id: 'group', label: 'Group', icon: <Group size={ICON} />, showLabel: true, onSelect: h.group }] : []),
        alignMenu(h, 'selection', 'Align'),
        { id: 'sep-2', label: '' },
        { id: 'duplicate', label: 'Duplicate', icon: <Copy size={ICON} />, onSelect: h.duplicate },
        { id: 'delete', label: 'Delete', icon: <Trash2 size={ICON} />, tone: 'danger', onSelect: h.remove },
      ],
      overflow: [
        { id: 'garment', label: 'Centre', icon: <LayoutGrid size={ICON} />, onSelect: () => h.centreOnGarment?.() },
        ...(selection.count > 2 ? [
          { id: 'dist-x', label: 'Space evenly across', icon: <AlignHorizontalDistributeCenter size={ICON} />, onSelect: () => h.distribute?.('x') },
          { id: 'dist-y', label: 'Space evenly down', icon: <AlignVerticalDistributeCenter size={ICON} />, onSelect: () => h.distribute?.('y') },
        ] : []),
        ...(h.pasteStyle ? [{ id: 'paste-style', label: 'Paste style', icon: <Sparkles size={ICON} />, onSelect: h.pasteStyle }] : []),
      ],
    };
  }
  const locked = Boolean(selection.locked);
  const primary: ContextAction[] = [];
  if (selection.type === 'text' && h.editText) primary.push({ id: 'edit', label: 'Edit text', icon: <Type size={ICON} />, showLabel: true, disabled: locked, onSelect: h.editText });
  if (selection.type === 'image' && h.crop) primary.push({ id: 'crop', label: 'Crop', icon: <Crop size={ICON} />, showLabel: true, disabled: locked, onSelect: h.crop });
  if (selection.type === 'drawing' && h.restyle && !locked) primary.push({ id: 'restyle', label: 'Restyle', icon: <Brush size={ICON} />, showLabel: true, menu: [...h.restyle.options.map((option): ContextAction => ({ id: 'restyle-' + option.id, label: option.label, pressed: h.restyle!.active === option.id, onSelect: () => h.restyle!.apply(option.id) })), ...(h.restyle.clear ? [{ id: 'sep-restyle', label: '' }, { id: 'restyle-clear', label: 'Back to original', onSelect: h.restyle.clear }] : [])] });
  if (selection.type === 'drawing' && h.drawingEffects && !locked) primary.push({ id: 'drawing-effects', label: 'Effects', icon: <Sparkles size={ICON} />, showLabel: true, menu: h.drawingEffects.options.map((option): ContextAction => ({ id: 'fx-' + option.id, label: option.label, pressed: h.drawingEffects!.active.includes(option.id), onSelect: () => h.drawingEffects!.toggle(option.id) })) });
  if (selection.type === 'image' && h.image && !locked) primary.push(
    { id: 'cutout', label: 'Remove background', icon: <Eraser size={ICON} />, showLabel: true, pressed: h.image.cutout, onSelect: h.image.toggleCutout },
    { id: 'look', label: 'Look', icon: <Sparkles size={ICON} />, showLabel: true, menu: h.image.looks.map((look): ContextAction => ({ id: 'look-' + look.id, label: look.label, pressed: h.image!.look === look.id, onSelect: () => h.image!.setLook(look.id) })) },
  );
  if (selection.colourControl && !locked) primary.push({ id: 'colour', label: 'Colour', render: selection.colourControl });
  if (selection.type === 'text' && h.textRecipes && !locked) primary.push({ id: 'style', label: 'Style', icon: <Sparkles size={ICON} />, showLabel: true, menu: [
    ...RECIPE_FAMILIES.flatMap((family, index): ContextAction[] => [...(index ? [{ id: 'sep-' + family, label: '' }] : []), ...TEXT_RECIPES.filter(recipe => recipe.family === family).map((recipe): ContextAction => ({ id: recipe.id, label: recipe.label, pressed: h.textRecipes!.active === recipe.id, onSelect: () => h.textRecipes!.apply(recipe.id) }))]),
    ...(h.textRecipes.clear ? [{ id: 'sep-clear', label: '' }, { id: 'clear', label: 'Back to original', onSelect: h.textRecipes.clear }] : []),
  ] });
  if (selection.type === 'text' && h.stretchLetters?.on && !locked) primary.push({ id: 'letters', label: 'Letters', icon: <ALargeSmall size={ICON} />, showLabel: true, pressed: h.stretchLetters.on, onSelect: h.stretchLetters.toggle });
  if (h.finish && !locked) primary.push({ id: 'finish', label: 'Finish', render: h.finish });
  if (primary.length) primary.push({ id: 'sep-p', label: '' });
  const lock: ContextAction = { id: 'lock', label: locked ? 'Unlock' : 'Lock', icon: locked ? <Unlock size={ICON} /> : <Lock size={ICON} />, onSelect: h.toggleLock };
  const duplicate: ContextAction = { id: 'duplicate', label: 'Duplicate', icon: <Copy size={ICON} />, onSelect: h.duplicate };
  // Locked artwork can only be unlocked or copied, so nothing else is offered.
  if (locked) return { actions: [{ ...lock, showLabel: true }, duplicate], overflow: [] };
  const turn = selection.type === 'image' ? h.image?.turnInto ?? [] : [], vector = turn.find(item => item.id === 'vector');
  const own: ContextAction[] = [
    ...(vector ? [{ id: 'make-vector', label: 'Make vector', hint: vector.hint, icon: vector.icon, onSelect: vector.run }] : []),
    ...(selection.type === 'drawing' && h.makeVector ? [{ id: 'make-vector', label: 'Make vector', icon: <Spline size={ICON} />, onSelect: h.makeVector }] : []),
    ...(turn.length ? [{ id: 'turn-into', label: 'Turn into', icon: <Shapes size={ICON} />, menu: turn.filter(item => item !== vector).map((item): ContextAction => ({ id: 'turn-' + item.id, label: item.label, hint: item.hint, icon: item.icon, onSelect: item.run })) }] : []),
    ...(selection.type === 'image' && h.image ? [{ id: 'recolour', label: 'Change colours', icon: <Palette size={ICON} />, onSelect: h.image.recolour }] : []),
    ...(h.chooseArea ? [{ id: 'area', label: 'Edit part of it', hint: 'Select an area, then change or cut it', icon: <LassoSelect size={ICON} />, onSelect: h.chooseArea }] : []),
    ...(h.retouch ? [{ id: 'retouch', label: 'Retouch', hint: 'Brush away marks and spots', icon: <Bandage size={ICON} />, onSelect: h.retouch }] : []),
    ...(selection.type === 'text' && h.stretchLetters && !h.stretchLetters.on ? [{ id: 'letters', label: 'Stretch letters', icon: <ALargeSmall size={ICON} />, onSelect: h.stretchLetters.toggle }] : []),
  ];
  const similar = (h.selectSimilar ?? []).map((item, index): ContextAction => ({ id: 'similar-' + index, label: `${item.label} (${item.count})`, onSelect: item.run }));
  return {
    actions: [...primary, duplicate, { id: 'delete', label: 'Delete', icon: <Trash2 size={ICON} />, tone: 'danger', onSelect: h.remove }],
    overflow: [
      ...own,
      ...(own.length ? [{ id: 'sep-own', label: '' }] : []),
      arrangeMenu(h),
      { id: 'center', label: 'Centre', icon: <Target size={ICON} />, onSelect: () => h.centreOnGarment?.() },
      { id: 'flips', label: 'Flip', icon: <FlipHorizontal2 size={ICON} />, menu: [
        { id: 'flip', label: 'Flip horizontally', icon: <FlipHorizontal2 size={ICON} />, onSelect: () => h.flip('x') },
        { id: 'flip-y', label: 'Flip vertically', icon: <FlipVertical2 size={ICON} />, onSelect: () => h.flip('y') },
        ...(h.reflect ? [{ id: 'reflect', label: 'Add reflection', icon: <FlipVertical2 size={ICON} />, onSelect: h.reflect }] : []),
      ] },
      ...(h.repeat ? [{ id: 'repeat', label: 'Repeat', icon: <Flower2 size={ICON} />, menu: REPEAT_MODES.map(({ mode, label }): ContextAction => ({ id: 'repeat-' + mode, label, icon: <RepeatGlyph mode={mode} />, onSelect: () => h.repeat!(mode) })) }] : []),
      ...(h.copyStyle ? [{ id: 'copy-style', label: 'Copy style', icon: <Copy size={ICON} />, onSelect: h.copyStyle }] : []),
      ...(h.pasteStyle ? [{ id: 'paste-style', label: 'Paste style', icon: <Sparkles size={ICON} />, onSelect: h.pasteStyle }] : []),
      ...(similar.length ? [{ id: 'similar', label: 'Select similar', icon: <SquareDashed size={ICON} />, menu: similar }] : []),
      lock,
    ],
  };
}
