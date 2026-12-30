import crew_front_neck from '../../assets/tshirt-necks/regular.crew.front.ribbed.neck.svg?raw';
import crew_front_inner from '../../assets/tshirt-necks/regular.crew.front.ribbed.inner.svg?raw';
import crew_back_neck from '../../assets/tshirt-necks/regular.crew.back.ribbed.neck.svg?raw';
import crew_front_outline from '../../assets/tshirt-necks/regular.crew.front.ribbed.outline.svg?raw';
import crew_back_outline from '../../assets/tshirt-necks/regular.crew.back.ribbed.outline.svg?raw';
import thin_crew_front_neck from '../../assets/tshirt-necks/regular.thincrew.front.ribbed.neck.svg?raw';
import thin_crew_front_inner from '../../assets/tshirt-necks/regular.thincrew.front.ribbed.inner.svg?raw';
import thin_crew_back_neck from '../../assets/tshirt-necks/regular.thincrew.back.ribbed.neck.svg?raw';
import thin_crew_front_outline from '../../assets/tshirt-necks/regular.thincrew.front.ribbed.outline.svg?raw';
import thin_crew_back_outline from '../../assets/tshirt-necks/regular.thincrew.back.ribbed.outline.svg?raw';
import v_front_neck from '../../assets/tshirt-necks/regular.vneck.front.ribbed.neck.svg?raw';
import v_front_inner from '../../assets/tshirt-necks/regular.vneck.front.ribbed.inner.svg?raw';
import v_back_neck from '../../assets/tshirt-necks/regular.vneck.back.ribbed.neck.svg?raw';
import v_front_outline from '../../assets/tshirt-necks/regular.vneck.front.ribbed.outline.svg?raw';
import v_back_outline from '../../assets/tshirt-necks/regular.vneck.back.ribbed.outline.svg?raw';
import deep_v_front_neck from '../../assets/tshirt-necks/regular.deep-vneck.front.ribbed.neck.svg?raw';
import deep_v_front_inner from '../../assets/tshirt-necks/regular.deep-vneck.front.ribbed.inner.svg?raw';
import deep_v_back_neck from '../../assets/tshirt-necks/regular.deep-vneck.back.ribbed.neck.svg?raw';
import deep_v_front_outline from '../../assets/tshirt-necks/regular.deep-vneck.front.ribbed.outline.svg?raw';
import deep_v_back_outline from '../../assets/tshirt-necks/regular.deep-vneck.back.ribbed.outline.svg?raw';
import scoop_front_neck from '../../assets/tshirt-necks/regular.scoop.front.ribbed.neck.svg?raw';
import scoop_front_inner from '../../assets/tshirt-necks/regular.scoop.front.ribbed.inner.svg?raw';
import scoop_back_neck from '../../assets/tshirt-necks/regular.scoop.back.ribbed.neck.svg?raw';
import scoop_front_outline from '../../assets/tshirt-necks/regular.scoop.front.ribbed.outline.svg?raw';
import scoop_back_outline from '../../assets/tshirt-necks/regular.scoop.back.ribbed.outline.svg?raw';
import polo_front_neck from '../../assets/tshirt-necks/regular.polo.front.ribbed.neck.svg?raw';
import polo_front_inner from '../../assets/tshirt-necks/regular.polo.front.ribbed.inner.svg?raw';
import polo_back_neck from '../../assets/tshirt-necks/regular.polo.back.ribbed.neck.svg?raw';
import polo_front_outline from '../../assets/tshirt-necks/regular.polo.front.ribbed.outline.svg?raw';
import polo_back_outline from '../../assets/tshirt-necks/regular.polo.back.ribbed.outline.svg?raw';

/** Traced collar drawings for hoodless hoodies, loaded only when one is on screen (loadHoodieNeckArtwork). */
export const HOODIE_NECKLINE_ARTWORK = {
  crew: { front: crew_front_neck, back: crew_back_neck, inside: crew_front_inner, frontInk: crew_front_outline, backInk: crew_back_outline },
  'thin-crew': { front: thin_crew_front_neck, back: thin_crew_back_neck, inside: thin_crew_front_inner, frontInk: thin_crew_front_outline, backInk: thin_crew_back_outline },
  v: { front: v_front_neck, back: v_back_neck, inside: v_front_inner, frontInk: v_front_outline, backInk: v_back_outline },
  'deep-v': { front: deep_v_front_neck, back: deep_v_back_neck, inside: deep_v_front_inner, frontInk: deep_v_front_outline, backInk: deep_v_back_outline },
  scoop: { front: scoop_front_neck, back: scoop_back_neck, inside: scoop_front_inner, frontInk: scoop_front_outline, backInk: scoop_back_outline },
  polo: { front: polo_front_neck, back: polo_back_neck, inside: polo_front_inner, frontInk: polo_front_outline, backInk: polo_back_outline },
} as const;
