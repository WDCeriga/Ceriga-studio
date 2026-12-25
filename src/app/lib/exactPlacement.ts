/** Browsers move boxes to whole screen pixels before a canvas is magnified. On a board laid out in millimetres
    that is up to half a millimetre, so this small correction puts the artwork back where it belongs. */
export function exactPlacement(x: number, y: number, rotation: number, ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1) {
  const off = (value: number) => Number((value - Math.round(value * ratio) / ratio).toFixed(5));
  return `translate(${off(x)}px, ${off(y)}px) translate(-50%, -50%) rotate(${rotation}deg)`;
}
