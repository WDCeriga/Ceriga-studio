# Tech pack export regression checks

`npm run test:exports:browser` generates PDFs locally and checks the actual rendered pages and exported artwork pixels. It does not call an AI provider or change an account. External HTTPS requests are blocked.

Requires Playwright and its Chromium browser, or Chrome on Windows. Set `CERIGA_PLAYWRIGHT_MODULE` to an existing Playwright `index.mjs` if it is installed outside this checkout; `CERIGA_CHROME_PATH` overrides Chrome detection.

Coverage:
- Recoloured PNG and SVG uploads, untouched images, grayscale and tinted filters.
- Opacity, crop, rotation, flipping, gradient fade, groups, text, shapes and embroidery previews.
- Linked clipping masks, canvas detail close-ups and print-ready SVG colour.
- Front/back garment views, edited label artwork and packaging artwork.
- All four builder presets and all three PDF lengths; the tank-top case also exercises Letter paper.
- Actual PDF decoding, page counts, text and cover-image colour, plus edited artwork in the ZIP folder.
- Linked surface colour swatches and preservation of the original project data.

Artifacts are written to `work/techpack-export/`. They are test documents, not customer projects. `CERIGA_EXPORT_STAGE=pdf` runs the PDF matrix; `CERIGA_EXPORT_STAGE=artwork` runs the artwork and native-label checks. Set `CERIGA_EXPORT_BROWSER=webkit` for the WebKit artwork checks (requires the Playwright WebKit browser).

Implementation: PDF previews use the live artwork renderer, wait for asynchronous effects and fonts, and render garments sequentially. Detail close-ups are cropped from the same garment capture. Source uploads in a factory ZIP are explicitly marked `(before edits)`; the print file is the edited design. Native label and packaging effects use prepared bitmap/vector content, with colour links resolved before drawing.
