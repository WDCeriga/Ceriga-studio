/**
 * Tank/T-shirt neck ribbed collar drawings served as separate asset URLs
 * instead of inlining every SVG string in JS. Lazy-loaded via loadTankNeckArtwork().
 */

type NeckAsset = { neck: string; inside: string; outline: string; cleanOutline?: string; cleanNeck?: string; cleanInside?: string };

const n = (base: string, suffix: string) =>
	new URL(`../../assets/tshirt-necks/${base}.${suffix}.svg`, import.meta.url).href;

export const TANK_TSHIRT_NECK_ASSETS: Record<string, NeckAsset> = {
	'slim.crew':      { neck: n('slim.crew.front.ribbed','neck'),   inside: n('slim.crew.front.ribbed','inner'),  outline: n('slim.crew.front.ribbed','outline') },
	'slim.thincrew':  { neck: n('slim.thincrew.front.ribbed','neck'), inside: n('slim.thincrew.front.ribbed','inner'), outline: n('slim.thincrew.front.ribbed','outline') },
	'slim.scoop':     { neck: n('slim.scoop.front.ribbed','neck'),  inside: n('slim.scoop.front.ribbed','inner'),  outline: n('slim.scoop.front.ribbed','outline') },
	'slim.vneck':     { neck: n('slim.vneck.front.ribbed','neck'),  inside: n('slim.vneck.front.ribbed','inner'),  outline: n('slim.vneck.front.ribbed','outline') },
	'slim.deep-vneck':{ neck: n('slim.deep-vneck.front.ribbed','neck'), inside: n('slim.deep-vneck.front.ribbed','inner'), outline: n('slim.deep-vneck.front.ribbed','outline') },
	'regular.crew':   { neck: n('regular.crew.front.ribbed','neck'),   inside: n('regular.crew.front.ribbed','inner'),  outline: n('regular.crew.front.ribbed','outline') },
	'regular.thincrew':{ neck: n('regular.thincrew.front.ribbed','neck'), inside: n('regular.thincrew.front.ribbed','inner'), outline: n('regular.thincrew.front.ribbed','outline') },
	'regular.scoop':  { neck: n('regular.scoop.front.ribbed','neck'),  inside: n('regular.scoop.front.ribbed','inner'),  outline: n('regular.scoop.front.ribbed','outline') },
	'regular.vneck':  { neck: n('regular.vneck.front.ribbed','neck'),  inside: n('regular.vneck.front.ribbed','inner'),  outline: n('regular.vneck.front.ribbed','outline') },
	'regular.deep-vneck':{ neck: n('regular.deep-vneck.front.ribbed','neck'), inside: n('regular.deep-vneck.front.ribbed','inner'), outline: n('regular.deep-vneck.front.ribbed','outline') },
	'boxy.crew':      { neck: n('boxy.crew.front.ribbed','neck'),   inside: n('boxy.crew.front.ribbed','inner'),  outline: n('boxy.crew.front.ribbed','outline') },
	'boxy.thincrew':  { neck: n('boxy.thincrew.front.ribbed','neck'), inside: n('boxy.thincrew.front.ribbed','inner'), outline: n('boxy.thincrew.front.ribbed','outline') },
	'boxy.scoop':     { neck: n('boxy.scoop.front.ribbed','neck'),  inside: n('boxy.scoop.front.ribbed','inner'),  outline: n('boxy.scoop.front.ribbed','outline') },
	'boxy.vneck':     { neck: n('boxy.vneck.front.ribbed','neck'),  inside: n('boxy.vneck.front.ribbed','inner'),  outline: n('boxy.vneck.front.ribbed','outline') },
	'boxy.deep-vneck':{ neck: n('boxy.deep-vneck.front.ribbed','neck'), inside: n('boxy.deep-vneck.front.ribbed','inner'), outline: n('boxy.deep-vneck.front.ribbed','outline') },
	'oversized.crew': { neck: n('oversized.crew.front.ribbed','neck'),  inside: n('oversized.crew.front.ribbed','inner'),  outline: n('oversized.crew.front.ribbed','outline') },
	'oversized.thincrew':{ neck: n('oversized.thincrew.front.ribbed','neck'), inside: n('oversized.thincrew.front.ribbed','inner'), outline: n('oversized.thincrew.front.ribbed','outline') },
	'oversized.scoop':{ neck: n('oversized.scoop.front.ribbed','neck'),  inside: n('oversized.scoop.front.ribbed','inner'),  outline: n('oversized.scoop.front.ribbed','outline') },
	'oversized.vneck':{ neck: n('oversized.vneck.front.ribbed','neck'),  inside: n('oversized.vneck.front.ribbed','inner'),  outline: n('oversized.vneck.front.ribbed','outline') },
	'oversized.deep-vneck':{ neck: n('oversized.deep-vneck.front.ribbed','neck'), inside: n('oversized.deep-vneck.front.ribbed','inner'), outline: n('oversized.deep-vneck.front.ribbed','outline') },
};
