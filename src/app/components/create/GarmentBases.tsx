import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { getProductById } from '../../data/products';
import hoodie from '../../assets/home/hoodie-green.webp';
import tee from '../../assets/home/tee-white.webp';
import jogger from '../../assets/home/jogger-sand.webp';
import tank from '../../assets/home/tank-ink.webp';

/**
 * The four Builder bases, drawn from the Builder's own renders at one shared scale
 * (heights follow each garment's real length), each on its own soft ground.
 */
export const BASES = [
  { id: 'hd-001', name: 'Hoodie', img: hoodie, h: 98, bg: 'var(--cx-tile-sage)', blurb: 'Pullover with lined hood, rib cuffs and kangaroo pocket' },
  { id: 'ts-001', name: 'T-shirt', img: tee, h: 90, bg: 'var(--cx-tile-putty)', blurb: 'Cotton tee with adjustable fit, neck and hems' },
  { id: 'tr-001', name: 'Joggers', img: jogger, h: 108, bg: 'var(--cx-tile-sand)', blurb: 'Joggers with adjustable waist, pockets and cuffs' },
  { id: 'tk-001', name: 'Tank top', img: tank, h: 84, bg: 'var(--cx-tile-cloud)', blurb: 'Sleeveless tank with neckline and armhole finishes' },
] as const;

export function baseHref(id: string, techpackSpec = false) {
  return techpackSpec ? `/builder/${id}?flow=techpack-spec` : `/builder/${id}?builder=redesign`;
}

/** Large: the catalog. Compact: the Create page row. */
export function GarmentBases({ size = 'large', techpackSpec = false }: { size?: 'large' | 'compact'; techpackSpec?: boolean }) {
  const scale = size === 'large' ? 1.9 : 1.25;
  return (
    <div className="cr-bases" data-size={size}>
      {BASES.map((base) => {
        const product = getProductById(base.id);
        return (
          <Link
            key={base.id}
            to={baseHref(base.id, techpackSpec)}
            state={techpackSpec ? { builderFlow: 'techpack-spec' } : undefined}
            className="cr-base"
            aria-label={`Start designing a ${base.name.toLowerCase()}`}
          >
            <span className="cr-base-stage" style={{ background: base.bg }}>
              <img src={base.img} alt="" style={{ height: base.h * scale }} />
              <span className="cr-base-go" aria-hidden="true">Start designing <ArrowRight size={12} /></span>
            </span>
            <span className="cr-base-body">
              <span className="cr-base-name">{base.name}</span>
              {size === 'large' && <span className="cr-base-blurb">{base.blurb}</span>}
              {product && <span className="cr-base-meta">From {product.moq} units · {product.leadTime.replace('-', '–')}</span>}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
