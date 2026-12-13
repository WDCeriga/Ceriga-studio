# Reference fidelity and controlled testing

## What the existing results mean

The December 8 learning report's 0.900 is native feature coverage on one hoodie, not 90% visual similarity. It counts broad checks such as a zipper existing, not its exact position, length or angle. It does not establish accuracy on T-shirts, trousers or tanks. Keep that report as historical evidence, not a quality guarantee.

Two auto-learned rules were retired on December 10: forcing all zip endpoints onto the body contradicted hood/sleeve placement, and requiring packaging without reference evidence encouraged extra unrequested work. Their historical records remain; neither is injected into assistant instructions. A broader feature score alone is insufficient evidence to promote such a rule.

## Free first

Run `node scripts/ai-eval/run.mjs`, then the intercepted browser checks `verify-builder-controls.mjs` and `verify-edit-sequence.mjs` with localhost running. These validate native edits and live feedback without model requests. Re-score saved state and traces before buying another model run. Replays test execution, not new model perception.

## A small paid benchmark

Use one clear reference per preset. Start with one garment and fix its reproducible failures before expanding. Supply only the requested visible design; do not require invented packaging, unseen backs, composition, care or origin. Preserve the reference, prompt, screenshots, trace, model configuration and run status together.

`live-reference-hoodie.mjs` requires `CERIGA_ALLOW_PAID_EVAL=1`. It allows at most 12 paid step requests by default, configurable via `CERIGA_EVAL_MAX_STEPS` (1–28). It does not automatically retry ambiguous network failures. This is a request limit, **not a dollar cap**, and image generation tools may make additional billable calls. Set provider project limits separately. Capped/incomplete runs fail coverage scoring.

The multi-run learning loop requires a second explicit opt-in, `CERIGA_ALLOW_LEARNING_LOOP=1`. It can spend substantially more than one test and changes shared lessons; it is not the routine test command.

## Review the small details explicitly

Compare front and back only where a reference actually exists. Record each visible feature as matched, mismatched, uncertain or unsupported:

- Silhouette: body width/length, shoulder slope, armhole shape, leg shape and opening.
- Neck/hood: opening width and depth, binding/rib height, lining coverage.
- Panels: each side separately, seam endpoints, curvature, width and assigned colour.
- Pockets: exact count, paired sides, type, angle, scale and position.
- Closures: zip endpoints, angle, length, teeth/pull and whether the entire route sits on fabric.
- Hems/cuffs: actual construction, band depth, gathering, cord exits and hardware.
- Surface: colour roles, pattern repeat scale/direction and plain regions.
- Artwork: exact wording, mark shape, scale, placement and method.

Native feature coverage and visual review are separate results. A 95% target must name the assessed features and tolerances; never infer it from successful tool calls or a palette score. All critical features must match even if an average is high. A hidden or blurry detail stays uncertain rather than being marked correct.

For a failed feature, correct its existing editable object and inspect that region. Avoid restarting the whole product or repeatedly analysing an unchanged image. Stop when a native limitation prevents improvement and report that limitation honestly.

## Free 1974 reference regression

With the local development server on port 5173, run `node scripts/ai-eval/replay-1974-reference.mjs`. It replays the captured native actions with explicit reviewer corrections to proportions, type, ink wear and sleeve placement. Every assistant endpoint is mocked and other API calls are blocked. It makes no new model decisions and spends no API credit; it must not be reported as a fresh autonomous AI accuracy result.

Additional offline checks:

- `node scripts/ai-eval/run.mjs`: operation contracts, native effect sliders, tear dimensions, part-relative placement and editable type resizing.
- `node scripts/ai-eval/verify-garment-cutouts.mjs`: actual pixels through fabric/ink, zoom/pan registration, moved holes and restoration.
- `node scripts/ai-eval/verify-reference-fonts.mjs`: real local glyph contours and exact visible-ink placement, including rotated lettering.
- `node scripts/ai-eval/verify-garment-reflow.mjs`: fit/crop adaptation, glyph size and intentional sleeve-edge wrap.

The replay checks that width changes preserve waffle texture, text does not use a font fallback, and multiple hole centres reveal a test backdrop. It saves the source/state and verification to `node_modules/.cache/ai-eval/1974-corrected/`, plus full-camera reference previews under `docs/ceriga-ai/references/`. A dark background demonstrates transparent openings; it does not change garment colours. Exact cloth folds, microscopic knit wear and unreadable sleeve lettering remain visual limitations rather than confirmed matches.

### Trouser panel refresh and visual review regression (11 December 2026)

- Fixed original seam endpoints detaching from freshly sampled fabric edges. A tiny gap could merge coloured panels back into an unassigned face when reopening panelling after hem edits. Original and mirrored seam ends now stay attached; scoped colour/fabric assignments also survive unambiguous face refreshes.
- `view_design` reports substantial reference colours missing from the actual rendered image. Its diagnostic status never certifies a perceptual match. The final reference reply is replaced with an unresolved-review message when those flags remain or later edits invalidate the inspection.
- Free checks: `node scripts/ai-eval/verify-panel-refresh.mjs`, `node scripts/ai-eval/verify-visual-review.mjs`.
- Offline integration: `node scripts/ai-eval/replay-trousers-reference.mjs` uses the saved 11 December paid trace and attached reference. It repeats the panel read-back transition and checks visible green pixels on both legs. Every API endpoint is mocked or blocked.
- Negative integration: set `CERIGA_TEST_HIDE_PANELS=1` and run the same replay. It deliberately hides panel fills and verifies that pixel diagnostics identify the missing colours and the final reply cannot claim a reference match.
- Corrected image: `references/trousers-corrected-replay.jpg`. No further model requests were made. This verifies rendering and the failure guard, not new autonomous reasoning, exact silhouette fidelity or the omitted small emblem.

### Shared fading and colour-block thermal correction (12 December 2026)

- Renderer changes apply to all presets using the shared garment wash renderer. Pigment/vintage, mineral, acid, stone and enzyme previews now use distinct tonal profiles; the whole-garment fade no longer has a hidden 0.65 placement attenuation. Centre spread is broader. Dye and overdye retain their separate colour-operation semantics.
- `set_wash` can use the native blend/spread/softness/contrast/noise-scale/tone/seed controls. These are exposed in design state and use the manual slider ranges. The assistant instructions distinguish finish appearance from weave, fold shadows and ink distress.
- `place_object` defaults to clipping to the selected real piece. It preserves text frame size and rotation; it does not stretch lettering to pattern coverage bounds. `clip_to_part=false` explicitly allows seam crossing. Intentional outer-edge crop remains editable.
- Heavy hem brush fraying adds deterministic attached knit remnants and longer fibres, retaining real fabric cuts and garment colour. Low-fray settings do not add heavy loose strips. Existing rib construction and fit/hem-switch preservation remain supported.
- `node scripts/ai-eval/verify-fade-edges.mjs`: real cuts, heavy/low fray, deterministic geometry, raw knit material ownership and clipping opt-out.
- `node scripts/ai-eval/verify-sleeve-clip-live.mjs`: native builder clipping retains lettering dimensions and rotation. An additional unmasked capture distinguishes fabric clipping from damaged glyph rendering.
- `node scripts/ai-eval/replay-colourblock-corrected.mjs`: saved model actions plus explicit reviewer wash, weave-intensity and sleeve-placement corrections. Every API endpoint is mocked/blocked. The result is a native regression/review artifact, not proof of fresh autonomous model accuracy.
- Output: `references/colourblock-corrected-replay.png`; wash-family visual check: `references/wash-appearance-profiles.png`. Photo drape, lighting and exact knit damage remain approximate.

The sleeve-text regression also exposed an ink-frame defect: baseline/sidebearing offsets could place resized glyph contours outside their own masked frame. `fitTextInk` now requests a centred single-line ink frame; native lettering outlines keep actual ink inside that frame. A separate `edge_crop_percent` option measures the editor's actual fabric alpha and adjusts position only, targeting the outer edge of left/right pieces. This controls visible frame coverage, not perceptual reference accuracy. The focused test checks glyph bounds, width/rotation retention and at least 97% frame coverage for a slight intentional crop.


## Curated learning gallery

`/artwork-studies` includes a manually maintained reference-test gallery (`AiTestStudies.tsx`, with saved artifacts in `public/ai-test-studies`). Add our explicitly requested test results here during development. Ordinary user generations must never automatically populate this gallery. Label original model output separately from offline replays with reviewer corrections. Existing editable print studies remain available independently. Gallery images are historical captures, not visual-match guarantees. Each garment image now links to an independent native editable draft in `public/ai-test-studies/drafts`; the wash-family fixture remains image-only. Drafts restore saved test actions and reviewed settings on the current renderer, with supported font weights, so they may differ from historical captures. `openAiTestDraft` uses a fixed development-test allowlist, validates the source and always saves a fresh local project. Opening or editing a copy never overwrites the template. The recovery scripts block paid APIs. Future explicit evaluation runs can export a native source with `CERIGA_EVAL_STUDY_ID` and `CERIGA_EVAL_STUDY_NAME`; ordinary browser generations do not call this script or populate the gallery.
