import { memo, useEffect, useId, useMemo, useState } from 'react';
import { patchSvg, type PatchSettings } from '../../data/garmentPatches';
import { ensureStudioFont } from '../../lib/studioFontCatalog';
import type { GarmentDetail } from '../../data/garmentDetails';

type Look = Pick<GarmentDetail, 'fill' | 'outline' | 'stitch' | 'scaleX'> & { hardware?: string; patch: PatchSettings };
/** A patch drawn by the same code that draws it on the garment, so a picture never promises something else. */
export const PatchPicture = memo(function PatchPicture({ look, ratio, className = '' }: { look: Look; ratio: number; className?: string }) {
  const id = useId(), [font, setFont] = useState(0), family = look.patch.textFont;
  useEffect(() => { let alive = true; if (family) void ensureStudioFont(family)?.then(() => { if (alive) setFont(value => value + 1); }).catch(() => {}); return () => { alive = false; }; }, [family]);
  const markup = useMemo(() => patchSvg({ hardware: '#C9CCD0', ...look, id: 'picture' + id, type: 'patch' } as GarmentDetail, ratio), [look, ratio, id, font]);
  return <span className={'patch-picture ' + className} aria-hidden="true"><span style={{ aspectRatio: String(ratio), ...(ratio > 1.25 ? { width: '100%' } : { height: '100%' }) }} dangerouslySetInnerHTML={{ __html: markup }} /></span>;
});
