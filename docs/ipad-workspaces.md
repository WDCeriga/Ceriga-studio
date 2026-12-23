# iPad workspaces

Tablet layouts are selected by the app's device detection, including iPad Safari in desktop mode. Laptop and phone styles retain their own arrangements.

- Builder portrait inspectors retain a visible drawer heading and a More canvas action. Compact drawer sizing reserves preview space even at shorter keyboard/browser viewport heights.
- Portrait builders, standalone labels and packaging start with controls tucked away so the canvas gets most of the screen. Standalone studios have their own collapsible control drawers. Choosing a settings tab or Review reveals the controls; selecting or drawing on the canvas does not resize it mid-gesture; putting the drawer away preserves the design and selected tool. Landscape uses a readable side inspector. Standalone editors follow Safari's visible viewport so their settings stay above the onscreen keyboard.
- Label and packaging editing reserve separate space for the touch tool strip, Add controls, artboard and view controls. The obsolete first-child canvas offsets were removed.
- Brush size, opacity and drawing actions live in the brush inspector on iPad instead of an overlapping floating card.
- iPad mini stays in tablet mode at its native viewport. Phone-only CSS is device-scoped with a zero-specificity condition, avoiding the duplicate phone dock and unused canvas area.
- Template grids, tool tabs and form labels wrap. Inputs use readable text and touch heights; checkbox geometry remains independent of text input geometry.
- Design-to-tech-pack uses a touch section strip and a full-width document on smaller iPads. View design opens the supplied design in a closable panel. Large iPads retain a side reference. Sticky navigation follows the measured header height.

## Verification

`node scripts/verify-tablet-workspace.mjs` verifies drawer limits at nine viewport heights.

`node scripts/verify-ipad-workspaces-browser.mjs` checks six tablet sizes, opens label and packaging design tools, checks that their artboards clear the tools, collapses/reopens the drawers, and opens the tech-pack reference. `IPAD_EXTRA_ONLY=1` covers the other garment presets, fit/fabric/construction/quantity sections, photo/design import and Real view at portrait and landscape sizes. `IPAD_QUICK=1` narrows the primary matrix to two sizes.

Set `CERIGA_PLAYWRIGHT_MODULE` to a Playwright installation when it is outside the default test cache. The test account is synthetic, all external HTTPS requests are blocked, and no paid AI calls are made. Screenshots and results are local artifacts, not customer projects. Browser emulation does not replace physical iPad/Apple Pencil acceptance testing.

Focused browser runs: `IPAD_KEYBOARD_ONLY=1` verifies standalone controls against a simulated visible-viewport keyboard resize. `IPAD_WEBKIT_SMOKE=1` checks labels, packaging and the tech-pack form in Safari's WebKit engine. `IPAD_MINI_ONLY=1 IPAD_ARTWORK_ONLY=1` checks native-size mini navigation and canvas allocation.
