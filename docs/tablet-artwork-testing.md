# Tablet artwork interactions

The shared artwork editor is exercised through the real T-shirt, hoodie, trousers,
tank-top and standalone Artwork Studio routes at 1180 × 820 and 820 × 1180, DPR 2.
The local test account is synthetic and HTTPS requests are blocked: no AI calls,
customer changes or paid generations are involved.

## Run

With Playwright installed, set `CERIGA_PLAYWRIGHT_MODULE` to its `index.mjs` if it
is outside the default `node_modules/.cache/artwork-e2e/node_modules/playwright/`.
Then run `node scripts/verify-tablet-artwork-gestures.mjs`.

- Default: Chromium trusted touch input, including native pointer capture.
- `TABLET_BRUSH_ONLY=1`: brush strokes, pinch cancellation, preserved saved ink and
  drawing again after zoom. Checks both vector and bitmap representations.
- `TABLET_ENGINE=webkit`: Safari-engine Pointer/Touch event replay. Native capture
  cannot be acquired by synthetic events, so the test adapter routes each touch
  back to its original target. This checks event handling, not physical hardware.
- `TABLET_PORT=5201`: choose a different local test port.
- `PRESETS=hd-001,standalone` and `ORIENTATION=portrait`: narrow a diagnostic run.

The main suite creates a shape by dragging, moves it, resizes it, then pinches
on the selected object. Zoom must change while model position, dimensions and
rotation remain identical. Freehand pencil strokes must finish on lift without
an inspector confirmation. Adding a second finger during a draft must cancel it;
the next stroke must still work. Touch resize handles must offer a 44 px hit area.

## Fixes covered

- Navigation observes pointer-down in window capture, scoped to its own canvas,
  before React selection handlers can intercept it. This matters particularly in
  standalone artwork.
- A second finger cancels the existing draft or transform through its rollback
  path and releases capture. The remaining finger cannot resume editing until
  the navigation gesture ends.
- Pinch termination, cancellation and canvas unmount clear navigation markers
  and queued camera updates.
- Coarse-pointer resize and rotation hit targets are 44 px, without enlarging
  the visible selection dots. Tablet touch-cancel listeners are removed on exit.

These are browser regression tests. Physical iPad Safari, Apple Pencil pressure,
palm rejection, latency and device memory behavior still need a device check;
headless simulation cannot establish those hardware properties.
