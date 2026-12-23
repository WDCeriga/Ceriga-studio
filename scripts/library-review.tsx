/**
 * Contact sheet for the fabric and pattern libraries: every entry as its picker thumbnail and on a garment.
 * Open /scripts/library-review.html?set=patterns|fabrics|swatches&from=0&count=24&retired=1
 */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/styles/index.css';
import { FABRIC_LIBRARY } from '../src/app/data/garmentFabrics';
import { preloadFabricScanSurfaces } from '../src/app/lib/fabricTextureScans';
import { getDefaultGarmentSelection } from '../src/app/data/garmentSvgCatalog';
import { TshirtSvgPreview } from '../src/app/components/builder/TshirtSvgPreview';
import { PATTERN_CATALOG } from '../src/app/lib/patternCatalog';
import { initialPatternSettings } from '../src/app/lib/patternEditing';
import { garmentPatternReference } from '../src/app/lib/patternGeometry';
import { PatternGraphic } from '../src/app/components/builder/printsStudio/PatternGraphic';
import type { DesignElement } from '../src/app/components/builder/PrintStudioEditor';

const query = new URLSearchParams(location.search);
const set = query.get('set') ?? 'patterns', from = Number(query.get('from') ?? 0), count = Number(query.get('count') ?? 24);
const cell = Number(query.get('cell') ?? 210), only = query.get('only')?.split(','), colour = '#' + (query.get('colour') ?? 'c4b8a4');
/** A plain tee on the Builder's 800 x 700 canvas, where 10 units are 1 cm. */
const TEE = 'M300 90Q400 150 500 90L590 125L690 290L610 335L565 275V640H235V275L190 335L110 290L210 125Z';

function PatternCell({ id, label }: { id: string; label: string }) {
  const settings = { ...initialPatternSettings(id, '#FFFFFF'), patternSeed: 1729 };
  const base = { id: 'review-' + id, type: 'pattern', content: id, x: 0, y: 0, rotation: 0, ...settings } as DesignElement;
  const clip = 'tee-' + id;
  return <figure style={{ width: cell }}>
    <div style={{ width: cell, height: cell * .55, overflow: 'hidden', borderRadius: 6, background: '#f3f3f3' }}><PatternGraphic element={{ ...base, width: 140, height: 77 }} /></div>
    <svg viewBox="90 70 620 590" width={cell} style={{ display: 'block' }}>
      <defs><clipPath id={clip}><path d={TEE} /></clipPath></defs>
      <path d={TEE} fill="#f4f4f2" />
      <g clipPath={`url(#${clip})`}><svg width={800} height={700}><PatternGraphic element={{ ...base, width: 800, height: 700, patternReferenceSize: garmentPatternReference(800, 700) }} /></svg></g>
      <path d={TEE} fill="none" stroke="#222" strokeWidth={2} /></svg>
    <figcaption>{label}</figcaption></figure>;
}

function FabricCell({ id, label, zoom }: { id: string; label: string; zoom: number }) {
  const tee = { garmentType: 'tshirt' as const, selection: getDefaultGarmentSelection('tshirt', 'regular'), fit: 'regular' as const, color: colour, neckTrimColor: colour };
  return <figure style={{ width: cell }}><div style={{ width: cell, height: cell * 1.05, overflow: 'hidden', position: 'relative', borderRadius: 6 }}>
    <div style={{ position: 'absolute', width: cell * zoom, height: cell * zoom, left: -(zoom - 1) * cell * .5, top: -(zoom - 1) * cell * .5 }}>
      <TshirtSvgPreview {...tee} fabricAssignments={{ assignments: {}, unlinkedGroups: [], garmentDefault: id }} /></div></div>
    <figcaption>{label}</figcaption></figure>;
}

function Review() {
  const [ready, setReady] = useState(set === 'patterns');
  const fabrics = FABRIC_LIBRARY.filter(item => !only || only.includes(item.id)).slice(from, from + count);
  useEffect(() => { if (!ready) void preloadFabricScanSurfaces(fabrics.flatMap(fabric => [{ fabric }])).then(() => setReady(true)); }, []);
  if (!ready) return <p>Loading</p>;
  const zoom = Number(query.get('zoom') ?? 1);
  return <main data-review-ready style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: 12, background: '#fff', font: '11px Inter', color: '#222' }}>
    {set === 'patterns' ? PATTERN_CATALOG.filter(item => item.id !== 'custom' && (only ? only.includes(item.id) : query.get('retired') ? item.retired : !item.retired)).slice(from, from + count).map(item => <PatternCell key={item.id} id={item.id} label={`${item.label} · ${item.id}`} />)
      : fabrics.map(item => <FabricCell key={item.id} id={item.id} label={item.name} zoom={zoom} />)}
  </main>;
}
createRoot(document.getElementById('review')!).render(<Review />);
