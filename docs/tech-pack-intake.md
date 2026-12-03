# Tech pack intake

Entry: Studio → Upload your tech pack (`/studio/tech-pack`). The four garment builders are unchanged.

## Check modes

With server-side OPENAI_API_KEY, the local development endpoint uses OpenAI to review the PDF. Supabase uses the same provider and shared submission rules. Without either connection, PDF.js extracts text locally and deterministic rules check written specifications; that fallback cannot inspect drawings or approve production. Complete specifications and unused optional features pass automatically. Opening older drafts preserves their answers and does not trigger paid inference.

The PDF and review are stored in IndexedDB on this browser, scoped to the signed-in account (or guest). Save test submission records a local result only; it does not deliver anything to Ceriga. Start another request clears that local record. Limits: 20 MB, 150 pages, 20 explicitly named styles. Use an unlocked PDF.

Run `npm run test:tech-pack` for checklist and review-validation tests.

## AI connection and saved results

`shared/techPackProvider.ts` selects the OpenAI Responses provider. The strict schema returns individual questions with four proposed answers in the same PDF analysis call. Suggestions remain separate from PDF evidence. Local fallback choices cover each garment and checklist category. Never put provider credentials in browser variables.

The local server saves validated analyses under `node_modules/.cache/tech-pack-ai`, keyed by PDF hash, purpose, prompt, schema and model. Usage records contain model, token usage and elapsed time, never credentials. Delete that local cache to remove test document results. Local Submit still saves only on this device. Remote delivery requires deployed Supabase storage, migration and Edge Function; deployment has not been verified by this change. Test analyses are rejected by the remote submission endpoint.

## Builder coverage

The shared requirement catalogue covers fit, garment-specific core measurements, neck / sleeve / armhole construction, hood style and dimensions, leg shape and waistband construction, hems and cuffs, seam methods, selected rib and lining materials, contrast colours, custom panels and washes. Included pockets, cords, zips, utility hardware, patches, artwork, labels and custom packaging activate their own size, placement or specification checks. Optional features that are absent do not create blockers. The future provider prompt uses the same catalogue.

Local text matching is a test implementation: it cannot establish that an image or drawing actually matches the written specifications. The views check remains a manual confirmation, even when all written checks pass.

## Version 5: loose intake (3 December 2026)

Only three things can block sending: garment, fabric, and quantity for a quote. They block only when the PDF has nothing usable about them; anything partly readable is shown as a "Check" hint. Views, sizing, colour and construction get an editable default (`DEFAULT_ANSWERS`) when the PDF says nothing. Trims, artwork, labels and packaging are optional. Any typed answer counts; the answer check no longer sends answers back. The page is one screen: upload, an animated read (page thumbnails scan, fields fill in), then review and send. The analysis prompt is unchanged, so cached analyses still apply.

## Minimum intake, not production approval

Version 4 accepts approved development assumptions for views, sizing, fabric and quote quantities. “Not sure, let Ceriga recommend” always passes. Grading, tolerances, exact shade references, custom labels and packaging do not block intake. Provider importance is respected rather than forcing five categories to be required. Production approval remains a later step.

A chosen suggestion passes immediately and persists its option ID. Editing it becomes a typed answer. Only typed answers use the reviewer; after one follow-up, the customer may choose a clearer proposal or retain their preference for Ceriga confirmation. Server-owned checked answers enforce the same bounded rule. Older category-level answers remain usable beside the new individual-question keys.

Verified 1 December 2026: real OpenAI analysis of sparse, good, multi-style and nearly empty PDFs, each through local Submit and reload; all chosen-option flows used zero answer-review calls. One real vague-fabric answer review, clickable confirmation and touch/mobile submission also passed. Local live results/screenshots are in `node_modules/.cache/dec01-evidence`. This does not verify remote submission or production readiness.

References can be attached per style and requirement as PNG, JPEG, WebP or PDF, with validated file content, 10 MB per file, 12 files and 40 MB in total. The original and attachments are saved together in IndexedDB. Changing or removing an attachment invalidates the related confirmation. Actual supporting-file cloud delivery is deliberately blocked until private storage and a provider are connected; filenames alone are never treated as delivered files.

Research informing the intake policy and UI:
- https://helpcenter.techpacker.com/hc/en-us/articles/360017614474-How-to-add-cards-in-a-Techpack (sketches, materials, measurements and supplemental images)
- https://helpcenter.techpacker.com/hc/en-us/articles/360005082733-How-to-use-the-grading-function (sample size and subsequent grading)
- https://www.nngroup.com/articles/web-form-design/ (grouped fields and clearly optional inputs)

## Prints from the PDF (3 December 2026)

While the customer reviews, `src/app/lib/pdfPrints.ts` pulls the artwork out of the PDF on their device (pdf.js, no AI). Embedded images keep their native pixels and soft-mask alpha (pdf.js resizing is switched off). Vector artwork is rebuilt as SVG from the PDF's own paths and drawn to a transparent PNG at 600 DPI, or 300 DPI at the print size the file states; areas that can't be rebuilt exactly are rendered at 600 DPI with the background keyed out and edges cleaned (no halo). Logos repeated across pages, tiny images, scans, colour bars and swatches are skipped. Each print shows its pixel size and DPI at the stated size; under 150 DPI is flagged. Prints show on the Artwork line, where they can be kept, removed, downloaded or added to. Kept prints are saved with the draft and, on a real send, uploaded to `tech-packs/<user>/<request>/prints/` and recorded in the request's `prints` column (migration `202612030001_tech_pack_prints.sql`). Remote delivery has not been deployed or verified.
