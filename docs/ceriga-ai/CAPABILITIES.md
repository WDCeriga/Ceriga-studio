# Ceriga AI: capability inventory

This lists what the assistant can do in each Builder, which real operation each tool uses, and what is not covered yet.

**How every tool behaves (unless a row says otherwise):**

- **Validation.** Arguments are checked against the tool's JSON schema before anything runs. The operation itself also rejects unknown ids, locked objects, out-of-range values, and fonts, shapes, effects or presets the editor doesn't have.
- **Undo.** Changes are part of the reply's single undo step, with rollback if the reply fails or is stopped.
- **Live result.** The canvas updates as each tool runs.
- **Confirmation.** "Confirm" means the user must Allow it in the panel first.
- **Any page.** In a Builder project the AI can use every tool below from any page (one conversation per project). After a change it opens that change's page (Fit, Fabric, Details, Artwork, Labels or Packaging) so the user can carry on by hand. The Asset Studio canvas is artwork only.
- **Options are buttons.** Recommendations (fabrics, colours, stitching, hems…) come as tappable options that apply the choice, and an unclear "where" (whole garment, body only, cuffs…) is asked the same way.

## Shared (every Builder)

| User-facing | Tool | Operation | Changes design | Notes |
|---|---|---|---|---|
| Read the design | `get_design_state` | `adapter.context('summary' \| 'full')` | No | Summary state is also sent with every step. |
| Design and manufacturing advice | `search_design_knowledge` | `searchKnowledge` | No | Each answer is tagged general, manufacturing or Ceriga capability. |
| Use my brand | `get_brand_kit` | `useBrandKit().kit` | No | Uses only what is in the Brand Kit. |
| Check for production | `check_production` | `adapter.check()` | No | Errors block any "production-ready" claim. |
| Study a reference | `analyse_reference` | `referenceAnalysis.ts` (pixels, in the browser) | No | Garment colours with the backdrop left out, stripe direction, repeats over the garment, band colours and width. |
| Look at the result | `view_design` | `designSnapshot.ts` (picture of the garment preview) | No | The picture goes back to the model so it can compare with a reference and correct. |
| Options to tap | `offer_choices` | Shown as buttons in the reply | No | Up to 6 real options: recommendations to apply, where a change should go, or the closest alternatives when something isn't available (plus "Upload a photo" for a missing garment part). Each button can carry the request it sends and a colour swatch. |

## Garment Builder

| User-facing | Tool | Builder operation | Notes |
|---|---|---|---|
| Change the fit | `set_fit` | `changeFit` (same function as the Fit control): regrades measurements and fit links | Only fits the garment offers. |
| Change construction (hood, neck, sleeves, shoulder, hem…) | `set_garment_option` | Hoodie: `setHoodieOption`. Other garments: `applyGarmentFitAndLinks` on the selection | Choices come from the garment's catalogue for the current fit. Tank and sweatpants choices use their existing construction-panel handlers, including their measurement updates. |
| Recolour the garment | `set_garment_colour` | `palettePlacementPatch(…, 'All')` | |
| Colour one part | `set_part_colour` | `applyMaterialDrop(part, colour, linked)` | Linked parts change together unless asked otherwise. |
| Change fabric | `set_fabric` | `setGarmentFabric` / `applyMaterialDrop(part, fabric)` | Fabrics from `FABRIC_LIBRARY` only. |
| Change a measurement | `update_measurements` | `editGradedMeasurement` | Only when the user gives the number. The AI never invents measurements. |
| Apply a wash | `set_wash` | `garmentWash` patch | |
| Stitching colour | `set_stitching_colour` | `stitchingColor` and global stitching | |
| Add a spec note | `add_spec_note` | Appends to `extraDetails[section]` | |
| Draw a custom part from a photo | `draw_custom_part` | The Construction page's custom upload pipeline (`CustomAssetUpload`), run in the background with no dialog, then its own Apply to garment | Sleeves, necklines, hoods, pockets, buttons, zips, patches. Progress shows in the chat; the drawn part is previewed in the reply. The pipeline's own checks still apply, and the user's review step is replaced by the preview and Undo. |

## Artwork Studio and Asset workspace

| User-facing | Tool | Operation (`artworkOps`) | Notes |
|---|---|---|---|
| Add text | `create_text` | `createText`, using the editor's text template | Size can be given as cap height in cm. The text box is measured with the real font so curved text stays on one line. |
| Add a shape | `create_shape` | `createShape` (`studioShapeDefaults`) | |
| Refine an existing pattern | `update_pattern` | `updatePattern` → manual `patternAppearance` fields | Keeps the id; supports palette, ground, physical repeat, direction, plaid sett, opacity, sides and existing print methods. Locked patterns and invalid palette indices are rejected. |
| Saved colourways | `manage_colourways` | Manual `captureColourway` / `restoreColourway` | Save, switch and compare the same three complete-palette slots. |
| Add a pattern | `create_pattern` | `createPattern` (`initialPatternSettings`, shared `garmentPatternPlacement`) | Whole garment (like "Apply across whole garment"), chosen parts, or a free block. `ground` colours the covered garment or parts; `repeat_cm` and `stripe_cm` size it. Never covers the hood lining. |
| Holes, abrasion, rips | `add_distress` | Wear objects, as the Artwork page's Wear tools | Each mark is its own object. |
| Edit an object | `update_object` | `updateObject` | Text, font, size, colours, outline, curve, drop shadow, opacity, name, hidden, locked. |
| Move, scale, rotate | `transform_objects` | `transformObjects` | Locked objects are refused. |
| Align | `align_objects` | `alignObjects` | Aligns to the print area or to the selection. |
| Layer order | `arrange_layer` | `arrangeLayer` | |
| Effects | `apply_effect` | `createTextEffect` / `createShapeEffect` | Effects stay live and editable. |
| Image filters | `apply_image_filter` | `IMAGE_FILTERS` | |
| Ask about the look | `ask_creative_brief` | `CreativeBrief`, `creativeIdeas` | Ideas the AI invents for this request, sketched, with quick questions. No fixed styles. See `docs/artwork-creative-level.md`. |
| Select | `select_object` | `studioSelect` / workspace `select` | |
| Front or back | `show_side` | `setShowFront` | Garment only. |
| Place my image | `place_reference_image` | `placeImage` | Uses images attached in this chat; `crop` cuts a graphic out of a reference photo. |
| Create artwork | `generate_artwork` | Images API, then `placeImage` named "AI …" | Raster only, never called vector. Flagged in production checks. |
| Delete objects | `delete_objects` | `deleteObjects` | **Confirm** |
| Replace all artwork | `replace_all_artwork` | `clearSide` | **Confirm** |

## Labels

| User-facing | Tool | Operation (`labelPackagingOps`) | Notes |
|---|---|---|---|
| New label | `create_label` | `createLabel` | |
| Edit label text and style | `update_label` | `updateLabel` | Rejects placeholder origin and composition text. |
| Label size | `set_label_dimensions` | `setLabelDimensions` | |
| Label style preset | `apply_label_preset` | `setLabelPreset` | |
| Apply my brand | `apply_brand_to_label` | `brandLabel(…, kit)` | Brand Kit only. |
| Open a label | `select_label` | `setGarmentLabelSelectedId` | |
| Delete a label | `delete_label` | `deleteLabel` | **Confirm** |

## Packaging

| User-facing | Tool | Operation | Notes |
|---|---|---|---|
| Packaging type | `set_packaging_type` | `setPackagingType` → `changePackaging` | |
| Packaging settings | `update_packaging` | `updatePackaging` | Dimensions stay marked unconfirmed. |
| Add text | `add_packaging_text` | `addPackagingText` (`constrainPackagingElement`) | x and y are centre positions in mm. |
| Edit artwork | `update_packaging_element` | `updatePackagingElement` | |
| Remove artwork | `remove_packaging_element` | `removePackagingElement` | **Confirm** |

## Native controls added in the builder audit

- Hoodie bottom/cuff finishes are listed as `hem:<region>` choices from `hoodieFinishChoices`; adjustable hem selects the actual casing instead of saving a note.
- `get_panelling` reads the real current-fit/current-view surface outlines. `edit_panel_seam` saves native anchors, optional cubic handles and mirror links. Endpoints snap to the fabric boundary. Resulting panel ids use the normal material drop operation.
- `get_detail_geometry` reads the native trim coordinate frame. `edit_detail` supports garment-validated native start/end coordinates for zipper routes across the hood and sleeves. Free zipper dragging uses the same expanded native placement bounds. Constructed openings retain their existing rules.
- `edit_hem` uses native region settings for T-shirts/hoodies and native preset fields for tank/trouser hems. It exposes height, opening and colour/stitch controls where supported.
- `edit_stitching` uses `updateStitchSettings` for seam or global style, thread, material, density and row spacing.
- `edit_material_settings` uses the manual texture-intensity functions and interior assignment fields.
- `edit_grading` uses `changeBaseSize` and `applyGrade`, plus the existing size comparison settings. It does not infer manufacturing measurements from photographs.
- `edit_fit_dimensions` controls the native torso crop, tank/trouser length adjustment, trouser waistband height and faux-fly length.
- T-shirt shoulder construction and neck finishes, tank opening finishes/linking behaviour, shorts-specific leg shapes and trouser fly visibility are included in construction choices.
- Editable detail add/update/duplicate/opposite/remove, three-slot colourways and sample/bulk quantity splits use native operations.
- Label and packaging text, shape, image, transform and filter operations edit the real surface documents. Uploaded image colour is retained. Care instructions use `CARE_OPTIONS`.

## Verification

- `scripts/ai-eval/verify-builder-controls.mjs` exercises the adapter through the live browser for all four presets. It intercepts all assistant requests and consumes no AI API credits. It requires the existing cached Playwright runtime and a running local site.
- `scripts/verify-zip-panel.mjs` checks ordinary zipper hood/sleeve reach and unchanged pocket placement bounds.
- `scripts/verify-panelling.mjs` includes mirrored sleeve ownership and the existing topology regressions.
- Browser contract checks establish operation wiring, not a model's ability to reconstruct an unseen reference photograph accurately.

## December 2026 verification notes

- Pattern placement is shared with manual garment drops. Fabric masks include overflow above/below the legacy artwork board; no saved artwork coordinates are shifted.
- Hood lining stays excluded from all-over patterns. Inherited `fill="none"` on construction groups is respected when building occlusion masks; opening outlines no longer erase the lining exclusion.
- AI creation and selection populate the editor selection and pattern family, opening live controls instead of leaving the page menu over them.
- Reference analysis now reports approximate upper/body/lower colour samples and both repeat axes. These are spatial regions, not semantic segmentation. `view_design` returns a rough palette/repeat diagnostic alongside the picture.
- The current `scripts/ai-eval/run.mjs` measures operation contracts, not live model quality or reference-copy fidelity. Do not present its score as an AI accuracy score.

## Remaining capability gaps from the audit

The assistant still does not expose every advanced manual operation. These need explicit shared-operation adapters before they may be advertised:

- Fit: custom measurement creation/import and custom per-size grading increments.
- Fabric: fibre blend recipes, sourcing confirmation and per-artwork colour-slot configuration.
- Construction: deleting/unlinking panel seams, full trim hardware/patch wording/cord subcontrols and custom aglet point editing.
- Artwork: pen path creation/editing, image tracing, grouping/combine, warping, perspective, custom masks, advanced repeats/blends/fades and freehand brush gestures.
- Labels: full block/section layout, care-symbol insertion, custom outline editing and detailed edge/stitch settings.
- Packaging: product inserts when supported by a real native editor.
- Orders: delivery, quote submission and payment remain user-driven.
- Standalone Labels and Packaging pages do not yet host the assistant panel.

An unexposed manual operation must never be simulated by saving a note or an unrelated field. The model must distinguish “not connected to AI” from “not available in Ceriga”.
