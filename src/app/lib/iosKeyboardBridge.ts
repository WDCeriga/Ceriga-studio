/**
 * iPad Safari only opens the keyboard when focus() runs inside the tap itself. The artwork text box is created
 * and focused a moment after the tap, so on iPad no keyboard came up, nothing could be typed, and the empty text
 * was removed on the next tap. On a tap that starts text editing (Type tool, or a double-tap on artwork) a hidden
 * 16px field takes focus inside the tap, which opens the keyboard; focus then moves to the real text box and the
 * keyboard stays. If no text box takes over, the hidden field lets go again.
 */
let installed = false;

export function installIosKeyboardBridge() {
  if (installed || typeof document === 'undefined') return;
  const apple = navigator.vendor === 'Apple Computer, Inc.' && navigator.maxTouchPoints > 1;
  if (!apple) return;
  installed = true;
  const proxy = document.createElement('input');
  proxy.type = 'text';
  proxy.setAttribute('aria-hidden', 'true');
  proxy.tabIndex = -1;
  proxy.autocapitalize = 'off';
  proxy.setAttribute('autocorrect', 'off');
  // 16px stops Safari zooming the page; it stays invisible and out of the way.
  proxy.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;margin:0;pointer-events:none;z-index:-1;caret-color:transparent';
  let lastTap = { time: 0, id: '' };
  let release: number | undefined;

  const startsTextEditing = (target: Element) => {
    const canvas = target.closest('.print-design-canvas, .label-preview-studio, .packaging-studio-canvas, [data-surface-pan-viewport]');
    if (!canvas || target.closest('input, textarea, [contenteditable="true"], button, [role="button"], .builder-inspector')) return false;
    const host = target.closest('.print-design-canvas, .label-preview-studio, .packaging-studio-canvas') ?? canvas;
    if (host.querySelector('.artwork-canvas-tools button[aria-label="Type tool"][aria-pressed="true"]')) return true;
    const item = target.closest('[data-print-id]');
    const id = item?.getAttribute('data-print-id') ?? '';
    const now = performance.now();
    const doubleTap = Boolean(id) && lastTap.id === id && now - lastTap.time < 400;
    lastTap = { time: now, id };
    return doubleTap;
  };

  document.addEventListener('touchend', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || event.touches.length || event.changedTouches.length !== 1) return;
    if (!startsTextEditing(target)) return;
    const active = document.activeElement;
    if (active && active !== proxy && active.matches('input, textarea, [contenteditable="true"]')) return;
    if (!proxy.isConnected) document.body.appendChild(proxy);
    const touch = event.changedTouches[0];
    proxy.style.left = `${Math.max(0, touch.clientX)}px`;
    proxy.style.top = `${Math.max(0, touch.clientY)}px`;
    proxy.focus({ preventScroll: true });
    window.clearTimeout(release);
    release = window.setTimeout(() => { if (document.activeElement === proxy) proxy.blur(); }, 900);
  }, { capture: true, passive: true });
}
