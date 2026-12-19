# Charging readiness

Pricing remains provisional at Richy's request (18 December 2026). The review's plan prices, credit allowances, provider model rates, tax assumptions and discounts are proposals, not production entitlements.

## First layer: usage measurement

Deployed to production on 18 December 2026 after explicit approval; verified with rolled-back synthetic records and endpoint authentication checks:

- `ai_usage_events`: server-owned provider attempts, authenticated user, logical invocation, action, actual model, provider request ID, status, duration, available input/output/cached tokens, generated image count and USD cost estimate.
- Prompts, designs, conversations, images, API keys and provider error bodies are excluded. Existing consent-based `ai_traces` stays separate and unchanged.
- Assistant steps, artwork images, Real view art direction and image edits, and tech-pack analysis/review use the meter. Optional-parameter image retries are separate attempts grouped under one invocation.
- Local assistant testing records the same safe metadata in `node_modules/.cache/ceriga-ai/usage.jsonl`, with a zero UUID identifying local development, never a customer's bill.
- Only the server can write normal customer usage. Superadmins can inspect records and call `admin_ai_usage_summary(14)`. Ordinary accounts cannot read or alter internal costs.
- Unknown usage/pricing remains null. Reports distinguish known cost from unpriced calls: zero known cost does **not** mean free usage. Text-token prices never price image generation. Verified Standard rates now cover the default Astra/Sol models and their long-context tier. For the default image model, a separate conservative estimate prices all input at the higher image-input rate when usage is available; absent usage stays unpriced. Priced rows retain the exact rate snapshot.
- `CERIGA_AI_RATE_CARD` is optional server configuration: JSON keyed by the exact returned model ID with `input`, `cachedInput`, `output` USD per million tokens. Defaults use official public rates checked on 18 December 2026, not the review estimates. Configure overrides only with verified rates for exact model IDs. Budgeted unknown-model requests pause before a provider call. Responses requests explicitly use the Standard/default tier; other reported tiers remain unpriced.
- Logging failures produce a content-free server warning. This observation phase does not charge, block existing tools, grant credits, or claim to be ready for billing.
- Custom garment/part Python jobs now use the protected Cloud Run provider proxy. Legacy OpenRouter remains outside the shared ledger and needs migration or disabling before paid access.

## Before enabling paid access

1. Finish provider coverage, expose internal usage reporting and alert on missing/failed writes. Reconcile recorded usage and model rates with provider invoices for at least two weeks. Reconcile conservative image estimates against invoices before using them to set customer prices.
2. Add billing accounts and authenticated workspace membership. Never trust a browser-supplied workspace ID or let unrelated users spend pooled credits.
3. Build an atomic credit ledger: reserve once before work, settle only on an accepted successful action, release on failure/refusal/cancellation, expire unused reservations, and prevent duplicate or concurrent charges. Provider attempts are cost records, **not** customer charge events; one editing request can contain several model steps and retries.
4. Add subscription grants, monthly renewal/rollover, expiring top-up lots and immutable receipts. Keep existing `profiles.message_credits` separate until an explicit migration policy is agreed.
5. Show a server-issued quote for each action and the available balance, including no-charge reuse. Users must approve the price before paid work starts.
6. Add atomic per-user daily caps and a monthly application spending circuit breaker across all providers, including in-flight reservations. Current Real view counts are not a complete billing or abuse limit.
7. Verify email before a free grant, make the grant unique, add abuse controls and a reviewed disposable-email policy. Email verification alone cannot prove one person or prevent all abuse.
8. Confirm plan prices and limits, implement server-side entitlements (projects, storage, uploads, exports, seats and premium features). Preserve all work on downgrade and define read-only/archive behaviour explicitly. Manufacturing design options stay available as agreed.
9. Integrate Stripe **test mode**: server-created Checkout sessions and price allowlists; verified raw-body webhook signatures; unique event IDs; idempotent and order-safe fulfillment; customer/account mapping; refunds and disputed payments; subscription changes, failed renewals and cancellation; Customer Portal. Never grant credits from a redirect or client payload.
10. Configure and test tax treatment and currency-specific prices with Stripe Tax and appropriate business advice. Configure provider spending alerts and enforceable hard limits separately. Background work is not automatically cheaper; use a documented discounted service only where supported.
11. Test a complete checkout-to-grant-to-use-to-refund cycle, duplicated/out-of-order webhooks, concurrent spending, missing telemetry, expired credits and failed providers. Run a small monitored launch before general charging.

## Deployment

Migration: `supabase/migrations/20261218010000_ai_usage_metering.sql`; fresh schema updated. Deploy the migration before `ceriga-assistant` and `tech-pack-intake`. Both functions still authenticate the user before the metering transport is created. Do not deploy the functions while the table is absent.

The initial production migration was paused by automatic approval review because `apply_superadmin_access()` refreshes RLS/grants across public tables. Richy explicitly approved deployment; the logging table and both endpoints are now deployed and verified. No paid AI test or customer charging was enabled.

Offline checks: `node scripts/test-ai-usage.mjs`, `node scripts/test-ai-usage-db.mjs`, `node scripts/verify-tech-pack-openai.mjs`, `node scripts/verify-design-spec-ai.mjs`, `node scripts/typecheck.mjs`.

References: [Stripe webhooks](https://docs.stripe.com/webhooks), [subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks), [Stripe Tax](https://docs.stripe.com/tax), [OpenAI spend limits](https://developers.openai.com/api/docs/guides/spend-limits).


## Credit balances, refunds and limits (second layer)

- Personal accounts only; workspace pooling still needs a customer-workspace membership model. The authenticated server determines the owner, never the browser. Existing `profiles.message_credits` is untouched; no free grant or purchased credit has been invented.
- `ai_credit_accounts`, expiring `ai_credit_grants`, reservations, grant allocations and audit events provide available/reserved/monthly-used balances. `ai_credit_balance()` and `set_ai_spending_limits()` are owner-bound RPCs; the account page is `/settings/ai-usage`, linked from the account menu.
- Charging requires both global and account-level enablement. Both default off. All action credit prices start null, not the provisional review values. Even if enabled accidentally, a positive charge requires explicit client price acknowledgement; the present UI does not send one.
- Reservations and settlements are atomic, use one global-then-account lock order, and are idempotent by account/request UUID. Provider attempts share the reservation's invocation ID. Duplicates do not call the provider again. Credits are allocated from the earliest-expiring available grants.
- Failed/refused/cancelled or provider-free actions release their credits. Completed actions can be refunded once by a superadmin. Refunds restore the original grants, including their original expiration, rather than creating fresh credits.
- Holds expire after 15 minutes; balance reads and new actions reap expired holds. Uncertain provider spend remains conservatively budgeted even when customer credits are released. Credit refunds do not refund the provider's cost.
- Atomic daily limits cover the instrumented endpoints: 200 assistant model steps, 40 artwork images, 20 Real view sides, 20 tech-pack analyses, 60 answer reviews and 60 submission checks per UTC day. Failed attempts count too. These are safety caps, not paid-plan entitlements. Real view no longer trusts editable customer render counts for enforcement. Users may set a lower combined daily cap, including 0 to pause AI.
- Users may set a monthly credit cap. Optional per-account and global USD app budgets count active reservations (including prior-month in-flight work), known spend and conservative bounds for unknown spend. Budgeted actions fail closed if no positive per-action cost bound is configured. After Richy delegated the choice, the initial app-wide budget is $50 USD/month, editable at Superadmin Settings → Operations. Changes are audited and use stale-edit protection. Priced estimates receive 25% budget headroom; unknown costs keep their conservative reservation. Default bounds are $20 per assistant step, $2 per artwork image, and $25 per Real view/tech-pack action, covering the present Standard-tier model/output limits and retry headroom. These conservative bounds are accounting safeguards, not customer prices or exact invoices. Reassess them whenever model/request limits change.
- Manual grants and refunds use superadmin-only RPCs; the app has not added Stripe-funded grants. A source reference cannot issue credits twice or be reused with different values.
- Internal provider steps are not customer charge events. The customer-request layer below groups them behind one accepted quote. Legacy OpenRouter, workspace pooling (if offered), provider-wide caps, agreed prices and Stripe lifecycle handling remain launch requirements.
- A monetary safety bound must cover every model step, image and automatic retry in that action. Provider limits remain a separate required safeguard. Unpriced image calls are not presented as zero cost.

Second-layer tests: `node scripts/test-ai-credits-db.mjs` and `node scripts/test-ai-credits-edge.mjs`. They use synthetic users, credits and provider responses; no paid AI calls are made. Production credit tests must roll back all fixture data and never enable charging for real accounts.


Budget references checked 18 December 2026: [OpenAI Standard/long-context prices](https://developers.openai.com/api/docs/pricing), [Astra input/output limits](https://developers.openai.com/api/docs/models/gpt-6.2-astra), [Sunburst input modality rates](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst). The app budget covers only instrumented endpoints, does not configure the provider account's own limit, and must not be presented as an exact invoice or an all-provider guarantee.


Normal localhost assistant use now follows the authenticated production route when Supabase is configured, so it shares account credits and limits. `VITE_USE_LOCAL_AI=1` is an explicit developer-only opt-in for local provider calls; those explicitly opted-in developer calls and legacy OpenRouter calls remain outside the app budget. Photo/custom-part jobs now use the protected production tools host (see below). The $50 setting is not represented as a provider-wide hard account cap.


Deployment status (18 December 2026): both credit migrations and the $50 budget are applied to production. The updated `ceriga-assistant` and `tech-pack-intake` endpoints are deployed. Rolled-back production verification covered balances, server-only reservation, duplicate protection, settlement, failure release, refunds, daily pause and cross-account isolation. A separate read confirmed global charging is false and no credit grants were issued. All new AI tests used synthetic responses, not paid provider requests.

Optional UI regression: `npm run test:credits:browser` checks desktop/phone previews and saved limits with synthetic data. Set `CERIGA_PLAYWRIGHT_MODULE` to the installed Playwright module if needed, and `CERIGA_CHROME` for a custom browser binary.


### Photo/custom-part tools protection (18 December 2026)

Upload stage policies are deployed with unset prices, charging off, and the existing $50 monthly app budget.
The Node/Python tools now use a per-stage loopback provider proxy, verified account identity, lazy reservations,
shared attempt metering, cancellation/error release, owner-bound isolation tokens and an eight-attempt ceiling.
Local/cache-only stages remain free. Reconstruction, region analysis and isolation confirmation are separate
processing stages for daily caps; intermediate isolation previews release customer credits. Credit pricing for
an entire multi-stage upload must be agreed before activating charging. Unknown costs retain budget headroom.

The tools Dockerfile includes the new protection. Hosting requires a server-only SUPABASE_SERVICE_ROLE_KEY.
Production deployment is verified in Google Cloud Run project `ceriga-tools`, service `ceriga-tools`, region
`europe-west1`. The server credential is held in Google Secret Manager and read by the existing runtime service
account; no credential is embedded in the image or browser. Revision `ceriga-tools-credits-0cc8e31` passed health
checks and both real upload routes rejected a temporary account with a zero daily AI limit before any provider
call. Provider usage events remained empty, the synthetic account was removed, charging stayed off and the
monthly app budget stayed $50. The verified revision received 100% of traffic through LATEST routing.
The GitHub deployment updates the image while preserving the runtime secret configuration.
Production URL: https://ceriga-tools-c6xw7b3eaa-ew.a.run.app .


### One-request billing and price consent

Migration `20261218050000_ai_customer_requests.sql` adds owner-bound price quotes, explicit acceptance,
customer-request history and service-only completion. Charging flags are preserved and all new request prices
start unset. Preview quotes are 0 credits; the browser never chooses a price or claims successful billing.
A changed/expired quote must be reviewed again. Quotes are limited to 30 open reviews and 200 per hour per account.

Credits are held once, lazily before the first provider call, using a billing-only parent reservation. Internal
provider calls retain individual budget reservations and usage logs, but their customer credit cost is zero.
Parent holds reserve no provider budget, so spend is counted once through the child reservations. The browser
cannot invoke the service-only reservation/completion functions. Legacy paid requests without an accepted
customer quote are refused. No Stripe charge, allowance or paid entitlement is enabled by these changes.

An assistant reply shares its quote across model steps, generated artwork and custom-part tools; only the
server-observed final reply settles it. Standalone images and Real view settle after a successful result.
Custom-part isolation and confirmation reuse the same request; cancelling or expiring an isolation releases
the hold. A paired front/back import receives one quote (the server computes the total from the approved views)
and settles only after both views finish. Views are processed in sequence to avoid reserving two conservative
provider ceilings at once. Tech-pack cache-only work completes free. Any request with no provider attempt is
free; a completed request with some AI work uses its fixed approved price. Failures/stops release the parent.

Parent requests expire after 60 minutes; individual provider holds retain the 15-minute safety expiry.
Customer daily counts and credit history exclude the internal child steps. Raw provider safety caps remain
separate. Duplicate generations and parallel assistant steps cannot reuse a customer request for extra outputs.

The shared price-review interface covers assistant requests, Real view, artwork generation, custom parts,
photo imports and tech-pack actions. It displays the server price and balance, with explicit free-preview,
insufficient-balance, expiry, refresh and cancellation states. The app keeps manufacturing/design controls
unchanged. Team pooling, financial refunds, final pricing and paid-plan restrictions are separate work.

Checks: `test-ai-customer-requests-db.mjs`, `test-ai-price-consent.mjs`, `test-ai-credits-edge.mjs`,
`test-tools-upload-lifecycle.mjs`, and `npm run test:ai-price:browser`. Paid-price fixtures run only in the isolated
test database. Browser checks use synthetic quotes; no paid AI calls are needed.


### Credit prices (18 December 2026)

Migration `20261218070000_ai_credit_prices.sql` sets a price on every customer request. Charging stays off, so
every quote is still a free preview until both the global and the account switch are enabled. One credit covers
up to $0.025 of provider cost (the pricing review's rule).

| Request | Credits | Cost basis |
| --- | --- | --- |
| Real view, one side | 15 | Measured about $0.10 a side (two runs); review ceiling $0.375 |
| AI artwork image | 6 | About $0.13 |
| Custom AI part | 14 | About $0.25–$0.35 |
| Ceriga AI request | 8 | GPT-6.2 Astra, about $0.19 |
| Garment from a photo, per view | 60 | Several reads, drawings and region passes, $0.80–$1.50 |
| Find garment parts, one view | 10 | Region pass |
| Support chat | 0 | Free models |
| Tech-pack analysis, review, submission check | 0 | Tech packs lead to production orders; still capped daily |

Internal provider steps stay unpriced and cannot charge on their own. Only Real view has measured usage so far;
re-check every price against two weeks of `ai_usage_events` before switching charging on.
Test: `node scripts/test-ai-credit-prices.mjs`.

### Customer billing screen (18 December 2026)

Settings → Credits & usage (`/settings/ai-usage`) reads one owner-bound function, `ai_billing_overview()`
(migration `20261218080000_ai_billing_overview.sql`): balance, credits held, used and refunded this month, the next
credits to expire, every price with today's use against its daily limit, each AI request with its outcome and charge,
credits added (plan, top-up, welcome) and the customer's own limits. Provider costs, prompts, internal steps and grant
references are never returned. Server limit messages are shown in plain words in the price dialog with a link to this
page. Test: `node scripts/test-ai-billing-overview.mjs`.

### Billing failure cases (19 December 2026)

`node scripts/test-ai-billing-failures.mjs` runs the real `ceriga-assistant` function against a test database with
charging on: single charge, no charge on replay, provider failure, cancel during work, expiry during work, two approved
requests with credits for one, accepting without credits, a personal monthly limit, matching history, no stuck holds.
It found that a request cancelled while the provider was working still returned its result for free; the shared edge
credit helper now withholds the result when the hold or request has ended (`supabase/functions/_shared/aiCredits.ts`).
Known limits: streamed chat text already sent cannot be withdrawn (at most one free step), and the tools server under
`scripts/collar` streams provider responses straight through and has the same gap for custom parts and photo uploads.

### Stripe in test mode (19 December 2026)

Plans (Creator €22 / 350 credits, Studio €59 / 1,000, Brand €149 / 2,500, monthly; Studio and Brand carry one month over)
and top-ups (100 / €7, 500 / €29, 1,500 / €75, valid 12 months) live in `billing_products`
(migration `20261219090000_stripe_billing.sql`). Prices include VAT (`tax_behavior=inclusive`).
- `billing` edge function: Stripe Checkout for a plan or top-up, and the Stripe customer portal. The browser names only a
  product code. Requires a verified email. Return links only point back at Ceriga.
- `stripe-webhook` edge function (`verify_jwt=false`, authenticated by Stripe-Signature): paid top-ups and every paid plan
  invoice add credits once per Stripe reference; subscription events keep the plan status current; out-of-order events
  are ignored; test-mode setups ignore live events.
- Live keys are refused unless `STRIPE_LIVE_ENABLED=1`. Buying credits does not switch AI charging on.
- Test: `node scripts/test-stripe-billing.mjs`.

To switch on in test mode: set Supabase secrets `STRIPE_SECRET_KEY` (sk_test_...) and `STRIPE_WEBHOOK_SECRET`, deploy
`billing` and `stripe-webhook`, and add a Stripe test webhook to `.../functions/v1/stripe-webhook` for
`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid` and
`customer.subscription.created/updated/deleted`. Turn on the customer portal in Stripe (test mode).

Not done yet: refunds and chargebacks do not remove credits; plan switching relies on the Stripe portal; yearly plans;
the free plan's monthly 25 credits; Stripe Tax for other EU countries; GBP and USD prices.
