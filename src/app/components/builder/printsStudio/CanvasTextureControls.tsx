import { useRef, useState } from 'react';
import { Dices } from 'lucide-react';
import { AdvancedColorPopover } from '../PrintStudioColorPopover';
import { CANVAS_TEXTURES, TEXTURE_EXTRAS, TEXTURE_INKS, canvasTextureLayer, defaultCanvasTexture, putCanvasTexture, type CanvasTextureSettings } from '../../../lib/canvasTexture';
import { creasesOf } from '../../../lib/surfaceTexture';
import { CreaseControls, Slide } from './CreaseControls';
import type { useAssetWorkspace } from './useAssetWorkspace';

type Workspace = ReturnType<typeof useAssetWorkspace>;
export function CanvasTextureControls({ workspace }: { workspace: Workspace }) {
  const [placement, setPlacement] = useState<CanvasTextureSettings['placement']>('behind'), before = useRef<NonNullable<Workspace['project']>['elements'] | null>(null);
  const project = workspace.project;
  if (!project) return null;
  const layer = canvasTextureLayer(project.elements, placement), settings = layer?.canvasTexture ?? defaultCanvasTexture(placement), strength = layer?.opacity ?? settings.amount;
  /** Dragging draws small and fast; letting go draws it in full as a single undo step. */
  const apply = (patch: Partial<CanvasTextureSettings>, draft = false) => {
    const elements = before.current ?? project.elements, next = { ...settings, amount: strength, ...patch, placement };
    if (draft) { before.current = elements; workspace.changeProject({ elements: putCanvasTexture(elements, project, next, placement, true) }, undefined, { transient: true }); return; }
    if (before.current) { workspace.changeProject({ elements: before.current }, undefined, { transient: true }); before.current = null; }
    workspace.changeProject({ elements: putCanvasTexture(elements, project, next, placement) });
  };
  const grainy = settings.style === 'grain' || settings.style === 'photocopy';
  const extra = (key: keyof typeof TEXTURE_EXTRAS, label: string, name: string) => { const [min, max, normal] = TEXTURE_EXTRAS[key]; return <Slide label={label} name={`Canvas texture ${name}`} min={min} max={max} value={settings[key] ?? normal} onChange={(value, draft) => apply({ [key]: value }, draft)} />; };
  const ink = (key: 'light' | 'dark', label: string) => <AdvancedColorPopover value={settings[key] ?? TEXTURE_INKS[key]} onChange={value => apply({ [key]: value })} contentClassName="as-colour-panel"><button type="button" className="as-mark" aria-label={`Canvas texture ${label.toLowerCase()}`}><i style={{ background: settings[key] ?? TEXTURE_INKS[key] }} />{label}</button></AdvancedColorPopover>;
  return <section className="as-canvas-texture as-backdrop" aria-label="Canvas texture">
    <h3>Texture</h3>
    <div className="as-seg" role="group" aria-label="Texture placement">{(['behind', 'above'] as const).map(value => <button key={value} type="button" aria-pressed={placement === value} onClick={() => setPlacement(value)}>{value === 'behind' ? 'Behind artwork' : 'Over artwork'}</button>)}</div>
    <div className="as-chips" role="group" aria-label="Texture style"><button type="button" aria-pressed={!layer} onClick={() => workspace.changeProject({ elements: putCanvasTexture(project.elements, project, null, placement) })}>None</button>{CANVAS_TEXTURES.map(row => <button key={row.id} type="button" aria-pressed={layer?.canvasTexture?.style === row.id} onClick={() => apply({ style: row.id })}>{row.label}</button>)}</div>
    {layer ? <>
      <div className="as-slides">
        <Slide label="Strength" name="Canvas texture strength" min={0} max={100} unit="%" value={strength} onChange={(amount, draft) => apply({ amount }, draft)} />
        {settings.style !== 'creases' && <Slide label="Size" name="Canvas texture grain size" min={.5} max={8} step={.1} value={settings.scale} onChange={(scale, draft) => apply({ scale }, draft)} />}
        {grainy && extra('patchy', 'Clumping', 'clumping')}
        {extra('balance', 'Dark – light', 'dark to light')}
        {extra('chroma', 'Colour specks', 'colour specks')}
      </div>
      <div className="as-row">{ink('light', 'Light marks')}{ink('dark', 'Dark marks')}</div>
      <CreaseControls key={placement} name="Texture" creases={creasesOf(settings.style, settings.creases, settings.seed)} onChange={(creases, draft) => apply({ creases }, draft)} />
      <div className="as-row"><button type="button" className="as-small" onClick={() => apply({ seed: (settings.seed + 1) % 1000000 })}><Dices size={13} />New variation</button><button type="button" className="as-small" onClick={() => workspace.select(layer.id)}>Select texture layer</button></div>
    </> : <p className="as-hint">Over artwork prints it across everything, so creases and wear mark your letters too.</p>}
  </section>;
}
