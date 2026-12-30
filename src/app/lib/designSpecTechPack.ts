import type { DesignSpec, DesignSpecImage } from './designSpec';
import { SPEC_SECTIONS, designSpecIssues } from './designSpec';
import { designSpecColourPreview } from './designSpecColourPreview';
import { designSpecEvidence, specPathLabel } from './designSpecAutofill';
import { convertSpecUnits, garmentTypeName, measurementCode, specDetails, validSpecPoint } from './designSpecStructured';
import type { DesignElement } from '../components/builder/PrintStudioEditor';
import type { Picture, TechPackAssets } from './techPack/assets';
import type { ArtworkSpec, BomRow, Check, Row, TechPackSettings, TechPackSpec } from './techPack/spec';

/**
 * A tech pack made straight from the customer's own pictures, without a Builder garment. It fills the same spec the
 * Builder does, so both download as the same document.
 */
const cap = (value: string) => value ? value[0].toUpperCase() + value.slice(1) : value;
const lines = (rows: Record<string, string>): Row[] => Object.entries(rows).filter(([, value]) => value.trim()).map(([label, value]) => ({ label, value: value.trim() }));
const CHECK_SECTION: [RegExp, Check['section']][] = [[/fabric/i, 'Materials & Colour'], [/colour/i, 'Materials & Colour'], [/quantit/i, 'Quantities'], [/measure|size/i, 'Fit & Measurements'], [/artwork|print|decoration/i, 'Artwork & Graphics'], [/label/i, 'Labels & Branding'], [/packag/i, 'Packaging']];

export function designSpecTechPack(source: DesignSpec, unit: TechPackSettings['unit'] = source.unit): TechPackSpec {
  const doc: DesignSpec = { ...source, ...convertSpecUnits(source, unit) }, details = specDetails(doc);
  const garment = doc.garmentName?.trim() || garmentTypeName(doc.garment) || 'Garment';
  const sizes = doc.sizes.map(size => size.trim()).filter(Boolean);
  const base = doc.baseSize || (sizes.length === 1 ? sizes[0] : 'To confirm');
  // A value given before the sizes were decided still has a column of its own.
  const columns = sizes.length ? sizes : ['Sample'];
  const note = (id: keyof DesignSpec['fields']) => doc.fields[id].value.trim();
  const colours = details.colours.map(colour => ({ colour, hex: designSpecColourPreview(colour).hex?.toUpperCase(), exact: /^#[\da-f]{6}$/i.test(colour.hex) }));
  const bom: BomRow[] = [
    ...details.fabrics.map((fabric, index) => ({ component: index ? 'Fabric' : 'Main fabric', material: [fabric.type, fabric.composition, fabric.gsm ? `${fabric.gsm} GSM` : '', fabric.supplier ? `Supplier: ${fabric.supplier}` : ''].filter(Boolean).join(' · ') || 'To confirm', placement: fabric.part || 'Garment' })),
    ...(note('materials') ? [{ component: details.fabrics.length ? 'Fabric notes' : 'Main fabric', material: note('materials'), placement: 'Garment' }] : []),
    ...colours.map(({ colour, hex, exact }) => ({ component: 'Colour', material: colour.name || 'Colour', colour: hex, reference: colour.reference || (exact ? undefined : 'Shown approximately, to confirm'), placement: colour.parts || 'Garment' })),
    ...(note('trims') ? [{ component: 'Trims', material: note('trims'), placement: 'As shown on the design' }] : []),
  ];
  if (!bom.some(row => /fabric/i.test(row.component))) bom.unshift({ component: 'Main fabric', material: 'To confirm', placement: 'Garment' });
  const artwork: ArtworkSpec[] = [
    ...doc.artwork.filter(item => item.included).map(item => ({
      id: item.id, name: item.name, side: item.view === 'back' ? 'back' as const : 'front' as const, method: item.method || 'To confirm', size: [item.size].filter(Boolean).join(''), placement: item.placement || 'As shown on the design', notes: item.notes,
      element: { id: item.id, type: 'image', content: item.src, x: item.width / 2, y: item.height / 2, width: item.width, height: item.height, rotation: 0, layerName: item.name, side: item.view === 'back' ? 'back' : 'front' } as unknown as DesignElement,
    })),
  ].map(({ size, ...item }, index) => ({ ...item, number: index + 1, widthCm: 0, heightCm: 0, sizeText: size || undefined, colours: [], finish: 'As agreed with the factory', fonts: [], notes: item.notes || undefined }));
  const decorations: Row[] = (doc.decorationSpecs ?? []).map((item, index) => ({ label: `Decoration ${index + 1}`, value: [item.description, item.method, item.size, item.placement].filter(Boolean).join(' · ') })).filter(row => row.value);
  const quantity = (value?: string) => Math.max(0, Math.floor(Number(value) || 0));
  const bySize = Object.fromEntries(columns.map(size => [size.toLowerCase(), quantity(details.quantities['Size ' + size])]));
  const total = quantity(details.quantities.Total) || Object.values(bySize).reduce((sum, value) => sum + value, 0);
  const branding = ([['Labels', 'labels'], ['Packaging', 'packaging']] as const).map(([title, id]) => ({ title, rows: [...lines(details[id]), ...(note(id) ? [{ label: 'Instructions', value: note(id) }] : [])] })).filter(item => item.rows.length);
  // Values nobody has confirmed say where they came from, so a factory never takes a reading for a decision.
  const unconfirmed = SPEC_SECTIONS.flatMap(([id]) => designSpecEvidence(doc, id)), told = { visual: 'Read from pictures', written: 'Read from files', standard: 'Ceriga standard' };
  const sourceRows: Row[] = (['visual', 'written', 'standard'] as const).flatMap(kind => {
    const found = [...new Set(unconfirmed.filter(item => item.source === kind).map(item => `${specPathLabel(item.path)}: ${item.value}`))];
    return found.length ? [{ label: told[kind], value: found.join(' · '), note: kind === 'visual' ? 'Read by AI. Confirm before production.' : kind === 'standard' ? 'Used where nothing was supplied. Confirm on the sample.' : undefined }] : [];
  });
  const quantityNotes = lines(Object.fromEntries(Object.entries(details.quantities).filter(([key]) => key !== 'Total' && !key.startsWith('Size '))));
  const checks: Check[] = designSpecIssues(doc).map(text => ({ level: 'missing' as const, text, section: CHECK_SECTION.find(([match]) => match.test(text))?.[1] ?? 'Construction' }));
  const main = bom.find(row => /fabric/i.test(row.component));
  return {
    title: doc.name || 'Untitled style', garment, fit: '', baseSize: sizes.length ? base : 'Sample', sizes: columns, unitLabel: unit === 'in' ? 'inches' : 'cm',
    overview: [
      { label: 'Garment', value: garment }, { label: 'Main fabric', value: main?.material ?? 'To confirm' },
      { label: 'Colourway', value: colours.map(({ colour }) => [colour.name || colour.hex, colour.reference].filter(Boolean).join(' ')).join(', ') || 'To match the design', swatch: colours[0]?.hex },
      { label: 'Sizes', value: sizes.length ? `${sizes.join(', ')} · base ${base}` : 'To confirm' },
      { label: 'Decoration', value: artwork.length || decorations.length ? `${artwork.length || decorations.length} placement${(artwork.length || decorations.length) > 1 ? 's' : ''}` : 'As shown on the design' },
      ...branding.map(item => ({ label: item.title, value: item.rows[0].value.split('\n')[0] })),
    ],
    colours: colours.filter(item => item.hex).map(({ colour, hex }) => ({ hex: hex!, reference: colour.reference || undefined, parts: [colour.name, colour.parts].filter(Boolean) })),
    bom,
    measurements: doc.measurements.map((row, index) => {
      const values = Object.fromEntries(columns.map(size => [size.toLowerCase(), row.values[size] ?? '']));
      if (row.sampleValue && !values[base.toLowerCase()]) values[(sizes.length && sizes.includes(base) ? base : columns[0]).toLowerCase()] ||= row.sampleValue;
      return { code: measurementCode(index), id: row.id, name: row.label || 'Measurement', howTo: row.annotation ? 'Between the arrows on the measurement guide, garment flat.' : 'Measure flat and relaxed.', tolerance: row.tolerance, values, edited: true };
    }),
    measurementNote: note('measurements') || undefined,
    construction: [...lines(details.construction), ...(note('construction') ? [{ label: 'Construction notes', value: note('construction') }] : []), ...decorations],
    stitching: [], stitchingHidden: false, wash: [], trims: [], artwork, details: [], labels: [], branding,
    quantities: total ? [{ label: 'Order', bySize: bySize as never, total }] : [],
    notes: [...(note('drawings') ? [{ label: 'Design notes', value: note('drawings') }] : []), ...(note('artwork') ? [{ label: 'Artwork', value: note('artwork') }] : []), ...(note('colours') ? [{ label: 'Colour matching', value: note('colours') }] : []), ...quantityNotes, ...(note('quantities') ? [{ label: 'Quantities', value: note('quantities') }] : []), ...sourceRows],
    scale: { bodyWidth: 0, bodyLength: 0 }, originals: doc.images.length > 0,
    references: [
      ...(doc.images.length ? [{ title: 'Original design', text: 'The customer’s own pictures, unchanged.', files: doc.images.map(image => ({ name: `${cap(image.view)} ${image.name}`, src: image.src })) }] : []),
      ...(details.fabrics.some(fabric => fabric.swatch) ? [{ title: 'Fabric swatches', text: '', files: details.fabrics.filter(fabric => fabric.swatch).map(fabric => ({ name: fabric.part || fabric.type || 'Fabric', src: fabric.swatch })) }] : []),
    ],
    missingViews: (['front', 'back'] as const).filter(view => !doc.images.some(image => image.view === view)), checks,
  };
}

async function canvasOf(src: string, limit = 2000) {
  const image = new Image(); image.src = src; await image.decode();
  const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const pictureOf = (canvas: HTMLCanvasElement): Picture => ({ src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height });

/** The arrows the customer drew, with the same letters as the measurement table. */
async function guide(doc: DesignSpec, image: DesignSpecImage, accent: string) {
  const rows = doc.measurements.map((row, index) => ({ row, code: measurementCode(index) })).filter(({ row }) => row.annotation?.imageId === image.id && validSpecPoint(row.annotation.start) && validSpecPoint(row.annotation.end));
  if (!rows.length) return undefined;
  const canvas = await canvasOf(image.src), context = canvas.getContext('2d')!, unit = Math.max(canvas.width, canvas.height) / 100;
  context.lineCap = 'round'; context.textAlign = 'center'; context.textBaseline = 'middle';
  for (const { row, code } of rows) {
    const { start, end } = row.annotation!, x1 = start.x * canvas.width, y1 = start.y * canvas.height, x2 = end.x * canvas.width, y2 = end.y * canvas.height, angle = Math.atan2(y2 - y1, x2 - x1);
    context.strokeStyle = accent; context.lineWidth = unit * .35; context.beginPath(); context.moveTo(x1, y1); context.lineTo(x2, y2);
    for (const [x, y, turn] of [[x1, y1, 0], [x2, y2, Math.PI]] as const) for (const side of [-.5, .5]) { context.moveTo(x, y); context.lineTo(x + Math.cos(angle + turn + side) * unit * 1.6, y + Math.sin(angle + turn + side) * unit * 1.6); }
    context.stroke();
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    context.fillStyle = accent; context.beginPath(); context.arc(cx, cy, unit * 1.9, 0, Math.PI * 2); context.fill();
    context.strokeStyle = '#ffffff'; context.lineWidth = unit * .3; context.stroke();
    context.fillStyle = '#ffffff'; context.font = `600 ${unit * 2.2}px Inter, Arial, sans-serif`; context.fillText(code, cx, cy + unit * .1);
  }
  return pictureOf(canvas);
}

export async function designSpecAssets(doc: DesignSpec, accent = '#171717', onStep?: (text: string) => void): Promise<TechPackAssets> {
  const { techPackFonts } = await import('./techPack/assets');
  const assets: TechPackAssets = { flats: {}, plain: {}, artwork: {}, labels: {}, details: {} };
  onStep?.('Fonts'); assets.fonts = await techPackFonts();
  onStep?.('Design views');
  const guides: NonNullable<TechPackAssets['measureGuide']> = {};
  for (const view of ['front', 'back'] as const) {
    const image = doc.images.find(item => item.view === view);
    if (!image) continue;
    assets.flats[view] = assets.plain[view] = pictureOf(await canvasOf(image.src));
    const marked = await guide(doc, image, accent); if (marked) guides[view] = marked;
  }
  if (Object.keys(guides).length) assets.measureGuide = guides;
  onStep?.('Artwork');
  for (const item of doc.artwork.filter(art => art.included)) assets.artwork[item.id] = pictureOf(await canvasOf(item.src));
  return assets;
}

/** The PDF sent with a quote request: the standard tech pack, without the brand choices of a download. */
export async function designSpecPack(doc: DesignSpec) {
  const [{ renderTechPack }, { printableReferences }] = await Promise.all([import('./techPack/render'), import('./techPack/assets')]);
  const spec = await printableReferences(designSpecTechPack(doc)), assets = await designSpecAssets(doc);
  const { blob } = renderTechPack({ spec, assets, date: new Date(), history: [], settings: { length: 'full', brandName: '', noLogo: true, accent: '#171717', styleNumber: '', season: '', preparedFor: '', contact: '', paper: 'A4', unit: doc.unit, includeQuantities: true, includeSignOff: false, confidential: true, status: 'Draft', version: 1 } });
  return { blob, filename: (doc.name || 'Design').replace(/[^a-z0-9 -]/gi, '') + ' - Draft tech pack.pdf' };
}
