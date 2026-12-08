# Ceriga AI learning report

Two loops on 2026-12-08 with `scripts/ai-eval/learn-loop.mjs`, reference `hoodie-olive-slate`, 2 live runs per step. The second loop was stopped by hand before its last candidate finished.

| Step | Mean score | Result |
|---|---|---|
| Baseline (no lessons) | 0.800 | starting point |
| auto-zip-first-try | 0.825 | kept |
| auto-packaging-chosen (loop 1) | 0.825 | dropped (tie) |
| auto-packaging-designed (loop 1) | 0.150 | invalid: API out of credit; loop now retries such runs |
| Baseline (zip lesson) | 0.825 | starting point, loop 2 |
| auto-packaging-chosen (loop 2) | 0.900 | kept |
| auto-packaging-designed | not finished | stopped to save credit |

**0.800 → 0.900 with two lessons.**

## Lessons learned

- **auto-zip-first-try**: Before placing a zip with native coordinates, take both ends from inside the base outline returned by get_panelling (at least 30 units in from the edge). A zip that starts at the hood opening starts on the body just below the hood seam, not on the hood.
- **auto-packaging-chosen**: A complete product includes packaging even when the photo shows none: pick a template with set_packaging_type that suits the garment (a folded fleece ships in a polybag or mailer), not only notes.

## Still failing at the end

- Packaging gets a template but usually nothing printed on it (`packaging-designed`; candidate lesson untested).
- The occasional rejected zip route or other failed call.
