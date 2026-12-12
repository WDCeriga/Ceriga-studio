# Connecting the user side to Supabase

Checked on 12 Dec 2026 against the live project **Ceriga-Studio** (`yzpahvwywvalegsztnif`) and the `maunfacturer-side` branch (`758acad`, 10 Dec). Read-only: nothing in the database was changed.

## What is there today

**Database (live)**
- 96 tables, 3 views (`account_orders`, `account_quote_history`, `platform_worker_orders`), 8 edge functions, 5 private storage buckets.
- Roles in use: `brand` (customers) and `manufacturer`. Superadmins come from `superadmin_emails`.
- Real data: 111 projects from 8 customers, 17 profiles, 14 customer accounts, 3 orders, 4 manufacturers.
- Every table has row-level security. Customers only see their own rows. Factories see orders assigned to them. Superadmin sees everything.

**Code**
- The admin, manufacturer and superadmin portals live on the `maunfacturer-side` branch of this same repo, not in a separate app.
- That branch and ours split on 5 Aug 2026. Since then ours has 141 commits and theirs has 25 (884 files changed). **104 files were changed on both sides**, mostly shared user-side files (orders, notifications, chat, Builder steps, layout).
- Our local app is **not connected to any Supabase project** right now: `.env` has no Supabase URL or key.

## How the user side must talk to the admin side

The admin side does not read customer tables directly. It relies on a fixed set of database functions. The user side has to use the same ones or orders never reach a factory.

| User action | What the admin side expects |
|---|---|
| Place a quote request or order | `create_customer_order(p_input)` (or `customer_create_linked_order` for a repeat or sample-to-bulk order) |
| Read my orders | the `account_orders` view, plus `account_quote_history` |
| Edit an order (while editable) | `patch_account_order(p_order_id, p_patch)` |
| Upload tech-pack files | storage bucket `order-uploads`, path `{user_id}/{order_id}/…` |
| Accept a quote | `submit_order_to_manufacturer(p_order_id, p_option_id)`. No payment is taken yet; `order_payment_controls` switches this. |
| Reject a quote or ask for a new currency | `reject_order_quotation`, `request_currency_requote` |
| Approve a sample | `customer_approve_history_sample`, `customer_order_sample_approval` |
| Confirm delivery | `confirm_order_delivery(p_order_id, p_note)` |
| Notifications | `brand_notifications` and `portal_notifications`, plus `dismiss_portal_notifications` |
| Chat with Ceriga | `start_chat`, `chat_contacts`, `admin_chat_messages` |
| Builder usage stats (superadmin Statistics) | `builder_session_start`, `builder_session_track` |
| Account | `profiles` (role `brand`), `customer_accounts`, `set_account_currency`, `account_language_preference` |
| Saved designs | `projects` table. Same columns as ours. |

## The gaps

1. **Orders and notifications only live in the browser.** In our branch, `src/app/data/userOrders.ts` and `src/app/data/notifications.ts` use localStorage, so nothing a customer orders reaches the admin side. The `maunfacturer-side` branch already rewrote these files on top of the functions above (`src/app/lib/ordersDb.ts` and an async `userOrders.ts`).
2. **Our new features have no tables yet.** These 7 migrations are not in the live database: Brand Kit (`brands`, `brand_items`), Drops, Shares, Artwork Studio projects (`asset_projects`), Tech pack intake (`tech_pack_requests`, `tech-packs` bucket) and AI learning (`ai_lessons`, `ai_traces`). None clash with existing table names.
3. **Saved projects are heavy.** The largest project row is about 4 MB because images are stored inside it. Our new save format keeps images outside the project, so that path needs a storage bucket the customer can write to.
4. **Two copies of the shared files.** Until the two branches are merged, fixing user-side code on one branch breaks the other.

## Recommended order

1. **Merge `maunfacturer-side` into a new branch from ours.**
   - Keep our Builder, Artwork Studio, Brand Kit and new UI.
   - Take their admin, manufacturer and superadmin pages, and their order, notification, chat and tracking data code.
   - Resolve the 104 overlapping files one by one, then build and run every test.
2. **Point the user-side order screens at the real functions:** quote request → `create_customer_order`, checkout → `submit_order_to_manufacturer`, delivery → `confirm_order_delivery`, and the rest from the table above.
3. **Add our 7 migrations to the live database.** They only add new tables, each with owner-only access plus superadmin access to match the existing rules. Run the database's security checks afterwards.
4. **Connect the app:** set `VITE_SUPABASE_URL` and the public key in `.env` and on Vercel.
5. **Test the full loop:**
   - customer places an order;
   - superadmin assigns it to a factory;
   - the factory quotes;
   - the customer accepts;
   - production, QC and delivery.

   Use a test customer and a test factory you create, or rollback-only SQL checks (as the admin side already does). Never use a real customer's data.

## Status, 12 Dec 2026

Done on the live project (yzpahvwywvalegsztnif):
- Our 7 migrations and `202612120001_connect_customer_app` applied. New: tech_pack_requests (+ order_id), brands, brand_items,
  projects.brand_id, ai_traces, ai_lessons, drops, shares (+ get_share), asset_projects; buckets tech-packs and project-images.
  Superadmins can read all of them; factories cannot.
- `supabase/verify_customer_app_e2e.sql` passed: customer order with Builder design and artwork → superadmin assigns →
  factory sees the design → priced → customer submits → factory sees production. Everything rolled back; nothing left behind.
- Saved projects keep large images in the private `project-images` bucket (`<user>/<hash>`), not inside the row.
- Login: demo portals and the demo Google button are hidden when the real database is on.

Still to do by hand (needs your Supabase / Vercel login):
1. Vercel → Project → Settings → Environment Variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon key from
   Supabase → Project Settings → API). Never the service role key.
2. Deploy the tech pack checker and give it the OpenAI key:
   `npx supabase functions deploy tech-pack-intake --project-ref yzpahvwywvalegsztnif`
   `npx supabase secrets set OPENAI_API_KEY=... --project-ref yzpahvwywvalegsztnif`
3. Optional: `VITE_GOOGLE_CLIENT_ID` to turn Google sign-in back on (also enable Google in Supabase Auth).
4. Supabase → Auth → turn on leaked password protection (the only new security warning worth acting on).
