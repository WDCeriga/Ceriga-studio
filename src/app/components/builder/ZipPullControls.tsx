import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { isMetalPull, ZIP_PULL_MATERIALS, ZIP_PULL_STYLES, zipPullStyle, zipPullThumbnail, type GarmentDetail, type ZipPullMaterial, type ZipPullStyle } from '../../data/garmentDetails';
import { readZipPull } from '../../lib/zipPullArt';
import './zip-look.css';

const picture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** The pull: its shape or the customer's own, and what it is made of. */
export function ZipPullControls({ detail, details = [], onChange }: { detail: GarmentDetail; details?: GarmentDetail[]; onChange: (patch: Partial<GarmentDetail>) => void }) {
  const input = useRef<HTMLInputElement>(null), latest = useRef(onChange), alive = useRef(true);
  latest.current = onChange;
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const art = detail.zipPullArt, drawn = Boolean(detail.zipTab?.metal), colour = detail.zipPullColor ?? detail.hardware;
  const material: ZipPullMaterial = detail.zipPullMaterial ?? 'metal';
  const look = { variant: detail.variant, zipPullMaterial: detail.zipPullMaterial, colour };
  // Pulls uploaded for any zip on this garment can be used again.
  const own = [...new Map([...(art ? [art] : []), ...details.flatMap(item => item.zipPullArt ? [item.zipPullArt] : [])].map(item => [item.image, item])).values()];
  const asDrawn = drawn && !art && !detail.zipPullStyle;
  const label = art ? art.name : asDrawn ? 'As drawn' : zipPullStyle(detail).label;
  const chooseStyle = (zipPullStyle: ZipPullStyle) => onChange({ zipPullStyle, zipPullArt: undefined });
  const chooseMaterial = (next: ZipPullMaterial) => {
    const colourFor = (id: ZipPullMaterial) => { const row = ZIP_PULL_MATERIALS.find(item => item.id === id)!; return 'color' in row ? row.color : undefined; };
    // Leather starts brown and metal starts as the zip's metal, unless a colour was picked by hand.
    const untouched = !detail.zipPullColor || detail.zipPullColor === detail.hardware || detail.zipPullColor === colourFor(material);
    onChange({ zipPullMaterial: next, ...(untouched ? { zipPullColor: colourFor(next) ?? detail.hardware } : {}), ...(art && art.finish === 'picture' && art.path ? { zipPullArt: { ...art, finish: 'material' as const } } : {}) });
  };
  const upload = async (file: File) => {
    setBusy(true); setError('');
    try { const zipPullArt = await readZipPull(file); if (alive.current) latest.current({ zipPullArt }); }
    catch (problem) { if (alive.current) setError(problem instanceof Error ? problem.message : 'This picture couldn’t be opened.'); }
    finally { if (alive.current) setBusy(false); }
  };
  const inPicture = art?.finish === 'picture';
  return <section className="zip-look zip-pull-look" aria-label="Zip pull"
    onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
    onDrop={event => { const file = event.dataTransfer.files[0]; if (!file) return; event.preventDefault(); event.stopPropagation(); void upload(file); }}>
    <div className="zip-look-row"><h4>Pull</h4><output>{label}</output></div>
    <div className="zip-look-pulls" role="group" aria-label="Zip pull style">
      <button type="button" className="zip-look-upload" disabled={busy} onClick={() => input.current?.click()}><Upload size={16} aria-hidden="true"/><span>{busy ? 'Adding…' : 'Your own'}</span></button>
      {own.map(item => <button key={item.image.slice(-80)} type="button" aria-label={item.name} aria-pressed={art?.image === item.image} onClick={() => onChange({ zipPullArt: item })}><img alt="" src={picture(zipPullThumbnail(undefined, { ...look, zipPullArt: art?.image === item.image ? art : item }))}/></button>)}
      {drawn && <button type="button" aria-label="As drawn" aria-pressed={asDrawn} onClick={() => onChange({ zipPullStyle: undefined, zipPullArt: undefined })}><span className="zip-look-word">As drawn</span></button>}
      {ZIP_PULL_STYLES.map(style => <button key={style.id} type="button" aria-label={style.label} aria-pressed={!art && !asDrawn && zipPullStyle(detail).id === style.id} onClick={() => chooseStyle(style.id)}><img alt="" src={picture(zipPullThumbnail(style.id, look))}/></button>)}
    </div>
    <input ref={input} type="file" hidden aria-label="Your own zip pull" accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void upload(file); }}/>
    {error && <p role="alert">{error}</p>}
    {art && art.path && <div className="zip-look-buttons" role="group" aria-label="Your pull’s look">
      <button type="button" aria-pressed={inPicture} onClick={() => onChange({ zipPullArt: { ...art, finish: 'picture' } })}>As pictured</button>
      <button type="button" aria-pressed={!inPicture} onClick={() => onChange({ zipPullArt: { ...art, finish: 'material' } })}>In a material</button></div>}
    <div className="zip-look-row"><h4>Pull material</h4><output>{inPicture ? 'From your picture' : asDrawn && !detail.zipPullMaterial ? 'As drawn' : ZIP_PULL_MATERIALS.find(item => item.id === material)!.label}</output></div>
    <div className="zip-look-materials" role="group" aria-label="Pull material">{ZIP_PULL_MATERIALS.map(item => {
      const chosen = !inPicture && (detail.zipPullMaterial === item.id || !detail.zipPullMaterial && !asDrawn && item.id === 'metal');
      const shown = chosen ? colour : 'color' in item ? item.color : isMetalPull(detail.zipPullMaterial) ? colour : detail.hardware;
      return <button key={item.id} type="button" aria-pressed={chosen} onClick={() => chooseMaterial(item.id)}><img alt="" src={picture(zipPullThumbnail(art || asDrawn ? 'tag' : zipPullStyle(detail).id, { variant: detail.variant, zipPullMaterial: item.id, colour: shown, zipPullArt: art?.path ? { ...art, finish: 'material' } : undefined }))}/><span>{item.label}</span></button>;
    })}</div>
  </section>;
}
