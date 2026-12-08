# Ceriga AI reference tests

Live tests of the real model recreating a reference garment across the whole Builder. Each finding is evidence for a
reviewed lesson or a code fix. Nothing here is taught to the model automatically: lessons go through
`scripts/ai-eval/lessons.mjs` (propose → human review → paired baseline/candidate evaluation → approve).

## How to run

```
CERIGA_TEST_ORIGIN=http://127.0.0.1:5180 node scripts/ai-eval/live-reference-hoodie.mjs docs/ceriga-ai/<photo>.jpg
```

Without a photo the script sends a detailed written brief instead. The test plays the user: it approves confirmation
prompts, records every tool call and result (`trace.json`), saves progress screenshots, then reads the finished design
back (`state.json`, `panels.json`). Output goes to `node_modules/.cache/ai-eval/live-hoodie*/`. It uses real API credit.

Deterministic checks that need no model: `verify-builder-controls.mjs`, `verify-document-controls.mjs`,
`verify-edit-sequence.mjs` (consecutive edits in one reply compose: warp + perspective + colour on one object).

## Reference 1: olive/slate colour-blocked polar fleece hoodie (2026-12-08)

Photo: `docs/ceriga-ai/0967d0e11daf8ee335b6fce4fed6b0f8.jpg`. Olive body and hood, slate-blue raglan sleeves, curved
slate side panels from underarm to hem, olive strip on the underside of each sleeve, tan hood lining, black binding at
hood edge and cuffs, diagonal neck-to-shoulder zip, zip pocket on the upper sleeve, two vertical welt pockets, drawcord
hem with toggle, small chest logo.

### Run A: written brief (stopped at 30 calls)
Used: raglan shoulder, crop, garment colour, brand kit, spec notes, neck/care/hang labels, panelling read, detail
geometry, sleeve/hood/lining/cuff colours, adjustable hem, welt pockets, toggle, drawcord, three panel seams (mirrored
side insert, inner sleeve on each side), two zips, packaging type, fabric.

Problems:
- **Panels drawn but never coloured.** Seams for the side inserts and sleeve strips were created, but the resulting
  panels stayed the base colour. Cause: `edit_panel_seam` returned only the seam id; panel ids appear only after the
  garment re-renders, so the model had nothing to colour. **Fixed**: the tool now waits for the re-split and returns
  `new_panels` with an instruction to colour each; the seam `colour` argument is documented as thread colour only.
- Artwork tools never used (logo only mentioned in a spec note).
- Care label brand/composition were cleared to empty instead of filled from the brief.
- Stalled on a "Removing a garment detail?" confirmation (test harness issue: now auto-approved).

### Run B: photo, short customer prompt
Partial observation before a harness restart: the model read the photo (`analyse_reference`, including a zoomed crop),
chose raglan + scuba hood + three-panel hood, colour-matched olive/slate/tan, set black cuff hems, drew side-insert and
underarm-strip seams, placed two welt pockets and the drawcord. The diagonal zip's first route ran off the fabric and was
rejected by validation; the retry was accepted but ran up into the hood rather than ending at the neckline.

Run B's first full attempt made 60 tool calls, then failed with "Invalid conversation" and the whole design was rolled
back. Cause: each tool call adds two items to the reply's working input and the server accepts at most 120, so long
recreations always hit it. **Fixed** in `useAssistant.ts`: older finished steps of a reply are folded into one short
"already done" note once the input passes 84 items (recent steps stay in full), and a failure partway through now keeps
the changes already made (one Undo still reverses them) instead of discarding everything.

### Run C: photo, after the fixes (54 calls, 2 min)
Scored automatically with `score-reference.mjs`: **0.80 (16/20)**.
- Pass: raglan, olive body, slate sleeves, tan lining, black cuffs, curved side seams with both side panels coloured
  slate, a seam on each sleeve with the olive strips coloured, two welt pockets, a diagonal zip, adjustable hem, neck and
  care labels, a chest mark as artwork.
- Fail: first zip route rejected (ran off the fabric), packaging only got a note (no template chosen, nothing printed),
  so one failed tool call overall.
- Also seen: the model removed its own drawcord because the adjustable hem already draws cord ends; the care label's
  brand and origin were left blank on purpose (unverified), which is acceptable.

## Chat UI change from these runs
Customers no longer see a tick per tool call ("Updated native builder settings"…). While working the reply shows one
live line (current step and how many changes so far); when done, one summary, "Made 43 changes · Garment, Labels,
Packaging, Artwork", that opens to a plain-language list. Reads and looks are not counted as changes.

## Automatic learning loop
`scripts/ai-eval/learn-loop.mjs` runs every spec in `docs/ceriga-ai/references/` through the real AI, scores it,
turns failed checks into candidate lessons, and keeps a lesson in `shared/assistant/approved-lessons.json` only if the
mean score rises with no reference getting worse (each arm is the mean of 2 runs per reference). It writes
`docs/ceriga-ai/LEARNING-REPORT.md` and rewrites `LEARNINGS.md`. To add a garment, add a spec JSON with its photo,
product id and expected result.
