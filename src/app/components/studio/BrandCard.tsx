import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Plus } from 'lucide-react';
import { itemsOf, useBrandKit } from '../../lib/brandKit';
import { listLocalAssetProjects } from '../../lib/assetLibrary';
import { loadFontWeight } from '../../lib/fontCatalog';

/**
 * The brand at a glance, opposite the dashboard greeting: logo, palette and type. Opens Brand Kit.
 * Reads the logo from this device's asset cache only, so the dashboard never waits on the Asset Library.
 */
export function BrandCard() {
  const { kit, userId, authReady } = useBrandKit();
  const logo = itemsOf(kit, 'logo').sort((a, b) => (a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : 0))[0];
  const colours = itemsOf(kit, 'colour').filter((c) => c.data.hex).slice(0, 5);
  const fonts = itemsOf(kit, 'font');
  const font = fonts.find((f) => f.role === 'display') ?? fonts[0];
  const family = font?.data.family;
  const weight = font?.data.weight ?? 600;
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !logo?.assetId) { setPreview(null); return; }
    let off = false;
    void listLocalAssetProjects(userId).then((all) => { if (!off) setPreview(all.find((a) => a.id === logo.assetId)?.preview ?? null); }).catch(() => {});
    return () => { off = true; };
  }, [authReady, userId, logo?.assetId]);

  useEffect(() => { if (family) void loadFontWeight(family, weight); }, [family, weight]);

  const empty = !logo && colours.length === 0 && !family;
  const name = kit?.name && kit.name !== 'My brand' ? kit.name : 'Brand Kit';
  const fontStyle = family ? { fontFamily: `'${family}', Inter, sans-serif`, fontWeight: weight } : undefined;

  if (empty) {
    return (
      <Link to="/brand" className="hm-brand cx-desk-only" data-empty="true" aria-label="Set up your Brand Kit">
        <span className="hm-brand-logo"><Plus size={16} /></span>
        <span className="hm-brand-meta">
          <b>Set up your brand</b>
          <span className="hm-brand-dots" aria-hidden="true">{[0, 1, 2].map((n) => <i key={n} style={{ '--i': n } as CSSProperties} />)}</span>
        </span>
        <span className="hm-brand-go" aria-hidden="true"><ArrowRight size={13} /></span>
      </Link>
    );
  }

  return (
    <Link to="/brand" className="hm-brand cx-desk-only" aria-label={`Open Brand Kit for ${name}`}>
      <span className="hm-brand-logo">
        {preview ? <img src={preview} alt="" /> : <span style={fontStyle}>{name.slice(0, 1).toUpperCase()}</span>}
      </span>
      <span className="hm-brand-meta">
        <b>{name}</b>
        <span className="hm-brand-dots" aria-hidden="true">
          {colours.length ? colours.map((c, n) => <i key={c.id} style={{ background: c.data.hex, '--i': n } as CSSProperties} />) : [0, 1, 2].map((n) => <i key={n} style={{ '--i': n } as CSSProperties} />)}
        </span>
      </span>
      {family && <span className="hm-brand-aa" style={fontStyle} aria-hidden="true">Aa</span>}
      <span className="hm-brand-go" aria-hidden="true"><ArrowRight size={13} /></span>
    </Link>
  );
}
