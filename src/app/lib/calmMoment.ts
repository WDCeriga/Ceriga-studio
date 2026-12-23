let held = false, last = 0;
if (typeof window !== 'undefined') {
  const on = (type: string, act: () => void) => window.addEventListener(type, act, { capture: true, passive: true });
  const touched = () => { last = performance.now(); };
  on('pointerdown', () => { held = true; touched(); });
  for (const type of ['pointerup', 'pointercancel', 'blur']) on(type, () => { held = false; touched(); });
  on('pointermove', () => { if (held) touched(); });
  on('keydown', touched); on('wheel', touched);
}

/** Pictures drawn in the background wait here until the person stops dragging, typing or scrolling, so they never make that stutter. */
export async function calmMoment(quiet = 500, longest = 12000) {
  const limit = performance.now() + longest;
  while ((held || last && performance.now() - last < quiet) && performance.now() < limit) await new Promise(resolve => setTimeout(resolve, 120));
}
