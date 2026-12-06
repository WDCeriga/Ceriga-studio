# Brand Kit v2: redesign plan

Concept frames are in this folder: `populated.png`, `empty.png`, `logo.png`, `colour.png`, `type.png` and `phone.png`.
`build.py` regenerates the HTML frames.

"Halden" is a labelled example brand used only in these mock-ups. Real accounts never get example assets.

## Page structure

- **Header**:
  - brand mark, name and description, all editable inline;
  - actions: Brand sheet (PDF), Share, Use in a project.
- **Tabs**: Overview | Logos, Colours, Type, Artwork | Labels, Packaging, Materials, Company.
  - Tabs scroll-sync on Overview.
  - Each section also has its own focused view.
- **Visual identity** (what people see):
  - Logo stage on selectable grounds (checker, light, dark, brand).
  - Palette bands with role, HEX/RGB and reference status.
  - Type styles (Display, Body, Label) set in the real fonts.
  - Artwork grid that links to the Asset Library.
- **Physical identity** (what a factory makes):
  - Label renders, packaging templates, Materials & trims (Phase 3).
  - Company details, reused on every label.
  - A fixed note on what is per-product: country of manufacture, fibre content and care. These are never stored in the kit or applied automatically.
- **Empty state**:
  - Inline "Name your brand".
  - One primary path: "Start from your logo". Upload a logo, then the app suggests a palette, which the user confirms.
  - Colour and type slots, an "Also part of your kit" row, and a faint outline of the finished board.
  - No fake assets.

## Interactions

- **Logo drawer** (440px side drawer):
  - Preview with transparency detection.
  - Five grounds, including on a garment, with a contrast warning.
  - Inline rename, role (Primary, Secondary, Mark, Wordmark) and versions (positive, reversed).
  - Edit in Artwork Studio, download, replace, and a "Used in N projects" count.
  - Autosaves with a version bump.
- **Add logo popover**: upload, pick from the Asset Library, or create in Artwork Studio.
- **Colour popover** (anchored to the swatch):
  - Picker tab: SV square, hue slider, eyedropper, HEX/RGB, name and role.
  - Libraries tab: search, Pantone/TCX.
  - From image tab: import a palette from an image or logo.
  - Production reference section: matches show ΔE and "screen match only"; only a deliberate "Confirmed against a physical swatch" turns a reference into a spec.
- **Font drawer** (760px):
  - Search, editable preview text, S/M/L size.
  - Filter rail: All, Favourites, Recent, In this kit, categories, Uploaded.
  - Large specimens. The selected font expands to real weight chips, weight and optical-size sliders where the font has those axes, and a licence note.
  - Upload font, with a rights confirmation.
  - "Use for Display / Body / Label".
- **General**:
  - Popovers and drawers, not big modals. Esc closes; focus is trapped and returned.
  - Drawers become full-height sheets at ≤700px.
  - Motion stays under 250ms ease-out, and respects reduced motion.

## The Pantone bug (dark green shows "Black 6C")

- **Cause**: `suggestedColourReference` (`src/app/data/colourReferences.ts`) matches against `fabricColors` (`src/app/data/builderSteps.ts`).
  - That list is 64 screen-palette hexes with Pantone codes attached. The codes are not verified, and 2655 C appears twice.
  - It uses weighted RGB distance, which ignores hue and chroma.
  - For #1F3A2E, grey #3A3A3A "Black 6C" scores 1890 and green #064E3B "350 C" scores 3357, so the grey wins.
- **Fix**:
  1. Measure distance in OKLab using CIEDE2000.
  2. Above a ΔE threshold (≈6), return "No close match" instead of the nearest code.
  3. Every automatic result is stored as `referenceApprox: true` and shown as "Approx. only". Tech packs and orders never print it as a spec.
  4. Only a user action can set `referenceConfirmed: true`: picking a code from the library and ticking "Confirmed against a physical swatch".
  5. Remove the duplicate code. Label the fabric palette codes as approximate until a licensed table replaces them.

## Reuse map (no second engine)

| Need | Reuse |
|---|---|
| Colour picker, library and Pantone tabs, families, search | `MaterialColourBrowser` (extract its picker body so it can sit in a popover) |
| Eyedropper | `src/app/lib/canvasEyedropper.ts` + native `EyeDropper` where supported |
| Paint input in Artwork | `PrintStudioColorPopover` gets a "Brand colours" row |
| Font browsing, favourites, licence, sample text | `ClothingFontPicker` / `ClothingFontCollection`, `CLOTHING_FONTS`, `STUDIO_FONTS` + `ensureStudioFont` |
| Font upload with rights, variable axes | `FontUploadControls`, `importWorkspaceFont`, `FontAdvancedControls` |
| Logos and artwork | Existing AssetProjects by `assetId`; editing stays in Artwork Studio |
| Labels and packaging | Saved Labels Studio and Packaging projects, referenced by id |

## Data model (backward-compatible)

Everything still lives in `BrandItem`. New fields go in `data` or new `kind` values that the migration already allows.

- **colour**: `referenceConfirmed`, `deltaE`, `rgb`.
- **palette** (new kind): ordered colour ids and a name ("Core", "Seasonal").
- **type_role** (new kind): role, font family, weight, size, tracking, line height and case.
- **logo**: `versions` (asset ids for positive, reversed and mono), `ground`.
- **label / packaging** (new kinds): `assetId` points at the saved project.
- **Order**: the existing `sort` field orders everything.

Old kits load unchanged. Missing fields get defaults.

## New engine or backend work

1. Palette extraction from an image or logo: k-means in OKLab on a downscaled canvas. Client-side only.
2. A licensed Pantone/TCX table. This is a licensing decision; until then, the current list is shown as approximate only.
3. Real weight and axis data for catalogue fonts: add this metadata to `STUDIO_FONTS` (it currently assumes weights).
4. A "Used in N projects" count: needs `projects.brand_id` and a lookup from assets to projects. The Supabase migration is written but not applied.
5. Logo versions and contrast check: client-side WCAG contrast on the ground colour.
6. Materials & trims: a Phase 3 data source (fabric and trim library).
7. A Brand sheet PDF export.

## Build phases

- **A. Page shell**:
  - header, tabs, visual and physical identity sections, empty state;
  - the logo drawer and add popover.
- **B. Colour**:
  - Pantone fix with ΔE and approx/confirmed states;
  - picker popover built from MaterialColourBrowser;
  - palettes, reordering and import from a logo.
- **C. Type**:
  - font drawer built on ClothingFontCollection;
  - type roles with font upload and licence notes.
- **D. Physical identity**:
  - labels and packaging from saved projects;
  - company details;
  - the per-product rule.
- **E. Builder hooks**:
  - brand colours row in the pickers;
  - brand fonts first in Artwork;
  - "Use brand details" in Labels (company info only).
- **F. Backend**:
  - apply the migration;
  - usage counts;
  - licensed reference table;
  - materials.
