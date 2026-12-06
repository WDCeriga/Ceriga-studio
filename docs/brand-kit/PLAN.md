# Ceriga Brand Kit — audit and plan

Status: proposal for approval. Nothing is built yet. Mock-ups: `docs/brand-kit/mockup-desktop.png`, `mockup-phone.png` (source `mockup.html`).

**The idea in one line:** set up your brand once — logos, colours, type, labels, packaging, the way you make things — and every Ceriga tool offers it where you need it, without ever changing work you've already approved.

---

## 1. Capability audit: what Ceriga already has

| Capability | What exists today | Where it lives | Storage | Gap for Brand Kit |
|---|---|---|---|---|
| **Artwork documents** | Asset projects: layered designs with a preview, edited in Artwork Studio, listed in *Artwork & assets*. | `lib/assetLibrary.ts`, `pages/Library.tsx` | Supabase `asset_projects` (owner-only), with an IndexedDB copy for offline use and guests | Already the right home for logos, graphics and patterns. No "role" (logo / pattern), no tags. `asset_projects` is **missing from `supabase/schema.sql`**: it exists in the project but isn't in the repo's schema. |
| **Quick uploads** | The last 16 uploaded images in the print editor. | `designLibrary.ts` (`ceriga_print_upload_library`) | localStorage, device-only | A second, smaller image store. It overlaps with asset projects, so the Brand Kit should not build on it. Plan: offer "Save to library" from it. |
| **Fonts** | Font upload with a rights check, parsing (weights, axes, features) and embedding-restriction detection. | `lib/workspaceFonts.ts`, `FontDropDialog` | IndexedDB, per account, **device-only** | Fonts don't follow the user to another device. Brand fonts need cloud storage (backend). |
| **Text styles** | Saved text styles: font, size, tracking and more, applied in any surface editor. | `lib/textStyles.ts` | localStorage, per account, device-only | These are effectively brand typography roles. Needs cloud sync and a role (Heading / Body / Label). |
| **Colour** | Colour browser with Library, Pantone and Pick tabs; approximate Pantone suggestions from the fabric colour library. | `MaterialColourBrowser.tsx`, `StudioColourControl.tsx`, `data/colourReferences.ts` | Static data | **No saved colours at all.** This is the biggest missing piece. The Pantone lookup is approximate and must be shown as "approx." |
| **Labels** | Full label system: neck / care / tag / hang tag, woven and printed methods, folds, shapes, care symbols, layout blocks (brand, size, composition, origin, company). Labels Studio saves label sets as projects. | `data/garmentLabels.ts`, `LabelsEditor.tsx` | Project `state.garmentLabels` | Labels are saved per project only and can't be reused. Company and origin details are retyped on every label. |
| **Packaging** | Packaging designs (template, material, dimensions, artwork per panel). Packaging projects. | `data/packaging.ts`, `PackagingEditor.tsx` | Project `state.packagingDesign` | No "reuse this as a template". |
| **Materials** | Fabric library with colours, blends, interior materials, trims (aglets, drawcords, zips). | `builderSteps.ts`, `FabricBlendEditor`, trim editors | Static catalogue plus project state | No saved preferences. |
| **Fit** | Fits per garment, measurement presets, grading, tolerances. | `MeasurementsStep.tsx`, `FitMeasurementsInspector` | Project state | No saved "signature fit". |
| **Projects** | Cloud `projects` (owner RLS) plus local IndexedDB. | `projectsDb.ts`, `localProjects.ts` | Supabase and IndexedDB | No `brand_id`. |
| **Permissions** | Every table is owner-only (`user_id = auth.uid()`). No workspaces or teams. | `schema.sql`, migrations | — | Multi-brand ownership and sharing need new tables. |

**How placed artwork behaves today:** placing an asset on a garment, label or packaging **copies** it, with images embedded as data URLs. A project never changes when the library changes. That is exactly the safe behaviour we want. The Brand Kit keeps copies in projects and adds a record of where each copy came from, so updates can be *offered*, never forced.

---

## 2. What goes in the Brand Kit (and what doesn't)

Each candidate was scored on three questions: is it reused on almost every product, does it save real retyping or re-uploading, and can it be built on systems that already exist?

| Item | Value | Verdict | Why |
|---|---|---|---|
| Logos: primary, secondary, wordmark, emblem/mark | ★★★ | **Phase 1** | Used on every garment, label and box. Built on asset projects. |
| Brand colours with HEX, Pantone and TCX references | ★★★ | **Phase 1** | No saved colours exist yet, so this has the biggest day-to-day payoff. |
| Brand fonts and type roles (Heading / Body / Label) | ★★★ | **Phase 1** | Fonts and text styles already exist; they just need to sync and have roles. |
| Graphics and patterns | ★★☆ | **Phase 1** | Same model as logos, with a different role. Patterns show as a repeat tile. |
| Brand profile: name, short description, website, **company details, country of origin, RN/CA numbers** | ★★★ | **Phase 1** | Company and origin details fill label blocks automatically, which removes retyping on every care label. |
| Reusable labels: main neck, size, care, woven/printed, hang tags | ★★★ | **Phase 2** | Labels are rebuilt on every garment today. A "label set" applies to new garments in one click. |
| Care and composition defaults | ★★☆ | **Phase 2** (part of labels) | Most brands use 3–4 care profiles. |
| Packaging templates (polybag, box, mailer, tissue) | ★★☆ | **Phase 2** | Packaging projects exist; this adds "save as template". |
| Patches | ★☆☆ | **Phase 2, as a role** | A patch is artwork plus a method, so it doesn't need its own system. |
| Brand guidelines | ★★☆ | **Phase 2, structured** | Short structured rules (clear space, minimum logo size, colour pairings, do / don't) rather than a free-form document, so the Builders can actually use them. |
| Brand sheet export (PDF) | ★★★ | **Phase 2** *(new idea)* | A one-page brand sheet a factory can work from: logos, Pantones, label specs. |
| Preferred fabrics and GSM | ★★☆ | **Phase 3** | Speeds up Materials. Saved as references into the fabric catalogue. |
| Preferred trims and finishes | ★★☆ | **Phase 3** | Same as fabrics: references into the trim catalogue. |
| Print and embroidery methods | ★☆☆ | **Phase 3** | Useful defaults, but they depend on the artwork. |
| Size range and grading | ★★☆ | **Phase 3** *(new idea)* | Also pre-fills order quantities, so it helps manufacturing directly. |
| Signature fits per garment type | ★★☆ | **Phase 3** | Saved measurement sets; it needs care so it doesn't drift from the base blocks. |
| Brand check before submitting | ★★★ | **Phase 3** *(new idea)* | In Review: "2 colours aren't in your palette", "Care label missing origin". It catches mistakes before they reach the factory. |
| Mood boards, social assets, generic media | — | **Not adding** | Not fashion production. Canva already covers this. |

---

## 3. Information architecture

```mermaid
graph TD
  A[Ceriga] --> H[Home]
  A --> C[Create]
  A --> P[Projects]
  A --> B[Brand]
  A --> O[Orders]
  A --> I[Inbox]
  P --> P1[All projects]
  P --> P2[Garments]
  P --> P3[Tech packs]
  B --> B0[Brand kit /brand]
  B --> B1[Artwork & assets /library]
  B0 --> T1[Identity]
  B0 --> T2[Colours]
  B0 --> T3[Type]
  B0 --> T4[Artwork]
  B0 --> T5[Labels]
  B0 --> T6[Packaging]
  B0 --> T7[Making]
```

**Sidebar (recommended):**

```
Home
Create            ▸
Projects          ▸   All projects · Garments · Tech packs
Brand             ▸   Brand kit · Artwork & assets      ← new group
Orders        3   ▸
Inbox         •
─────
Chat with us · Help · Settings
[◼ Northline  ▾]                                         ← footer card becomes the brand switcher
```

| Decision | Rationale |
|---|---|
| **A new "Brand" group**, not "Workspace" or "Library" | People think "my brand", not "my library". It holds exactly two things: the curated kit and the full asset library. That keeps the sidebar at six items. |
| **Artwork & assets moves from Projects to Brand** | Assets are things you *reuse*, which is a Brand concern; Projects is work in progress. Old links keep working. |
| **The footer card becomes the brand switcher** | It already says "Your brand". With one brand it's a link to the kit; with several it switches brands. There's no workspace switcher until teams exist. |
| **One page with section tabs, not a page per section** | A kit is something you take in as a whole. Seven sections stay under the six-to-eight-tab guideline because they're short anchors, and they collapse to a chip bar on phones. |
| Label: **"Brand kit"** | It's the term customers already know (from Canva and Adobe). "Identity" was too abstract. |

**Brand Kit vs Artwork & assets**

- **Artwork & assets** = every reusable design you've made or uploaded (asset projects). It's the warehouse.
- **Brand kit** = the curated set that *is* your brand. It **points at** library items by id, with a role ("primary logo", "pattern"), and adds things that aren't images (colours, type roles, label specs, profile, preferences).
- Nothing is duplicated. "Save as brand logo" pins an existing asset. Brand items show a small "Brand" badge in the library, and the library gets a "Brand" filter.
- Deleting a pinned asset asks first and unpins it. Archive is preferred over delete.

---

## 4. Page design (see mock-ups)

The page should read as an identity board, not a settings page.

- **Header:** the brand mark next to the brand name (20 px, weight 600) and a one-line description. Actions: *Brand sheet (PDF)* (Phase 2) and *Edit profile*. No big hero banner.
- **Identity:** the primary logo on a large tile, shown on the brand's own background colour, with secondary logos, wordmark and emblem beside it. Each tile has a light/dark toggle so you can check contrast.
- **Colours:** tall swatch strips at real proportions. Each shows its name, HEX and a Pantone/TCX reference (marked "approx." when suggested). Click a swatch to copy its value. Roles: Primary · Accent · Neutral.
- **Type:** specimens rather than file names: a large "Aa", the brand name set in the font, and a sample line. Each font is tagged with its role (Heading / Body / Label) and weights.
- **Artwork:** previews in an even grid. Patterns show as a repeating tile; graphics show their real preview from the library.
- **Labels** (Phase 2): real label renders at scale, using the existing label renderer, with method and size underneath.
- **Packaging** (Phase 2): renders of the packaging designs.
- **Making** (Phase 3): fabric swatches with GSM, trims, size range.
- **Empty sections** show a quiet outline with one action ("Add your logo · Upload or choose from library"). You never have to complete the kit, and a new account sees a single "Start your brand kit" card rather than a form.

Visual rules: Inter, grey tiles, and red only for the dot and true alerts. No nested cards. Section titles at 15 px / 600. It follows the Builder and dashboard tokens (`cx-*`).

---

## 5. Integration with each tool

All of these reuse one **Brand panel** component. It opens as a right-hand sheet on desktop and a bottom sheet on tablet, filtered to what the current tool can use, so nobody has to leave their project.

| Tool | Brand content offered | Where | Actions inside the tool |
|---|---|---|---|
| **Materials & colour** | Brand colours first, then saved palettes. Preferred fabrics come in Phase 3. | A new **Brand** tab in `MaterialColourBrowser`, shown first when the kit has colours, plus a brand swatch row in `StudioColourControl`. | *Add to brand colours* from any picked colour; *Apply brand palette* to a colourway. |
| **Artwork Studio / print editor** | Logos, graphics, patterns, fonts, type roles, colours. | A Brand section at the top of the existing asset and font menus (`AssetStudioMenus`), plus brand fonts listed first in the font picker. | *Save to brand kit* (as logo, graphic or pattern), *Save text style as brand type*. |
| **Labels** | Saved labels and label sets; the brand block uses the primary logo or wordmark; company, origin and RN details fill automatically; care profiles. | Labels inspector, under "From your brand". | *Save as reusable label*; *Use brand details*. |
| **Packaging** | Saved packaging templates, logos, colours, type, hang tags. | Packaging inspector. | *Save as packaging template*. |
| **Fit & measurements** (Phase 3) | Signature fits for this garment type. | Fit inspector, fit picker. | *Save as signature fit*. |
| **Create / new project** | The active brand is attached to the project, so its kit shows up automatically. | Silent default; you can change it in project settings. | — |
| **Review before submitting** (Phase 3) | Brand check. | Review step. | "Fix" links straight to the issue. |
| **Orders** (Phase 3) | Size range pre-fills quantities. | Reorder and quantities. | — |

**Updating a brand item.** Every placed copy records `brandRef: { brandId, itemId, version }`.

1. Editing a brand item creates version + 1. The kit shows "Used in 6 projects".
2. Open projects that use an older version show a quiet chip, "Brand update available", per item. It opens a side-by-side comparison with *Update here* or *Keep current*.
3. Projects attached to a **submitted tech pack, a quoted order or an active order are locked**. They never show the update, and orders keep their own snapshot.
4. Nothing ever updates by itself.

---

## 6. Data architecture

The approach is local-first, mirroring how assets work today: the cloud is used when signed in, and IndexedDB is used for guests or offline. A guest's kit stays on that device and isn't merged into an account automatically.

```sql
-- brands: one row per brand. Owned by a user now; by a workspace later.
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid null,                 -- reserved for teams
  name text not null,
  profile jsonb not null default '{}',    -- description, website, company, address, origin, rn_number, ca_number, size_range
  created_at timestamptz default now(), updated_at timestamptz default now(),
  archived_at timestamptz null
);

-- brand_items: everything in a kit. Images point at the library; values live in data.
create table public.brand_items (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  kind text not null check (kind in ('logo','graphic','pattern','colour','palette','font','type_role',
        'label','label_set','care_profile','packaging','guideline','fabric','trim','method','fit')),
  role text null,                         -- primary, secondary, wordmark, emblem, accent, heading...
  name text not null default '',
  asset_id uuid null references public.asset_projects(id) on delete set null,
  data jsonb not null default '{}',       -- hex/pantone/tcx; font id; label spec; packaging design; fabric ref + gsm...
  version int not null default 1,
  sort int not null default 0,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  archived_at timestamptz null
);

alter table public.projects add column brand_id uuid null references public.brands(id) on delete set null;
-- storage bucket "brand-fonts" (private): fonts follow the account across devices
```

- **Permissions:** RLS on `brands` uses `owner_id = auth.uid()`, and `brand_items` checks ownership through its brand. Teams later add `brand_members(brand_id, user_id, role)`, and the policies switch to "is a member". Nothing else changes.
- **Fonts:** stored in a private bucket. The existing rights confirmation is kept, and fonts that restrict embedding are marked and not offered for export.
- **Projects:** `brand_id` is optional. Existing projects keep `null` and behave exactly as before.
- **Document model:** placed elements get an optional `brandRef`. Older saves without it load unchanged.
- **Housekeeping:** add the existing `asset_projects` table to `schema.sql` so the repo matches the real database.

---

## 7. Adaptive design

| Space | Brand kit page | Brand panel in tools |
|---|---|---|
| **≥1680** | Board with 12 columns: logos and colours side by side, artwork 6-up, type specimens in two columns. Content capped at 1440 px. | Right sheet, 360 px |
| **1280–1679** | Logos row, then colours, 4-up artwork. Section tabs stick under the header. | Right sheet, 340 px |
| **1024–1279** (icon rail) | Two-column logos, colours wrap to two rows, artwork 3-up. | Right sheet over the inspector |
| **768–1023** (tablet) | One column. Colours scroll sideways as a strip; editing opens in a side sheet; 44 px touch targets. | Bottom sheet, half height |
| **< 768** (phone) | Section chip bar; colours as list rows with a large chip (tap to copy); logos 2-up; artwork 2-up. **View and light edits only:** you can upload a logo, add a colour and edit the profile. Label and packaging editing shows the desktop gate, matching the rule that design work happens on larger screens. | — (editors are desktop-only) |

Accessibility:
- Swatches have text labels; the hex values aren't colour-only.
- "Copied" is announced to screen readers.
- Logo tiles have alt text taken from the item name.
- Light/dark tiles show a contrast ratio.
- The tab bar is keyboard-navigable.
- Reduced motion is respected.

---

## 8. Phases (adjusted after the audit)

**Phase 0 — Groundwork (backend, small)**
- Migrations for `brands`, `brand_items` and `projects.brand_id`, plus the font bucket and RLS. `asset_projects` is added to `schema.sql`.
- A `brandKit.ts` store (cloud plus IndexedDB mirror, same pattern as `assetLibrary.ts`) and a `useBrand()` hook.

**Phase 1 — Visual identity and tool integration**
- `/brand` page: Identity, Colours, Type, Artwork.
- Brand profile, including company and origin details.
- Sidebar Brand group and footer card.
- Brand panel in Artwork Studio, the colour browser, Labels (brand block, company details) and Packaging (colours, logos).
- Actions: *Add to brand colours*, *Save to brand kit*, *Save as brand type*.
- Library "Brand" badge and filter.
- `brandRef` is recorded on placed items from day one, even though updates are only offered from Phase 2.

**Phase 2 — Reusable production pieces**
- Labels and label sets, care profiles, hang tags and patches.
- Packaging templates.
- Structured guidelines.
- Brand sheet PDF.
- The "Brand update available" flow and locking for submitted work.

**Phase 3 — Making preferences and multiple brands**
- Fabrics and GSM, trims, methods, size range (feeds orders), signature fits.
- Brand check in Review.
- Several brands: switcher, brand per project, and brand members once teams exist.

---

## 9. Decisions needed

1. **Backend:** OK to add `brands`, `brand_items`, `projects.brand_id` and a private `brand-fonts` bucket? Phase 1 can't sync across devices without them.
2. **Navigation:** OK to add the **Brand** group (Brand kit and Artwork & assets) and move Artwork & assets out of Projects?
3. **Guests:** should someone who isn't signed in get a device-only kit (as assets work today), or should the kit ask them to sign in?
4. **Pantone:** we only have approximate matches today. Do you have licensed Pantone or TCX data to use, or do we keep "approx." labels and let brands type in their own exact references?
