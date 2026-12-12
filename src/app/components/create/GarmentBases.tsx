import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { getProductById } from '../../data/products';
import { BASES } from './garmentBaseList';

export { BASES };

export function baseHref(id: string, techpackSpec = false) {
  return techpackSpec ? `/builder/${id}?flow=techpack-spec` : `/create/new/garment?base=${id}`;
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
