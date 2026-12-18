import { desktopScale, detectBuilderDevice, INTERFACE_SIZES, readInterfaceSize } from '../components/builder/shell/builderDevice';

/**
 * The whole app renders at the same size as the Builders: 95% on a laptop, a little smaller on small or short
 * screens, and gently larger on big monitors (see desktopScale). Phones, tablets and narrow windows stay at 100%.
 * The zoom itself is in app-shell.css (html[data-app-scaled]); it switches off while a Builder is on screen,
 * because the Builder applies the same scale to its own shell.
 */
export function appScale() {
  // 10 Dec 2026: the page zoom is off. Responsive layout handles each screen size at real size; zoom misplaced
  // the text cursor in every text box. Kept as a function so callers and the interface-size setting still work.
  return 1;
}

function previousAppScale() {
  if (typeof window === 'undefined') return 1;
  if (detectBuilderDevice() !== 'desktop' || innerWidth < 1024) return 1;
  const factor = INTERFACE_SIZES.find(size => size.id === readInterfaceSize())?.factor ?? 1;
  return Math.round(desktopScale(innerWidth, innerHeight) * factor * 1000) / 1000;
}

export function installAppScale() {
  const root = document.documentElement;
  let frame = 0;
  const apply = () => {
    const scale = appScale();
    root.style.setProperty('--app-scale', String(scale));
    root.toggleAttribute('data-app-scaled', scale !== 1);
    // The whole site reads this for its touch-tablet layout (iPad), which differs from a squashed laptop layout.
    const device = detectBuilderDevice();
    if (root.dataset.device !== device) root.dataset.device = device;
  };
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(apply); };
  apply();
  addEventListener('resize', schedule);
  addEventListener('orientationchange', schedule);
  addEventListener('ceriga-interface-size', schedule);
  return () => { cancelAnimationFrame(frame); removeEventListener('resize', schedule); removeEventListener('ceriga-interface-size', schedule); };
}

/** Convert a screen rectangle to CSS pixels for something positioned inside the scaled page. */
export function currentAppScale() {
  if (typeof document === 'undefined') return 1;
  const root = document.documentElement;
  if (!root.hasAttribute('data-app-scaled') || document.querySelector('.ceriga-builder-shell')) return 1;
  return Number(getComputedStyle(root).zoom) || 1;
}
