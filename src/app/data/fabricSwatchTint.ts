/** Black and pure white hide shading, so swatches lift or lower those a little and leave every other colour as it is. */
export function swatchTint(colour?: string): string {
  const hex = colour && /^#[\da-f]{6}$/i.test(colour) ? colour : '#C9C2B6', parts = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), light = (parts[0] * .299 + parts[1] * .587 + parts[2] * .114) / 255;
  const target = light < .2 ? 78 : light > .93 ? 226 : undefined, amount = light < .2 ? (.2 - light) * 3.4 : (light - .93) * 9;
  return target === undefined ? hex : '#' + parts.map(v => Math.round(v + (target - v) * Math.min(1, amount)).toString(16).padStart(2, '0')).join('');
}
