# Approved design lessons

Lessons in `shared/assistant/approved-lessons.json`, kept only because they raised live reference scores without making any reference worse. See LEARNING-REPORT.md.

## auto-zip-first-try v1

Before placing a zip with native coordinates, take both ends from inside the base outline returned by get_panelling (at least 30 units in from the edge). A zip that starts at the hood opening starts on the body just below the hood seam, not on the hood.

Evidence: hoodie-olive-slate: failed zip-first-try at mean score 0.800

## auto-packaging-chosen v1

A complete product includes packaging even when the photo shows none: pick a template with set_packaging_type that suits the garment (a folded fleece ships in a polybag or mailer), not only notes.

Evidence: hoodie-olive-slate: failed packaging-chosen at mean score 0.825
