import { useEffect } from 'react';
import { PackagingSurface } from '../PackagingArtwork';
import { usePackagingPanelPreview } from '../PackagingPanelPreviewContext';
import { panelSize, PANEL_NAMES, type PackagingDesign, type PackagingPanel } from '../../../data/packaging';
import './surface-studio.css';
/** Every side of the pack with its real artwork on it. */
export function PackagingPanelPicker({ design, panels, value, onChange }: { design: PackagingDesign; panels: PackagingPanel[]; value: PackagingPanel; onChange: (panel: PackagingPanel) => void }) {
  const { setPanel } = usePackagingPanelPreview();
  useEffect(() => () => setPanel(null), [setPanel]);
  return <div className="packaging-panel-picker" role="group" aria-label="Packaging artwork panel">{panels.map(panel => { const { width, height } = panelSize(design, panel); return <button key={panel} type="button" aria-pressed={value === panel} onClick={() => { setPanel(null); onChange(panel); }}>
    <span className="pack-side-picture" aria-hidden="true"><svg viewBox={`0 0 ${width} ${height}`} width={width >= height ? 58 : 42 * width / height} height={width >= height ? 58 * height / width : 42} pointerEvents="none"><rect width={width} height={height} fill={panel.startsWith('interior') ? design.interior : design.exterior} /><PackagingSurface design={design} panel={panel} /></svg></span><span>{PANEL_NAMES[panel]}</span></button>; })}</div>;
}
