# Artwork Studio: direction and tool audit

The supplied references demonstrate a standard of intentional composition and craft, not a prescribed visual style. The change improves briefing, tool access and review; it does not fine-tune an image model or guarantee expert output on every live request.

## Findings and changes

| Finding | Change |
| --- | --- |
| Any style or mood word bypassed clarification; a palette was treated as enough direction. | Shared first-turn guard for clearly open creation requests, plus runtime guidance for nuanced cases. Detailed concepts, targeted edits, followed references and explicit delegation can proceed. |
| A question could be accompanied by editing calls in the same model response. | Question-only execution pauses the turn. Other simultaneous calls are not applied. |
| Every direction card automatically generated a paid contact sheet. | Text-first, request-specific concepts, clickable answers, unrestricted typed direction and optional uploaded material. No automatic generated sketches. |
| Review instructions forced scale and added drama even when a design called for restraint. | Review against the chosen intent; full-canvas compositions and small marks have different criteria. Corrections are justified, not mandatory. |
| A final-looking reply completed billing before the browser's visual review. | Opt-in deferred completion, explicit authenticated finish after review, same approved request throughout. Legacy clients keep their completion behaviour; the new client negotiates server support and skips the extra review on an older deployment rather than reusing a closed request. Existing ownership, price, budget and settlement checks remain. No new credit price or charging toggle. |
| Image controls required knowing the filter name; AI could mainly replace the last effect. | General inspector exposes the stack, current settings and area data. AI can target, hide, reorder, duplicate and remove individual layers and set an editable polygon area. |
| Making a second local treatment required recreating its effect by hand. | Duplicate an effect and its independent editable area in the existing manual image-effects stack. No additional panel or competing effect engine. |

## Technique coverage

| Technique | Current shared tools | Practical limit |
| --- | --- | --- |
| Photographic/type collage | Images, background cut-out, crop, area masks, layer order, live text, image-fill | Supplied photos give controlled subjects; generated likeness is not an archival photo. |
| Ink-filled lettering or custom mark | Image-fill, editable vector clip sources, tracing, groups | Detailed custom lettering needs contours or a source image, not a substituted system font. |
| Engraved/halftone/photocopied images | Existing image looks, line/dot/ink controls, transparent printing, stacks | Parameters and scale must be tuned to the source; applying a named filter alone does not establish a good composition. |
| Cut-paper collage and local treatments | Existing paper-cut look, crop, native area selections; new AI access to selected regions | Automatic semantic selection of arbitrary objects is not claimed. A polygon must follow actual image geometry. Manual area brushes remain available. |
| Distressed print | Ink-wear brushes, faded and distressed effects, transparent worn patches/cracks | Ink wear is separate from garment fabric wash/fading. |
| Wordmarks and custom letters | Fonts, kerning, outline/warp, live repeat, blob/slice/chrome; generated lettering with optional trace | Traced/generated lettering is not live text; preserve the source and be honest. |
| Material intent | Existing printing and embroidery subtypes, native finish controls | A visual preview is not a supplier approval or manufacturing proof. |
| Detailed full-canvas composition | Actual canvas bounds, native layers, crop, overlap and masks | Depth/detail comes from designed relationships, not arbitrary small text or effects everywhere. Quiet logos still need negative space. |

No duplicate halftone, collage or chrome engine was added. The meaningful upgrade is access to the existing editable engine and a small operation that helps both manual and AI workflows.

## Maintained runtime skill

`shared/assistant/skills/artwork-studio/SKILL.md` is the canonical art-direction skill. `node scripts/sync-artwork-studio-skill.mjs` produces the Node/Deno-compatible runtime module. Build checks reject drift. Both standalone and garment artwork scopes receive it. It is application guidance, not a local-only Codex skill.

## Validation

`npm run test:artwork-director` uses synthetic provider responses only: briefing decisions, actual image-effect pixels and local regions, stack independence, source preservation, locking, control discoverability, and the production assistant endpoint's completion lifecycle.

`npm run test:artwork-director:browser` uses the real conversation hook and brief component with a synthetic transport. It checks mixed question/edit batches, typed answers, no generated sketch calls, final review within one approved request, and narrow/iPad layout captures. No AI API credits are used. These tests establish functional behaviour, not live model aesthetic quality; a human-reviewed paid generation remains a separate evaluation.
