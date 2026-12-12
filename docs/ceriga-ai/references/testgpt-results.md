# Hoodie reference test — December 10, 2026

One user-authorized OpenAI run used `testgpt.jpg`. It completed at the 12-request limit, with no request retries or extra image/custom-part generation. There were 53 tool calls, with no reported tool errors. Provider usage: 460,229 input tokens (283,898 reported cached) and 3,314 output tokens. These are usage figures, not a dollar invoice.

![Original paid-run result, before the integration fixes](testgpt-result.jpg)

## Human review

The main editable design was reproduced: plum shell, raglan shoulders, grey hood centre, bilateral curved body inserts and inner-sleeve inserts, rib bands and a kangaroo pocket. This is not a verified 95% visual match.

Supported features that were missed or applied poorly:

- The yellow-green panel borders remained dark. The AI requested the colour, but the adapter wrote only `seamColour`; the plain renderer reads `threadColour`. This was a real integration bug.
- Panel piping already existed manually but was not exposed in the AI schema. The AI's note describing it as unavailable was inaccurate. All manual panel finishes, edge/thread colours, width and spacing are now exposed. Existing garment seam piping has also been added to the Stitching page and its AI operation.
- The AI created 15 editable distress objects. Its later self-check used a construction view that omitted artwork, so it could not reliably judge their appearance. Self-inspection now returns to the complete artwork preview after panel reads; a free browser regression passed.
- The pocket remained very clean and geometric. Overlaying paired welts on the pouch approximated the openings but did not reproduce their worn construction.
- The saved design used the boxy fit with a crop. Its proportions remain an approximation of the photographed, folded garment; a successful fit selection does not prove a silhouette match.
- The photographic wash and lightness were not matched precisely. Broad colour-category matches do not establish colour accuracy.

Standard-preset limits, distinct from AI misses:

- The normal flat drawing does not reproduce the photographed hood folded forward or the sleeves bent and bunched inward.
- Three-dimensional loose cloth strips and individual hanging yarns are not faithfully represented by standard flat preset geometry. Custom-part generation was deliberately excluded from this low-credit test, so this run does not establish what that separate workflow could achieve.
- Label lettering is unreadable, and exact fibre, GSM, dimensions and unseen back construction cannot be established from this photograph.

Distressed hems are **not** generally unsupported: artwork wear brushes and distressed edge finishes already existed. Following user feedback, a local edge brush now cuts/frays the selected hem while retaining rib construction. Its damage is stored separately from finish choice, and shared by manual editing and AI. Free tests cover construction/colour retention, restoring/resetting, colourway loading, and switching hem options across all four presets.

The screenshot above records the original paid run. The fixes and new controls have been checked without another paid run; do not present that original screenshot as a post-fix model result.

## Follow-up verification

The intercepted browser checks passed on T-shirt, hoodie, tank and trousers. They apply piping, paint edge wear, switch hem finish away and back, change fit and crop/length, retain the artwork ID, capture the complete preview, use the manual edge brush, and reset the painted wear. Additional operation checks cover seam colour rendering, piping rendering, mirror preservation, colourway retention, artwork bounds and panel/zip endpoint movement. No further model requests were made.

Painted edge damage now follows the actual local hem contour, including curved bands. It cuts overlapping parent fabric too, so another fabric layer cannot hide the opening. The wear remains independent of construction and palette loading; explicit Restore/Reset removes it. Placement updates use the current part geometry and preserve native editable objects, piping colours and curve handles. Removed garment parts retain their saved design data rather than deleting it.

## Manual controls

- Local edge wear: Artwork & prints → Finishes & texture → Hem distressing → choose the hem/cuff → Tear & fray. Paint along the edge; release to commit one stroke. Restore edge removes local marks, and Reset painted edge wear clears them.
- Panel piping: Garment details → Seams & panelling → select a seam → Piping, then set the edge/thread colours.
- Existing garment seam piping: Garment details → Stitching → Piping. Choose the seam or garment scope, colour and cord width.
