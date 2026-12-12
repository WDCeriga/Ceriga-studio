/** The four Builder bases. Data only, so editors can list them without loading the product catalogue. */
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
