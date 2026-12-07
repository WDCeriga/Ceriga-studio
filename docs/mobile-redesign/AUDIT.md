# Ceriga mobile UX audit and proposed direction

Captured in Playwright at 390 × 844 on 7 Dec 2026, against the current build. The concepts are in [concepts.html](concepts.html), with a rendered image in `concepts.png`. **Nothing in the concepts is built yet.** This document is for approving the direction first, as the brief asks.

## 1. What the phone experience is today

| Area | Finding | Kind of problem |
|---|---|---|
| Home | A returning customer gets the desktop featured-project card stacked vertically. The garment preview sits in a tall, mostly empty panel and pushes everything else below the first screen. "Needs your attention" is a full-width table. The Create cards are full width, one per row, so only about 1.5 fit on a screen. | Stacked desktop layout, oversized |
| Home, new customer | Opens with a grey notice: "Garment, artwork and packaging design open on iPad or computer". The first thing a new customer reads is what they *can't* do. | Missing mobile capability |
| Navigation | The tab bar is right (Home · Projects · + · Orders · Inbox). The hamburger opens the desktop sidebar unchanged: New project, Search **Ctrl K**, then Home, Create, Projects, Orders and Inbox, which repeat the tab bar, then Brand Kit, Asset Library, Chat and the profile. | Duplicated navigation, desktop-only hints |
| Create sheet (+) | Offers only "Upload a tech pack" and "From a design", then repeats the iPad notice. | Missing mobile capability |
| Builder, Packaging, Labels, Artwork Studio | Blocked on phones: "needs a window at least 768 pixels wide" or a redirect back to Create. | Missing mobile capability |
| Projects | Search, tabs and two native selects take most of the first screen. Cards are full width, so one project per screen. The tab row overflows. | Oversized, poor density |
| Orders | Four KPI tiles fill the first screen before any order. Each order card puts three actions in one row ("Choose a price", ···). | Poor hierarchy |
| Inbox | Four KPI tiles again, then a "Message us" button competing with the title. | Poor hierarchy |
| Brand Kit | One long settings-style column. Reaching a specific colour or logo means scrolling the whole kit. | Stacked layout |
| Settings | Seven tabs in an overflowing row, and every field of a section on one long page. | Desktop form on a phone |
| Resources | A large dark hero card with a placeholder illustration takes most of the first screen. | Oversized decorative surface |
| Type | Page titles are 22–24 px, which is right, but the Home greeting renders at 28 px and card titles at 16 px. Bring the greeting to 24 px and card titles to 14–15 px. | Oversized in places |
| Fixed elements | Ceriga only renders three fixed elements on a phone: the top bar, the off-screen drawer and the tab bar. No horizontal overflow on any page tested. | OK |

### The floating black circle

Ceriga does not render it. No floating circular control exists in the app on any page captured. On an iPhone, a dark translucent circle that floats on the right edge over every app is almost always **AssistiveTouch** (Settings › Accessibility › Touch › AssistiveTouch), or a screen-recording or remote-debugging tool. Please check that setting. If it still appears with AssistiveTouch off, send a screenshot and I'll trace it.

## 2. Proposed mobile system

- **Type:** page title 24/600; section 16/600; card title 13–15/500; body 14; supporting 12–12.5; tab labels 10.5–11/500. Inter only, nothing heavier than 600.
- **Spacing:** 16 px page gutter; 8 px between grid tiles; 22 px above section headings. No empty hero panels.
- **Surfaces:** grey tiles (`#f3f2ef`) and hairline outlines; red only for money due, unread and the Review action.
- **Touch:** 44 px minimum for primary actions; 36–40 px for secondary icons with 8 px spacing.
- **Sheets:** one bottom-sheet component with a grabber, swipe-to-dismiss, scroll lock, safe-area padding, and Escape and a close control as non-gesture alternatives. Three snap points where it holds an inspector: collapsed, half, full.
- **Viewport:** `100dvh` and `env(safe-area-inset-*)` throughout. The tab bar reserves its height at the bottom of every page, so the last item is never covered. The chat composer is pinned with `interactive-widget=resizes-content`, so the keyboard pushes it up instead of covering it.
- **Motion:** sheet and menu transitions of 200–260 ms on transform only; press feedback via scale(.97); all of it off under reduced motion.

## 3. Patterns per workflow (see concepts 1–8)

1. **Home:** a compact horizontal Continue card (real saved preview, edited time, current section, 7-step progress, Continue designing). Needs-you items scroll sideways. Create is a 2-column photo grid with one wide hero tile. A first visit opens on the four bases.
2. **Navigation:** keep the five tabs. The hamburger is replaced by an **account sheet** opened from the profile photo in the top bar, holding only what the tabs don't: Workspace (Brand Kit, Asset Library, Artwork Studio), Learn & support (Resources, Help, Chat with us) and Account (Settings, Billing, Sign out). No Ctrl K on touch.
3. **Create (+):** a bottom sheet with every workflow (Garment design, Tech pack, From a design, Artwork, Labels and packaging), and no iPad notice.
4. **Projects:** a 2-column grid of real previews with a status pill, a search field and a filter sheet. ··· on each card, with long-press as a shortcut.
5. **Orders:** tabs by what you need to do (Needs you, In production, Done, Tech packs). Money actions are full width and state the amount. Production shows a 5-stage bar with the latest sample photos inline. Quote comparison becomes stacked price cards with the chosen quantity highlighted, not a wide table.
6. **Inbox:** a compact message list with unread dots and order or project chips, opening a dedicated message screen. Chat becomes full-screen with a keyboard-safe composer.
7. **Brand Kit and Asset Library:** a swipeable category strip (Logos, Colours, Type, Artwork, Labels, Packaging) over a visual grid. Tapping an item opens a full-screen preview with an edit sheet.
8. **Settings:** an overview list linking to dedicated screens (Profile, Workspace, Notifications, Units, Delivery, Billing, Account & security).
9. **Resources and Help:** Resources becomes a learning feed with thumbnails, categories and search. Help is search-first with short answers, plus Chat as the escalation.

## 4. Creative tools on phones

This uses the same engines and the same saved documents as desktop, with no separate mobile editor. A project saved on a phone opens on desktop, and vice versa.

| Tool | On a phone | Notes |
|---|---|---|
| Garment Builder | Full-screen garment, compact top bar (back, name, undo, redo, Review), sections as a swipeable strip in a 3-height bottom sheet, swipeable swatches and fabrics, floating Front/Back, pinch-zoom and pan. Measurement tables and grading open full-screen. | The Builder already has a tablet layout and a `phone` device type. The phone sheet is a new presentation over the same state. |
| Artwork Studio | Canvas first. A contextual bar that changes with the selection (text, shape, image). A bottom tool rail (Text, Shapes, Draw, Images, Effects, Layers). Full-screen font browser and effects gallery. 44 px handles. | Same engine. **Limit to check:** heavy filters and trace on large images may be slow on older phones; those run on demand with progress, not live. |
| Labels and Packaging | Their own phone layouts: product picker, then the preview with a face switcher (front, back, sides), and a bottom sheet for size, material, colour and artwork. Saving and quote requests work the same as desktop. | They currently refuse under 768 px; the gate moves to a layout switch. |
| Pen tool and precise vector editing | Supported, with numeric fields for exact values. Point-by-point path editing is workable but slower than with a mouse, so we'll say so in the tool rather than hide it. | |

## 5. Plan once approved

1. Build the shared phone layer: sheet component, top bar with account sheet, tab bar spacing, type scale, safe areas and viewport units.
2. Home (both states), the Create sheet, Projects and Orders, which are the screens in the concepts.
3. Inbox and chat, Brand Kit, Asset Library, Settings, Resources and Help, auth and onboarding.
4. Builder phone layout; then Labels and Packaging; then the Artwork Studio phone layout.
5. Checks at 320, 360, 375, 390, 393, 414, 430 and 440 wide, iPad portrait and landscape, landscape phones and short windows, via Playwright journeys. Desktop and tablet are verified unchanged after each step.

**Needs a real device** (Playwright can't reproduce these): Safari's address bar collapsing, keyboard overlap in chat and forms, swipe-to-dismiss feel, pinch-zoom on the garment canvas, and performance on an older iPhone.
