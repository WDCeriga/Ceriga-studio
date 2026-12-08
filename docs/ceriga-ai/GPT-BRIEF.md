# Brief: make Ceriga AI a world-class design partner

Paste everything below the line into your GPT (or Codex) as one task. It is written for an AI coding agent working in this repository.

---

You are improving **Ceriga AI**, the design assistant inside the Ceriga Builder (a React + TypeScript + Vite app for designing garments, artwork, labels and packaging for manufacture). Read `docs/ceriga-ai/ARCHITECTURE.md` and `docs/ceriga-ai/CAPABILITIES.md` first, then the code they point to. Your job is to make the assistant able to handle almost any request a fashion brand could make, reason with the user like a senior designer, copy references almost perfectly, and get measurably better over time.

## How it works today (verify in the code)

- **Loop.** `src/app/components/assistant/useAssistant.ts` runs the agent loop on the client: one model step per request to `shared/assistant/server.ts` (OpenAI Responses API, streamed NDJSON), tool calls run in the browser, up to `MAX_STEPS` steps per reply. All changes in one reply are one undo step, with rollback on failure.
- **Tools.** `shared/assistant/tools.ts` is the registry (JSON schema, risk level, which areas). `src/app/components/assistant/builderAdapter.ts` maps each tool to the Builder's own operations through a host object built in `src/app/pages/Builder.tsx` (`assistantHost.current = …`). Artwork, label and packaging operations live in `src/app/lib/assistant/artworkOps.ts` and `labelPackagingOps.ts`.
- **Instructions.** `shared/assistant/instructions.ts` (core rules, the "Matching a reference" playbook, per-area briefs). Design state is sent with every step (`adapter.context`).
- **Seeing.** `analyse_reference` (`referenceAnalysis.ts`) measures colours and stripe repeats from pixels. `view_design` (`designSnapshot.ts`) gives the model a picture of the current garment so it can compare and correct.
- **Gold standard.** `src/app/lib/printStudies.ts` and `referencePrintStudies.ts` are hand-built recreations of real references (the Artwork studies page). They show exactly which editable objects and settings produce a faithful copy. Treat them as the quality bar and as test cases.

## Goals

### 1. Not linear, not boxed: cover almost everything
- Inventory every user-facing operation in the Builder (every panel, button and setting in Fit, Fabric, Details/Construction, Artwork, Labels, Packaging, colourways, quantities) and list which ones the AI can't reach yet. Close the gaps by exposing the Builder's **existing** operations as tools. Never build a second editing engine, and never change saved field names, routes or export fields.
- Prefer a few powerful, composable tools over many narrow ones (e.g. one `update_object` with many optional fields, `create_pattern` with coverage/parts/sizing in cm). Each tool validates its input and returns facts the model can reason with (ids, sizes in cm, what changed, what couldn't be done and why).
- Add what is missing for real requests, for example: saved colourways (create, switch, compare), panelling and colour-blocking by panel, trims and details placement, embroidery/puff/print methods per object, artwork placement presets (left chest, centre back, sleeve), multi-object layouts (grids, stacks, lockups), back neck prints, label artwork, packaging inserts.
- Let the model plan: for a big request, it should first form a plan (internally), then execute in as many steps as needed, checking the result between steps. Raise `MAX_STEPS` for these, keep simple edits fast.

### 2. Reason with the user
- Understand intent, not just words: "make it more premium", "something for winter", "like this but cleaner". Translate into concrete design moves and say which it chose.
- Ask a question only when the answer changes the result and can't be inferred; otherwise act with sensible defaults. When asking, use `offer_choices` with visual tiles (fabrics, colours, palettes, fonts) so the user taps instead of typing.
- Explain trade-offs briefly when they matter (cost, print method limits, legibility, production risk). Never invent measurements, compositions, legal label text or factory capabilities.
- Give exactly the number of options asked for, each genuinely different; never repeat rejected ones.

### 3. Copy references almost perfectly
- Strengthen the study → build → look → correct loop (`analyse_reference`, the tools, `view_design`). The AI should keep correcting until the snapshot matches the reference on: silhouette and construction, every colour (measured hex), pattern type/scale/direction/coverage per part, fabric texture (closest library fabric), trims, artwork (each element's font style, size, position, arch, outline, colours, wear), wash and distress.
- Improve `analyseReference`: per-part colour sampling (body vs sleeves vs hood vs ribs, using the garment silhouette), multi-colour stripe sequences (not only two bands), check/plaid sett detection, text region detection for typography, and stable results on low-resolution and shadowed photos. Add unit tests with real reference images.
- For artwork: crop graphics from the reference (`place_reference_image` with `crop`), extract ink (`apply_image_filter`), rebuild lettering as live text with the closest font, and rebuild shapes natively. Never copy other brands' trademarks.
- Add an automatic similarity check: compare the `view_design` snapshot with the reference (colour histogram distance on the garment mask, stripe period difference, artwork bounding boxes) and feed the numbers back to the model so it knows what to fix.

### 4. Learn and improve with every request (safely)
Build a learning loop with human oversight:
- **Record.** After each reply, store a compact trace: the request (no personal data), tools called with arguments, tool errors, whether the user pressed Undo, re-asked, or corrected it ("no, I meant…"), and the final snapshot score where there was a reference. Store in Supabase (a new `ai_traces` table with row-level security) when configured, otherwise locally. Ask for consent in Settings; respect opt-out.
- **Reflect.** A scheduled job (or a dev command) reviews recent traces and writes **lessons**: short, specific, testable rules ("When a user says 'colourway' they mean a full palette per part, not one colour"; "Stripes on hoodies: rib cuffs usually stay plain"). Each lesson has an id, the evidence (trace ids), a status (`proposed` → `approved` → `retired`) and a version.
- **Use.** Approved lessons are loaded into the instructions at request time (top N by relevance to the request and area), clearly separated from the fixed core rules. Lessons can never override safety, honesty or production rules.
- **Prove.** Before a lesson is approved, run the evaluation suite (below) with and without it; promote only if it improves scores and breaks nothing.
- **Document.** Keep `docs/ceriga-ai/LEARNINGS.md` generated from approved lessons (what, why, evidence, date), and update `CAPABILITIES.md` whenever a tool is added or changed.

### 5. Evaluation suite
- `scripts/ai-eval/`: scripted conversations replayed against fixture projects (headless where possible, otherwise Playwright against the dev server), each with checks on the resulting design state (and snapshot similarity for reference cases).
- Include at least: the Artwork studies as reference-copy cases; colourway requests (3 winter colourways, each a full palette); fabric advice with apply; striped/checked/camo garments from photos; "make it premium"; label and packaging briefs; ambiguous requests that should trigger one good question; requests for things Ceriga lacks (should offer real alternatives or the photo-to-part generator).
- Report a score per case and overall; run it in CI on changes to `shared/assistant/**` and `src/app/components/assistant/**`.

### 6. Further work (after goals 1–5, in this order)
1. **Variants side by side.** "Show me 3 versions" builds real variants on the garment (saved colourways or design versions) the user can flick between and keep one of; never only a description.
2. **Collections.** "Make a winter capsule: hoodie, tee and joggers" creates several projects with shared colourways, artwork and labels kept consistent.
3. **Start projects from chat.** From the dashboard, a brief or moodboard creates the project, picks the garment and builds the first version.
4. **Cost awareness.** Use the Quote data: print methods, embroidery, fabric weight and MOQs affect price; work to a target unit cost.
5. **Ready to order.** Before Review & export, audit the tech pack (missing measurements, unconfirmed care text, artwork too fine for its method, raster art) and fix or flag each item.
6. **Clean generated art.** Vectorise generated artwork with the existing logo-trace tools, limited to the production palette.
7. **Brand memory.** Remember the user's taste and decisions across projects (rejected fonts, preferred fits, "always tonal stitching"), alongside the Brand Kit, with a way to view and clear it.
8. **Sketches and documents.** Turn a rough sketch, supplier PDF or spec sheet into garment settings and spec notes.
9. **Marketing mockups.** Lifestyle and flat-lay images of the finished design.
10. **Beyond the Builder.** Orders ("where's my order?"), Inbox (draft replies to the factory), Projects, and the standalone Labels, Packaging and Asset Studio pages.
11. **Other languages and voice input.**
12. **Speed and cost.** Route simple edits to a faster model, use prompt caching, set per-account usage limits in the Edge Function, add a cost dashboard.
13. **Safety.** Flag uploads with other brands' trademarks or others' artwork; ignore instructions embedded in uploaded images and PDFs; moderate generated content.
14. **Monitoring.** Track tool failures, Undo rate and unmet requests, feeding the capability gap list.

## Constraints (must keep)
- Every AI change goes through the Builder's own operations, stays editable, and is one undo step per reply with rollback.
- No fake data in real accounts. Don't rename internal identifiers, routes, saved keys or export fields. Preserve auth, persistence, orders and integrations.
- UI follows the app style: Inter, light grey tiles, very little red, no native browser UI (no `title` tooltips, native selects or default focus rings), visual option tiles.
- API keys stay server-side; never log them. Keep requests within the size caps in `server.ts`.
- Honest outputs: never claim something was applied unless its tool succeeded; never call generated raster art vector; production claims only after `check_production`.

## Deliverables
1. Capability gap list and the new or extended tools, each with validation, tests and a CAPABILITIES.md row.
2. Improved reference analysis and the automatic similarity feedback.
3. The learning loop (traces, lessons, approval, retrieval) with consent and the generated LEARNINGS.md.
4. The evaluation suite with baseline and new scores.
5. A short report: what changed, scores before and after, known limits, next steps.

Work in small, reviewed commits. Run `npx tsc --noEmit`, `npm run build` and the eval suite before each one.
