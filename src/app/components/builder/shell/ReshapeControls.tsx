import { useState } from 'react';
import type { DesignElement } from '../PrintStudioEditor';
import { usePrintsStudio } from '../printsStudio/PrintsStudioContext';
import { StudioFold, StudioRange } from './StudioControls';
import { createWarpSettings, interpolateWarpGrid, resizeWarpGrid, warpAspect, warpGrid, type WarpPreset, type WarpSettings } from '../../../lib/warpGeometry';
import { Turn3dControls } from './Turn3dControls';
import './reshape-controls.css';

const PRESETS: { id: WarpPreset; label: string }[] = [
  { id: 'arc', label: 'Arc' }, { id: 'arch', label: 'Arch' }, { id: 'arc-upper', label: 'Arc upper' }, { id: 'arc-lower', label: 'Arc lower' },
  { id: 'bulge', label: 'Bulge' }, { id: 'squeeze', label: 'Squeeze' }, { id: 'wave', label: 'Wave' }, { id: 'flag', label: 'Flag' },
  { id: 'fish', label: 'Fish' }, { id: 'climb', label: 'Rise' },
];

/** A small picture of the warp: the artwork's box, bent, with its mesh lines. */
function MeshPreview({ settings, exaggerate = 1 }: { settings: WarpSettings | null; exaggerate?: number }) {
  const size = settings ? (settings.mode === 'freeform' ? settings.gridSize : 3) : 2;
  const raw = settings ? warpGrid(settings) : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];
  // Preset tiles push the bend further than the real default so each shape reads at a glance.
  const points = raw.map((point, i) => { const bx = (i % size) / (size - 1), by = Math.floor(i / size) / (size - 1); return { x: bx + (point.x - bx) * exaggerate, y: by + (point.y - by) * exaggerate }; });
  const at = (u: number, v: number) => { const p = interpolateWarpGrid(points, size, u, v); return `${(p.x * 64 + 8).toFixed(1)},${(p.y * 40 + 12).toFixed(1)}`; };
  const steps = Array.from({ length: 17 }, (_, i) => i / 16);
  const edge = [...steps.map(t => at(t, 0)), ...steps.map(t => at(1, t)), ...steps.map(t => at(1 - t, 1)), ...steps.map(t => at(0, 1 - t))].join(' ');
  const lines = [1 / 3, 2 / 3].flatMap(f => [steps.map(t => at(t, f)).join(' '), steps.map(t => at(f, t)).join(' ')]);
  return <svg viewBox="0 0 80 64" aria-hidden="true">
    <polygon points={edge} className="reshape-mesh__fill" />
    {lines.map((line, i) => <polyline key={i} points={line} className="reshape-mesh__line" />)}
    <polygon points={edge} className="reshape-mesh__edge" />
  </svg>;
}

/**
 * Warp and Distort for one piece of artwork. Warp bends it with a preset or a free mesh; Distort moves its four corners.
 * Both stay editable: settings live on the artwork and can be changed or reset at any time.
 */
export function ReshapeControls({ element: el, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const studio = usePrintsStudio();
  const warp = el.warp ?? null;
  const [tab, setTab] = useState<'warp' | 'distort' | 'turn'>(() => el.perspective && !el.warp ? el.turn3d ? 'turn' : 'distort' : 'warp');
  const warpEditing = studio.warpEditingId === el.id, distortEditing = studio.distortEditingId === el.id;
  const quiet = () => { studio.setTool('select'); studio.setPathEditingId(null); studio.setCropEditingId(null); };
  const setWarp = (next: WarpSettings | undefined) => update({ warp: next });
  const freeform = warp?.mode === 'freeform';
  const startFreeform = () => {
    quiet(); studio.setDistortEditingId(null);
    const base = warp ?? createWarpSettings();
    if (base.mode !== 'freeform') setWarp({ ...base, mode: 'freeform', points: warp ? warpGrid(warp, warpAspect(el.width, el.height)) : createWarpSettings().points, gridSize: 3 });
    studio.setWarpEditingId(el.id);
  };
  const choosePreset = (preset: WarpPreset | null) => {
    studio.setWarpEditingId(null);
    if (!preset) { setWarp(undefined); return; }
    setWarp({ ...(warp ?? createWarpSettings()), mode: 'preset', preset, bend: warp?.mode === 'preset' && warp.bend ? warp.bend : 50, gridSize: 3 });
  };
  const toggleDistort = () => { quiet(); studio.setWarpEditingId(null); studio.setDistortEditingId(distortEditing ? null : el.id); };
  const summary = [warp ? 'Warped' : '', el.perspective ? el.turn3d ? 'Turned' : 'Distorted' : ''].filter(Boolean).join(' · ') || 'Off';

  return <StudioFold title="Reshape" value={summary} rowHeight={40}>
    <fieldset className="reshape" disabled={el.locked}>
      <div className="reshape-seg" role="tablist" aria-label="Reshape">
        <button type="button" role="tab" aria-selected={tab === 'warp'} onClick={() => { setTab('warp'); studio.setDistortEditingId(null); }}>Warp</button>
        <button type="button" role="tab" aria-selected={tab === 'distort'} onClick={() => { setTab('distort'); studio.setWarpEditingId(null); if (!distortEditing) toggleDistort(); }}>Distort</button>
        <button type="button" role="tab" aria-selected={tab === 'turn'} onClick={() => { setTab('turn'); studio.setWarpEditingId(null); studio.setDistortEditingId(null); }}>3D turn</button>
      </div>

      {tab === 'warp' ? <>
        <div className="reshape-seg reshape-seg--small" role="group" aria-label="Warp type">
          <button type="button" aria-pressed={!freeform} onClick={() => { if (freeform) choosePreset(warp?.preset ?? 'arc'); }}>Presets</button>
          <button type="button" aria-pressed={freeform} onClick={startFreeform}>Freeform</button>
        </div>
        {!freeform ? <>
          <div className="reshape-tiles">
            <button type="button" aria-pressed={!warp} onClick={() => choosePreset(null)}><MeshPreview settings={null} /><span>None</span></button>
            {PRESETS.map(preset => <button key={preset.id} type="button" aria-label={`Warp ${preset.label}`} aria-pressed={warp?.mode === 'preset' && warp.preset === preset.id} onClick={() => choosePreset(preset.id)}>
              <MeshPreview settings={{ ...createWarpSettings(), preset: preset.id, bend: 100 }} exaggerate={1.2} /><span>{preset.label}</span>
            </button>)}
          </div>
          {warp?.mode === 'preset' && <div className="reshape-sliders">
            <StudioRange label="Bend" min={-100} max={100} value={warp.bend} onChange={bend => setWarp({ ...warp, bend })} />
            <StudioRange label="Stretch across" min={-100} max={100} value={warp.horizontalDistortion} onChange={horizontalDistortion => setWarp({ ...warp, horizontalDistortion })} />
            <StudioRange label="Stretch down" min={-100} max={100} value={warp.verticalDistortion} onChange={verticalDistortion => setWarp({ ...warp, verticalDistortion })} />
          </div>}
        </> : <>
          <button type="button" className="reshape-canvas-toggle" aria-pressed={warpEditing} onClick={() => { if (warpEditing) studio.setWarpEditingId(null); else startFreeform(); }}>
            <MeshPreview settings={warp} /><span><strong>{warpEditing ? 'Done' : 'Edit mesh on canvas'}</strong><small>{warpEditing ? 'Drag the points on the artwork' : 'Bend the artwork by dragging its points'}</small></span>
          </button>
          <div className="reshape-seg reshape-seg--small" role="group" aria-label="Mesh points">
            {([2, 3, 4] as const).map(gridSize => <button key={gridSize} type="button" aria-pressed={warp?.gridSize === gridSize} onClick={() => warp && setWarp({ ...warp, gridSize, points: resizeWarpGrid(warp, gridSize, warpAspect(el.width, el.height)) })}>{gridSize} × {gridSize}</button>)}
          </div>
        </>}
        {warp && <button type="button" className="reshape-reset" onClick={() => { studio.setWarpEditingId(null); setWarp(undefined); }}>Reset warp</button>}
      </> : tab === 'turn' ? <Turn3dControls element={el} update={update} /> : <>
        <button type="button" className="reshape-canvas-toggle" aria-pressed={distortEditing} onClick={toggleDistort}>
          <svg viewBox="0 0 80 64" aria-hidden="true"><polygon points="14,14 70,8 64,56 8,50" className="reshape-mesh__fill" /><polygon points="14,14 70,8 64,56 8,50" className="reshape-mesh__edge" />{[[14, 14], [70, 8], [64, 56], [8, 50]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" className="reshape-mesh__point" />)}</svg>
          <span><strong>{distortEditing ? 'Done' : 'Move corners on canvas'}</strong><small>{distortEditing ? 'Drag the four corners on the artwork' : 'Tilt or skew the artwork in perspective'}</small></span>
        </button>
        {el.perspective && <button type="button" className="reshape-reset" onClick={() => { studio.setDistortEditingId(null); update({ perspective: undefined, turn3d: undefined }); }}>Reset distort</button>}
      </>}
    </fieldset>
  </StudioFold>;
}
