# Ceriga UX writing and terminology guide

**Professional capabilities. Simple language.**
Someone who has never designed clothing should understand what they can do. A professional should still find the precision they expect.

Use this guide for every new screen, control, message and document. When a word here conflicts with older copy, this guide wins.

---

## 1. Tone of voice

Ceriga sounds **clear, confident, helpful, approachable, professional, concise, creative and knowledgeable**.

| Do | Don't |
|---|---|
| Say what something does and what changes. | Name the feature and stop. |
| Use short sentences, about 15 words or fewer. | Stack clauses and jargon. |
| Use "you" and "your". | Use "the user" or "the customer". |
| Write in British English: colour, centre, personalise, organise. | Mix US and UK spelling. |
| Be calm. Use one exclamation mark at most, and only for real success. | Force enthusiasm, use marketing language or write "Oops!". |
| Keep recognised trade terms as a second layer (see §4). | Hide or remove professional terms. |

**Sentence case** is used everywhere (`Fabric & colour`, not `Fabric & Colour`), except product names: Brand Kit, Artwork Studio, Asset Library.

---

## 2. Vocabulary: one name per idea

| Term | Means | Never call it |
|---|---|---|
| **Project** | Saved work you are developing. A project holds one garment, label set, packaging design or artwork. | draft, file, design (as a noun for the saved work) |
| **Garment** | The clothing item being designed (T-shirt, hoodie, joggers…). | product (in customer UI), item |
| **Artwork** | A graphic: logo, print, text or embroidery design. | asset (in customer copy), graphic file |
| **Artwork Studio** | The editor where artwork is made. It is the same tool whether opened from Create or from inside a Builder. | Asset Studio, Asset Workspace, Print Studio |
| **Asset Library** | Everything you have saved to reuse: artwork, logos and images. | Artwork library, Library (alone, in headings) |
| **Brand Kit** | Your logo, colours, fonts, labels and packaging, saved once and offered first everywhere. | Brand settings |
| **Builder** | The step-by-step editor for a garment, labels or packaging. | Editor (alone), Studio |
| **Tech pack** | The technical document a factory uses to make the garment. | spec pack, spec sheet (except "measurements from a spec sheet") |
| **Quote** | Ceriga's prices for a sample and for each quantity you asked about. | RFQ, pricing, estimate |
| **Request a quote** | The action that sends a project to Ceriga for prices. Free; nothing is charged. | Submit, get pricing, request price |
| **Order** | A paid purchase: a production run, sample or tech pack. | job, purchase order |
| **Sample** | One garment made first so you can check fit and finish. | proto, prototype |
| **Production run** | The full quantity made after a sample is approved. "Bulk order" is fine in running text. | bulk quote |
| **Colourway** | One set of colours for the same design (e.g. black/white, navy/cream). | palette, colour combination |
| **Palette** | The colours available to choose from (Brand Kit colours, a fabric's colours). | colourway |

---

## 3. Builder sections

The internal keys are unchanged (they are saved in projects). The labels shown on screen come from `SECTION_LABEL` and `SECTION_HINT` in `src/app/components/builder/shell/BuilderShell.tsx` and from `SECTIONS` in `src/app/lib/builderSections.ts`.

| Old label | New label | Short (rail, phone) | One-line description | Why |
|---|---|---|---|---|
| Fit & Measurements | **Fit & sizing** | Fit | Choose the fit and set measurements for every size | Covers fit, measurements, sizes and grading. "Sizing" is what first-time customers call it. |
| Materials & Colour | **Fabric & colour** | Fabric | Choose fabrics and colours for the whole garment or each part | Customers think in fabric, not "materials". |
| Construction | **Garment details** | Details | Necklines, sleeves, hems, pockets, seams, stitching and washes | "Construction" is accurate but doesn't say what's inside. The description keeps the trade term discoverable. |
| Artwork & Graphics | **Artwork & prints** | Artwork | Add logos, prints, text and embroidery | Uses our vocabulary word "artwork" plus the outcome customers ask for. |
| Labels & Branding | **Labels & tags** | Labels | Neck labels, care labels and hang tags | The section only holds labels and tags. "Branding" suggested logos and colours, which live in Brand Kit. |
| Packaging | **Packaging** | Packaging | Bags, mailers and boxes for your garments | Already clear. |
| Order & quantities | **Quantities & quote** | Quote | Choose how many of each size, then request a quote | Nothing is ordered here. The section ends in a free quote request. |

---

## 4. Three layers of language

1. **Outcome first**: what it does, in plain words. This is the main label.
2. **Explanation or preview**: one short line or a picture. Prefer the picture where it shows the difference (shoulder styles, hems, fits).
3. **Trade term**: the professional name, in brackets, a tooltip (`title`) or Advanced controls. Never remove it.

### Artwork Studio

| Old | New main label | Trade term kept as |
|---|---|---|
| Combine & arrange / "Editable boolean sources" | **Combine & cut shapes** / "The original shapes stay editable" | Pathfinder / boolean (tooltip) |
| Operation | **How to combine** | tooltip |
| Unite | **Join into one shape** | (unite) |
| Minus front | **Cut out with the top shape** | (minus front) |
| Intersect | **Keep only the overlap** | (intersect) |
| Exclude | **Remove the overlap** | (exclude) |
| Divide | **Split where they overlap** | (divide) |
| Flatten | **Merge into one shape** | tooltip |
| Tracking | **Letter spacing** | (tracking) in menus |
| Leading | **Line spacing** | (leading) in menus |
| Kerning | **Letter-pair spacing** (different control from letter spacing) | (kerning), tooltip |
| Selected pair kerning | **Space between selected pair** | |
| Convert to outlines | **Turn text into shapes** | |
| Expand appearance | **Turn effects into editable shapes** | tooltip |
| Clipping mask | **Show inside a shape** | |
| Simplify path | **Smooth out extra points** | tooltip |
| Outline stroke | **Turn line into a shape** | |
| Offset path | **Outline distance** | (offset) |
| Non-zero / Even-odd | **Fill everything inside** / **Leave overlaps as holes** | (non-zero) / (even-odd) |
| Vectorise | **Turn into editable shapes** | |
| Expand (blend) | **Make each step editable** | tooltip |

Kerning and tracking stay **separate controls**. Do not merge or rename one as the other.

### Fit, fabric and manufacturing

| Old | New | Trade term kept as |
|---|---|---|
| Tolerance | **Allowed variation** | tooltip: "Tolerance: how far a finished garment may measure from this value" |
| Tolerance rules | **Allowed variation (tolerance)** | |
| Grading rules | **How sizes change (grading)** | |
| Grading method | **Size steps** | |
| Grading check | **Size check** | |
| Weight (fabric) | **Fabric weight** with GSM unit | tooltip explains GSM honestly: weight per m², feel also depends on knit or weave |
| Sample or bulk quote | **Sample or production run** | |
| Add bulk quote | **Add another quantity** | |
| Production & QC photos | **Production & quality check photos** | |
| Awaiting quote | **Preparing your quote** | |
| Awaiting payment | **Payment due** | |

### Garment options

Shoulder styles show a drawing of each option plus one line, from `SHOULDER_HINTS`:

- **Set-in**: The sleeve joins at the edge of the shoulder. The classic, fitted look.
- **Raglan**: A diagonal seam runs from the neckline to the underarm. Sporty and easy to move in.
- **Saddle**: A strip of the sleeve runs across the shoulder to the neck. Strong and structured.
- **Drop shoulder**: A lower shoulder seam that sits on the upper arm, for a more relaxed look.

Uploaded garments show the same kind of line under the neck, sleeve, hem and cuff type (`CONSTRUCTION_TYPE_HINTS`).

Stitches, hems, trims and washes:

| Old | New main label | Plain line under it | Trade term kept as |
|---|---|---|---|
| Standard Stitch | **Single needle** | One straight row of stitching. Clean and subtle. | label is the trade term |
| Double / Triple Stitch | **Double needle** / **Triple needle** | Two (three) parallel rows… | label |
| Overlock, Coverstitch, Flatlock, Zigzag, Chain stitch | unchanged (factory names) | each has a one-line hint (`TSHIRT_STITCH_OPTIONS[].hint`) | label |
| No Stitching | **No visible stitching** | Hides the stitch rows on this seam. | |
| Stitch density | **Stitches per inch** | | (SPI) value + tooltip |
| Normal Hem / Ribbed Hem / No Hem | **Folded hem** / **Ribbed band** / **No hem (raw edge)** | `TSHIRT_HEM_OPTIONS[].hint` | |
| Rib definition | **How visible the ribs are** | | tooltip |
| Hem depth / cuff height | **Hem or cuff height** | | |
| Construction (hem panel heading) | **Hem style** | visual previews + description | tooltip |
| Construction notes | **Notes for the factory** | | |
| Eyelet / Aglet | **Cord hole (eyelet)** / **Cord tip (aglet)** | | tooltip |
| Vintage Wash, Center Fade… | sentence case, British spelling: **Vintage wash**, **Centre fade** | `WASH_DESCRIPTIONS` | |

Subsection names that are also saved keys (`'Hem & Cuffs'`, `'Wash & Finish'`, `'Neck & Collar'`) are shown in sentence case through `CONSTRUCTION_DISPLAY` in `SectionPages.tsx`; the keys don't change.

More Artwork Studio labels: **Make one shape with holes** (compound path), **Join lines** (join paths), **Mix with layer below** (blend mode), **Raise or lower (baseline)**, **Point X / Y** (anchor), **Halftone dots**, **Stencil** (threshold), **Make traced shapes editable** (expand trace).

### Glossary for help text and tooltips

| Term | Plain meaning |
|---|---|
| Minimum order quantity (MOQ) | The fewest pieces a factory will make in one run. |
| Lead time | Estimated production time, from approval to dispatch. |
| Grading | How measurements change from one size to the next. |
| Tolerance | Allowed measurement variation in the finished garment. |
| GSM | Fabric weight in grams per square metre. |
| Lab dip | A dyed fabric swatch to approve a colour before production. |
| Pantone TCX | A physical colour standard for textiles. Show codes only where the data is accurate and licensed. |
| Quality check (QC) | Ceriga's inspection before the order ships. |

---

## 5. Buttons

- Start with a verb and say **what will happen**: `Continue designing`, `Request a quote`, `Apply crop`, `Use this shape`, `View details`.
- One or two words are fine when the context makes the action obvious (`Save`, `Cancel`, `Undo`).
- **Money, deletion and manufacturing need extra clarity.** Say the amount (`Pay €29`), the object (`Delete project`) and whether it can be undone. Quote requests should say they're free when that isn't obvious.
- Don't use `Submit`, `OK`, `Pick`, `Go` or a bare `Open` / `Done` where a clearer verb exists.

---

## 6. Errors, warnings and recommendations

Every error answers **what happened, and how to fix it**. Add **why it matters** when that isn't obvious.

- Use `friendlyError(error, fallback)` from `src/app/lib/friendlyError.ts` whenever a caught error could reach a customer. It shows messages Ceriga wrote, replaces technical ones (stack names, codes, network internals) with your fallback, and logs the original for developers.
- Fallbacks follow the pattern *"This X couldn't be Y. Try Z."*: `This image couldn’t be opened. Upload a PNG, JPG or SVG.`
- Never show raw identifiers, status codes or exception names.
- Match the weight to the risk:
  - **Recommendation**: grey note. "Most brands choose 240–300 GSM for hoodies."
  - **Warning**: amber, non-blocking. "Part of your artwork crosses a seam. Check the placement before production."
  - **Blocking error**: red, and it says exactly what to change. "The sizes must add up to the quantity before you can request a quote."

---

### Learn more links

Each Builder section heading ends with **Learn more**, opening the matching guide in a new tab (`/resources?guide=<id>`, mapped in `SECTION_GUIDE` in `SectionPages.tsx`). Link only to guides that exist in `src/app/data/resources.ts`.

---

## 7. Empty states

One line on what goes here, and one action. Keep it compact.

- ✗ `No logos yet.` → ✓ `Add your logo to use it in every Builder.`
- ✗ `No production artwork added.` → ✓ `No artwork on this garment yet. Add it in Artwork & prints.`

---

## 8. Responsive labels

- Every long label has a short form for rails and phone toolbars (see the Short column in §3). The full label stays in `aria-label`, and the description in `title` and in the section page heading.
- Never rely on hover alone: anything important in a tooltip must also appear on the page somewhere (a section heading, a hint line or the option description).

---

## 9. Don't rename

User-facing words only. Keep these as they are: route paths, code identifiers, saved-state keys (for example `'Construction'` as a section key), database fields, and tech pack or manufacturing export fields. Tech packs keep exact trade terminology.
