/**
 * Traced collar drawings for hoodless hoodies, served as separate asset URLs.
 * Loaded only when one is on screen (loadHoodieNeckArtwork → hoodieNecklines.ts).
 */

const n = (p: string) => new URL(`../../assets/tshirt-necks/${p}.svg`, import.meta.url).href;

/** Traced collar drawings for hoodless hoodies, loaded only when one is on screen (loadHoodieNeckArtwork). */
export const HOODIE_NECKLINE_ARTWORK = {
  crew:      { front: n('regular.crew.front.ribbed.neck'),    back: n('regular.crew.back.ribbed.neck'),     inside: n('regular.crew.front.ribbed.inner'),  frontInk: n('regular.crew.front.ribbed.outline'),   backInk: n('regular.crew.back.ribbed.outline') },
  'thin-crew': { front: n('regular.thincrew.front.ribbed.neck'),  back: n('regular.thincrew.back.ribbed.neck'),   inside: n('regular.thincrew.front.ribbed.inner'), frontInk: n('regular.thincrew.front.ribbed.outline'),  backInk: n('regular.thincrew.back.ribbed.outline') },
  v:         { front: n('regular.vneck.front.ribbed.neck'),   back: n('regular.vneck.back.ribbed.neck'),     inside: n('regular.vneck.front.ribbed.inner'),  frontInk: n('regular.vneck.front.ribbed.outline'),   backInk: n('regular.vneck.back.ribbed.outline') },
  'deep-v':  { front: n('regular.deep-vneck.front.ribbed.neck'), back: n('regular.deep-vneck.back.ribbed.neck'), inside: n('regular.deep-vneck.front.ribbed.inner'), frontInk: n('regular.deep-vneck.front.ribbed.outline'),  backInk: n('regular.deep-vneck.back.ribbed.outline') },
  scoop:     { front: n('regular.scoop.front.ribbed.neck'),   back: n('regular.scoop.back.ribbed.neck'),     inside: n('regular.scoop.front.ribbed.inner'),  frontInk: n('regular.scoop.front.ribbed.outline'),   backInk: n('regular.scoop.back.ribbed.outline') },
  polo:      { front: n('regular.polo.front.ribbed.neck'),    back: n('regular.polo.back.ribbed.neck'),      inside: n('regular.polo.front.ribbed.inner'),   frontInk: n('regular.polo.front.ribbed.outline'),    backInk: n('regular.polo.back.ribbed.outline') },
};
