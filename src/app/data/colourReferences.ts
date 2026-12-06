import { fabricColors } from './builderSteps';
import { nearest } from '../lib/colourMath';

/**
 * Production colour references (Pantone, TCX) are never guessed.
 *
 * The codes attached to the screen palette in builderSteps are unverified and not from a licensed conversion table,
 * and the old RGB-distance match could pick a grey for a dark green ("Black 6C" for #1F3A2E). Until a licensed table
 * is connected, no reference is suggested and none is written into specs automatically: the customer types the code
 * from their own swatch book.
 */
export const LICENSED_REFERENCES: { hex: string; code: string; system: 'Pantone TCX' | 'Pantone C' }[] = [];

export function suggestedColourReference(hex: string): string {
  if (!LICENSED_REFERENCES.length) return '';
  const match = nearest(hex, LICENSED_REFERENCES, 3);
  return match ? `${match.code} (approx. ΔE ${match.deltaE.toFixed(1)})` : '';
}

/** A friendly name for a screen colour, from the Builder palette, only when it is genuinely close. */
export function screenColourName(hex: string): string {
  return nearest(hex, fabricColors, 4)?.name ?? '';
}
