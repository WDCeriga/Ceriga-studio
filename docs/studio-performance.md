# Studio performance and Safari recovery

Changes apply to the shared artwork renderer used by garment, label, packaging and standalone artwork editors.

- Catalogue cards use an exact static tank SVG instead of importing the editable construction masters. The production entry script dropped from the observed deployed 11.7 MB to about 865 KB (uncompressed). Detailed garment masters remain in the editor chunks; this is not a claim that the entire app download is 865 KB.
- Filter previews follow the displayed size and screen density. Layer/library thumbnails render at 96 px and mount as they approach the viewport. The worker finishes the current job before starting the latest requested setting; obsolete queued component renders exit without allocating another image.
- Decoded source, thumbnail and filtered-result caches are bounded to 24 MiB, 4 MiB and 32 MiB respectively. These limits cover retained cache buffers, not all browser memory or live canvases. Oversized exports are processed but not retained in the cache.
- Full-resolution export paths explicitly opt out of preview quality. Direct print baking still requests the original 8192-edge / 16-million-pixel safety limit.
- Shared viewport listeners coalesce resize, orientation and visual-viewport changes to one frame. Inspector and tablet-drawer gestures update CSS without rerendering the editor for every pointer event; final sizes commit on release, and cancellation/unmount clean up listeners.
- Tablets, data-saver connections and laptops reporting at most 4 GiB avoid speculative whole-catalogue garment loading. Selected parts still load normally. Other machines defer speculative warming until after initial interaction.
- App, route and configuration failures share a light recovery page. Stale module failures request a fresh HTML URL once per path within 30 seconds; manual refresh preserves the current query/hash. Account and draft storage is never cleared. Offline failures offer recovery without repeatedly reloading. The UI does not claim that unsaved work has been saved.

## Verification

Offline checks: `node scripts/verify-pixel-cache.mjs`, `node scripts/test-route-error.mjs`, `node scripts/verify-responsive-builder.mjs`, `node scripts/verify-artwork-performance.mjs`, and the existing artwork-engine suite.

Browser checks: `node scripts/verify-studio-performance-browser.mjs` starts its own local server and tests actual filter-worker rendering, thumbnail resolution, full-resolution exports, overflow and recovery controls in Chromium and WebKit at 1280×720, 1440×900, 1920×1080, 768×1024, 820×1180, 1024×768 and 1180×820. Set `CERIGA_PLAYWRIGHT_MODULE` to an installed Playwright module if needed; Windows defaults to Chrome under Program Files, overridable with `CHROME_EXECUTABLE`.

`node scripts/verify-studio-flows-browser.mjs` starts a local development server and sweeps all four garment builders, standalone artwork, labels, packaging and the two tech-pack entry flows. It uses synthetic local accounts and blocks external requests; it does not call paid AI or mutate production accounts. This is browser/device emulation, not physical iPad testing.

Completed shared-renderer matrix: 14 engine/viewport combinations passed. A 180 CSS-pixel square at DPR 2 rendered at 512×512 (versus the former 2048×2048 minimum), thumbnails at 96×96, and the synthetic 2048×2048 source exported at 2048×2048. These are pixel-allocation checks, not a universal frame-rate claim.

Completed full-page matrix: 63 route/viewport combinations passed (nine flows at seven laptop/tablet sizes), including inspector/drawer gesture cleanup, no root horizontal overflow and no editor runtime errors. The combined branch also passed `tsc --noEmit` and the Vite production build. Existing large editor-chunk warnings remain; this change does not claim that every construction asset is small.
