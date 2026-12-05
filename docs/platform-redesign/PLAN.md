# Ceriga platform redesign: audit and plan

**Status:** for review. Nothing outside the dashboard has been changed yet.
**Scope:** the customer app outside the Tech Pack Builders' editing internals. Superadmin and manufacturer portals are out of scope, but they share the shell, so they must keep working.
**Evidence:** the screenshots in `docs/platform-audit/before/` show every customer route at 1440×900 and 390×844, taken on 2026-12-05.

---

## 1. Route and journey inventory

| Route | Page | What it is today | Verdict |
|---|---|---|---|
| `/dashboard` | Dashboard | New design (v5/v8). It has new-user and returning-user states. | **Keep.** It is the reference for everything else. |
| `/studio` | "What do you have?" | Three path cards plus three "Something else" rows. | **Merge** into a New project sheet (§3). |
| `/catalog` | Start from scratch | Four presets. Stock model photos sit next to empty grey tiles: the hoodie and joggers images don't render at desktop. | **Rebuild** as the garment catalog (Phase 2). |
| `/builder/:id?builder=redesign` | Garment Builder (new shell) | Strong. The back link is hard-coded to `/catalog` as an `<a href>`, which does a full page reload. `?section=` only understands `artwork`. | **Fix the exits only.** Leave the editor alone. |
| `/builder/:id` (legacy) | Old Builder | Still reachable from `?flow=techpack-spec` and old links. | Route everything to the redesign; keep legacy only behind the flows that still need it. |
| `/builder/sh-001?import=design` / `import=photo` | From a design / Photo to mockup | Uses the Builder import flow. | Keep. Give each its own entry in Create. |
| `/studio/tech-pack` | Tech pack intake | Good, focused, full-screen. | Keep. Restyle the header to match. |
| `/studio/manufacturer` | Reorder with a tech pack | Its primary button renders **blank** (black bar with no label). The form is oversized. | Fix; fold it into the Orders "reorder" action. |
| `/packaging` | PackagingOnly | **Legacy dark page** with Tailwind styling that uses the old `LabelsPackagingStep`. It does not use the new `PackagingDesigner`, has no save, and its back link goes to `/studio`. | **Replace** with the standalone Packaging Builder (Phase 4). |
| `/packaging/:id` | Redirect to `/packaging` | Throws the id away. | Becomes "reopen saved packaging". |
| `/delivery` | Delivery / quantities | Reached from the Builder and Packaging; its back uses `history.back()`. | Keep the logic; restyle it; give it a fallback parent. |
| `/drafts` | Projects | Grid with tabs (In progress/Finished/All), sort, and type chips (Tech pack/From design/Builder/Packaging). Uses real saved previews. | **Evolve** into the Projects workspace (Phase 3). |
| `/orders` | Orders | Tidy list grouped Needs you / In progress / Done. Thumbnails are empty placeholders. It has a duplicate "New project" button. | Phase 5: use real previews, URL-driven filters and sub-nav. |
| `/orders/:id` | Order detail | A stage bar plus breakdown and price options. Long single column. The quote is buried below the size tables. | Phase 5: rebuild around "what you need to do now". |
| `/orders/:id/checkout/:optionId` | Checkout | Standalone. | Restyle; keep the payment logic. |
| `/purchases` | Purchases | Three stat tiles plus payment history and receipts. | Phase 5: becomes **Billing** (payments and invoices) under Orders/Account. |
| `/notifications` | Inbox | Category chips, sort, list with delete. Every item has the same weight. | Phase 6: action-first inbox. |
| `/support` | Chat with us | Duplicates the sidebar chat sheet. | Keep as the full-page fallback (mobile, deep link). |
| `/settings` | Settings | Oversized form fields inside bordered cards; the side tabs are only anchors. | Phase 6: compact, grouped. |
| `/onboarding`, `/login`, `/signup` | Auth and onboarding | **Old dark marketing style** with a red full-width CTA. It doesn't look like the app. | Phase 6: restyle in the new language. |
| `/artwork-studies` (outside the shell) | Artwork concept page | Internal study. | Leave out of the nav. |
| — | Artwork Studio | **No standalone route.** The sidebar link opens the T-shirt Builder at the Artwork section, so it needs a garment. | Phase 4: standalone route on the Asset Workspace. |
| — | Labels & branding | **No standalone route.** It only exists inside the Builder. | Phase 4 (evaluate scope). |
| — | Asset library | Exists as data: `assetLibrary.ts`, IndexedDB plus sync, `ArtworkLibrary` / `ArtworkReuseLibrary`. It has **no page**. | Phase 3: give it a page. |
| — | Brand kit | **Does not exist.** | Phase 3: build a minimal, real version (§8). |
| — | Global search (Ctrl K) | `CommandPalette` exists. | Phase 6: search projects, orders and assets, not only pages. |

**Data model note.** `ProjectFlowType` is `'techpack' | 'packaging' | 'manufacturer'`. There is no `artwork` or `label` project type yet. Standalone Artwork and Labels need either a new flow type or to be stored as asset projects (`AssetProject`). §7 recommends the latter, so the projects table doesn't change.

---

## 2. What's wrong across the platform (the short list)

1. **Exits are hard-coded.** The Builder always goes "back to Products" (`/catalog`) with a full reload, so a user who came from Projects, the dashboard or a notification loses their place. PackagingOnly returns to `/studio`, and Delivery uses `history.back()` with no fallback. There is no unsaved-changes guard on in-app exits.
2. **Two creation front doors.** `/studio` and `/catalog` duplicate each other, and New project lands on a three-card question page that most returning users don't need.
3. **Tools that aren't standalone.** Artwork Studio and Packaging pretend to be tools in the sidebar but really mean "open a garment"; Packaging also runs an older editor.
4. **Inconsistent imagery.** Catalog stock photos, empty order thumbnails and blank tiles sit next to accurate Builder renders on the dashboard.
5. **Visual drift.** Onboarding, auth, PackagingOnly and the manufacturer form are in older styles. Settings and the forms use oversized inputs. Orders and Purchases duplicate actions.
6. **Filters live in component state.** Orders kind/search, Projects tab/sort and Inbox filters reset on Back and can't be linked to.
7. **Phone gets the desktop, shrunk.** Hamburger plus stacked cards everywhere, no bottom navigation, tables squeezed (Orders truncates names to "Premiu…"), and the support chat footer overflows.

---

## 3. Information architecture

### Recommendation: your structure, with three changes

Your sidebar sketch (Home / Create / Projects / Orders / Purchases / Inbox / Workspace / Chat, Help, Settings / workspace switcher) is the right shape: it separates **making**, **managing** and **manufacturing**. Three changes:

1. **Collapse by default; auto-expand only the active section.** Fully expanded, your sketch is about 30 rows and scrolls on a 768 px-tall laptop. Each group header is itself a link to its landing page (Create → New project page, Projects → All projects, Orders → All orders). The chevron is a separate button, and the open/closed state is remembered in `localStorage`. That way nobody *has* to expand anything.
2. **Purchases moves under Orders as "Billing".** Payments and invoices are part of manufacturing. That removes a top-level item that confuses new users ("Purchases" sounds like a shop).
3. **No "Personal" workspace switcher yet.** There are no teams or workspaces in the data model. A switcher with one option is a fake control. Keep the account row; add the switcher when teams exist.

```
CERIGA.                                   [collapse]
[ + New project ]        ← opens the Create sheet (see below)
[ Search          Ctrl K ]

Home
Create              ▸   (children: Garment design · Upload tech pack · From a design ·
                                   Artwork Studio · Packaging · Labels & branding*)
Projects            ▸   (All projects · Drafts · Tech packs · Artwork & assets)
Orders          (3) ▸   (All orders · Awaiting action · In production · Completed · Billing)
Inbox            •

WORKSPACE
Asset library
Brand kit

Chat with us · Help · Settings
[C] Your brand / account                  [log out]
```
`*` appears once Phase 4 ships it; no link to a page that doesn't exist.

**Child routes are real URLs, not just menu entries.** `/projects?type=techpack`, `/orders?status=awaiting` and so on. The sidebar highlights the active child from the URL, and Back restores it.

**Route renames, with redirects so old links work.** `/drafts` → `/projects`; `/studio` → `/create`; `/catalog` → `/create/garment`; `/notifications` → `/inbox`; `/purchases` → `/orders/billing`. Each old path gets a `<Navigate replace>`.

### New project

There are two entry points with different jobs:
- **The New project button opens a compact Create sheet** (a popover on desktop, a bottom sheet on phone). It shows six rows (Garment, Tech pack, From a design, Artwork, Packaging, Labels) plus the four garment bases as small tiles. A returning user who knows what they want gets there in **one click**.
- **`/create`** (the Create header link) is the full page for people who want guidance, with the visual catalog and an explanation of each path. This replaces `/studio`.

---

## 4. Navigation and routing strategy

One small, shared module, `lib/navigation.ts`, plus a hook. No hand-coded destinations in pages.

1. **Every editor gets an explicit origin.** When a link opens an editor it passes `state: { from: { pathname, search, label } }` via a `<EditorLink>` helper. Exiting goes back to `from` (with its filters and search intact). With no `from` (direct URL, refresh, new tab), each editor uses a **declared parent**: garment Builder → Projects (or Create if unsaved); Packaging → Packaging; Artwork → Asset library; Labels → Brand kit.
2. **Four distinct actions, four behaviours:**
   - **Back** (browser or ←): history, unchanged.
   - **Up / parent** (breadcrumb): always the declared parent, never history.
   - **Exit editor** (✕ or "Products ›"): the `from` origin, else the parent. It is guarded by an unsaved-changes check (`useBlocker` plus `beforeunload`), offering Save and exit / Discard / Stay.
   - **Close modal**: never navigates.
3. **The editor breadcrumb shows where you came from:** "Projects / Classic Hoodie", "Home / Classic Hoodie", "Inbox / Order #1042". The label comes from `from.label`.
4. **List state lives in the URL:** tabs, filters, search and sort for Projects, Orders, Inbox and Billing (`useSearchParams`). Scroll position is restored with React Router's `<ScrollRestoration>` keyed by pathname+search.
5. **The Builder deep link supports every section:** `?section=fit|materials|construction|artwork|labels|packaging|order`, and reopening a project resumes at its saved `current_step` (the dashboard already shows that step).
6. **Notifications and search results** link with `from` set to Inbox / the palette's previous page, so ✕ returns there.
7. **Replace the `<a href="/catalog">`** in `BuilderShell` with a router link. This is the only edit inside the Builder shell, and it's coordinated with the Builder work (the header, not the editor).
8. **Regression tests (Playwright):** open from Dashboard, Projects (with a filter), Inbox and a direct URL; exit; assert the destination, filter and scroll. Also browser Back/Forward across editor ↔ list, a refresh inside an editor, and an unsaved-changes prompt.

---

## 5. Standalone editor strategy

**Principle: one engine, several hosts.** The garment Builder, Artwork Studio, Packaging and Labels each get their own route and shell (header, nav, review), and all of them mount the **existing** engines. No second editor.

| Tool | Engine reused | New host | Saved as | Reopen | Quote |
|---|---|---|---|---|---|
| **Artwork Studio** | Asset Workspace (`useAssetWorkspace`, `PrintDesignStudio` with `project` set: free artboard, layers, shapes, type, brush, trace, filters, repeats) | `/artwork/:assetId?` with its own header (name, save, export, "Use on…") and no garment chrome | `AssetProject` (already in IndexedDB with sync) | Asset library, Projects › Artwork & assets | n/a |
| **Packaging** | `PackagingDesigner` plus `PackagingReview` (the new editor in the Builder) | `/packaging/:id?` with a type picker (polybag, mailer, box, tissue, swing tag, as supported), then canvas plus inspector plus review | project `flow_type: 'packaging'` (already exists) | Projects › Packaging | Existing Delivery/quote flow |
| **Labels & branding** | `GarmentLabelsPanel`, `LabelArtworkEditor`, `GarmentLabelsPreview` | `/labels/:id?` with a label-type picker, then dimensions and construction, then artwork, then preview | needs a decision: an asset project of kind `label` (recommended; no schema change) | Brand kit › Labels | Phase 4b, once label quoting exists in the backend |
| **Garment Builder** | unchanged | unchanged | `techpack` | unchanged | unchanged |

**Coordination with the Artwork redesign.** Artwork Studio's host only *mounts* the Asset Workspace; any engine change goes through the Artwork plan. Before starting Phase 4 I'll read the current state of the uncommitted Artwork files (`CanvasPaintControls`, `DrawPaintPanel`, `StudioPageHeading`, `draw-paint.css`) and not touch them.

**"Use on…"** Saving an artwork or label to the library makes it appear in the Builder's existing `ArtworkReuseLibrary` and placement flow. That is the link between the tools; no new transfer mechanism is needed.

---

## 6. Creation and the garment catalog (Phase 2)

- **`/create/garment`:** the four bases as **Builder renders** (the same webp set as the dashboard, one scale, one background family), each with a name, MOQ, lead time and the main options (fits, fabrics). It opens the Builder in one click.
- **Below them, a separate "Made by Ceriga" strip** of real manufactured photos (the joggers, anorak, fleece), clearly labelled as examples, not as bases.
- **Tech pack, From a design and Photo to mockup** each get one card with its real illustration (the tech-pack sheet, the sketch→fleece).
- Remove `/studio`'s "What do you have?" question for returning users; the Create sheet covers it.

## 7. Projects as a workspace (Phase 3)

- **Tabs by type, not by source chip:** All · Garments · Tech packs · Artwork · Packaging · Labels. Status filter (Draft / Finished / In production) and search; everything lives in the URL.
- **Grid and list toggle**, remembered. Grid uses real previews (garment render, artwork thumbnail, packaging render). The list is for people with many projects: name, type, step n/7, edited, order status.
- **Card menu:** Open, Rename, Duplicate, Archive, Delete (with confirm). Duplicate and Archive need small backend support: duplicate is client-side for local and Supabase; archive needs an `archived_at` column (**backend change, flagged**).
- **Each card shows the section it's at** ("Artwork & Graphics · 4/7"); Continue resumes there.
- **Collections/folders: not yet.** They add complexity for little benefit until users have dozens of projects. Revisit after launch data.

## 8. Shared creative ecosystem

- **Asset library page** (`/library`): artwork, logos, uploaded images and saved patterns from the existing asset store, with filters, search, "Open in Artwork Studio" and "Use on a garment".
- **Brand kit** (`/brand`), a minimal but real version: logos (pinned library assets), brand colours (used by every colour picker as a "Brand" row), fonts (uploaded fonts already exist via `FontDropDialog`), and saved labels. **Storage:** start in IndexedDB like assets, syncing via the same path when Supabase is on (**small backend table, flagged**).
- **Not proposed:** saved materials and packaging templates until there's demand; they'd be empty shells.

## 9. Manufacturing (Phase 5)

- **Order detail is organised around "what's next":** a top block shows the current stage, what's needed from you (choose a price / pay / approve sample) and the one primary button. Below that: the product preview (real render or tech-pack cover), quote options side by side (sample vs bulk tiers, unit price, total, lead time), then quantities and the size breakdown (collapsed by default), then shipping, then documents and receipts.
- **The timeline only shows stages the data actually has** (Designing → Review → Quote → Production → Shipping → Delivered), with dates only where the order holds them. No invented percentages.
- **Orders list:** real thumbnails (saved render via `ProjectGarmentPreview`, else the garment icon), status sub-routes, remove the duplicate New project button, and a "Reorder" action that replaces `/studio/manufacturer`.
- **Billing:** payments, invoices and receipts. Keep the export.

## 10. Inbox, settings, support, auth (Phase 6)

- **Inbox:** "Needs action" pinned on top (quotes, payment due, sample to approve), then everything else grouped by day; each row shows its product thumbnail and links into the order/project with `from=inbox`. Unread dot plus the count in the nav. Chips: All · Orders · Projects · Support · System.
- **Settings:** a 640 px column, compact 32 px inputs, sections Profile · Notifications · Units · Delivery · Security · Billing details. Saves per field with an inline "Saved".
- **Help** opens the chat sheet plus links to guides; `/support` stays as the mobile and deep-link page.
- **Onboarding, login, signup:** light, Inter, wordmark, at most two steps, ending on the new-user dashboard.

## 11. Design system consolidation

The tokens are already on `.cx` (type scale, ease). Phase 1 adds and documents in `app-shell.css`:
- **Surfaces:** page `#fff`; stone `#f1efeb`; sage, sand, putty, cloud for imagery tiles only.
- **Radii:** 6 (controls), 10 (inner), 14 (cards).
- **Controls:** 32 px controls (28 px small); one button family `cx-btn` (dark / line / ghost / danger), plus inputs, selects, tabs and chips in one place.
- **Feedback:** status pill (dot plus label; red only for "needs you"); a skeleton set; an empty-state component (one line, one action).
- **Motion:** 150–200 ms ease-out; menus scale from their trigger; reduced motion respected.

Then the shared `cx-*` components are swapped into each page as it's redesigned, rather than in a big-bang restyle.

---

## 12. Adaptive design (built into every phase, not a last step)

| Space | Shell | Content |
|---|---|---|
| ≥1680 (large, ultrawide) | Sidebar 200 | Content capped at 1440; extra width becomes extra columns (four recent projects, an inbox preview pane), never wider cards or text |
| 1280–1679 (laptop) | Sidebar 200 | Tighter vertical rhythm, header ≤56 px, first actionable content above 600 px |
| 1024–1279 (small laptop, landscape tablet) | **Icon rail 56** with flyout groups | Two-column layouts where they still fit |
| 768–1023 (portrait tablet) | Icon rail, or a drawer | Single column with side sheets; 44 px touch targets when `pointer: coarse` |
| <768 (phone) | **Bottom bar: Home · Projects · ＋ · Orders · Inbox**; the ＋ opens the Create sheet; Settings, Help and the library live in a "More" sheet from the avatar | Page-specific layouts (below) |

Page-specific phone layouts:
- **Dashboard:** compact greeting, then a needs-you strip, then the featured project with Continue, then a horizontal Create rail, then a swipeable recent-projects row.
- **Projects:** a two-up grid, with filters in a bottom sheet and the card menu as an action sheet.
- **Orders and order detail:** summary cards; the timeline becomes a vertical, expandable list; quotes become swipeable option cards with a sticky "Pay / Choose" bar.
- **Tables (billing, size breakdown):** the identifier stays sticky and the table scrolls horizontally, since the size breakdown is genuinely tabular and needs precision.
- **Editors:** the Builder already has phone and tablet sheets (`BuilderSheet`, device gate). Standalone hosts reuse that responsive layer.

**Input:** every hover-revealed control (Open chips, card menus) is also visible on `:focus-within` and always visible under `(hover: none)`.

---

## 13. Phases

| Phase | Scope | Risk | Depends on |
|---|---|---|---|
| **1. Shell, navigation, routing** | New sidebar (groups, collapse memory, active child, keyboard), icon rail plus phone bottom bar, Create sheet, `navigation.ts` (origin/parent/exit/guard), URL-driven list state, route renames plus redirects, Builder exit fix, tokens/components consolidated | Medium: touches every page's frame; the editor header link is the only Builder edit | — |
| **2. Creation** | `/create`, `/create/garment` catalog with renders plus a "Made by Ceriga" strip, Builder `?section=` for all sections | Low | 1 |
| **3. Projects and library** | Projects workspace (types, grid/list, menu, resume), Asset library page, Brand kit v1 | Medium: archive/brand kit need small backend tables (flagged) | 1 |
| **4. Standalone editors** | Packaging host (replaces the legacy page), Artwork Studio host, then Labels host | **High**: must coordinate with the in-flight Artwork/Builder work; done one host at a time | 1, 3 |
| **5. Manufacturing** | Order detail rebuild, quote comparison, orders sub-routes, real thumbnails, Billing, reorder | Medium: money; no change to payment logic | 1 |
| **6. Inbox and supporting pages** | Inbox, Settings, Help, search (projects/orders/assets), auth/onboarding restyle | Low | 1 |
| **7. Hardening** | Full viewport matrix (2560 → 360 plus short windows), touch/keyboard passes, a11y audit, image sizes/lazy loading, regression journeys | Low | all |

Phases 2, 3, 5 and 6 are independent once Phase 1 lands, so they can run in parallel sessions on separate files. Phase 4 runs alone.

**Each phase ends with:** typecheck against the baseline, the existing tests, a production build, Playwright before/after shots at the matrix sizes, the journey tests, and no changes to `.claude/`, `docs/builder-audit` or the uncommitted Artwork files.

## 14. Decisions I need from you

1. **Sidebar:** collapsed-by-default groups plus Purchases moved into Orders as Billing, and no workspace switcher until teams exist. OK?
2. **Labels:** stored as reusable library items (no new project type), with quoting later. OK?
3. **Small backend additions:** `archived_at` on projects and a `brand_kits` table. Fine to plan these, or keep Phase 3 to client-only features for now?
