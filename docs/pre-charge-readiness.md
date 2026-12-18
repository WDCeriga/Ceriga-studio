# Charging readiness

Pricing remains provisional at Richy's request (18 December 2026). The review's plan prices, credit allowances, provider model rates, tax assumptions and discounts are proposals, not production entitlements.

## First layer: usage measurement

Implemented in this change, pending approval for production deployment:

- `ai_usage_events`: server-owned provider attempts, authenticated user, logical invocation, action, actual model, provider request ID, status, duration, available input/output/cached tokens, generated image count and USD cost estimate.
- Prompts, designs, conversations, images, API keys and provider error bodies are excluded. Existing consent-based `ai_traces` stays separate and unchanged.
- Assistant steps, artwork images, Real view art direction and image edits, and tech-pack analysis/review use the meter. Optional-parameter image retries are separate attempts grouped under one invocation.
- Local assistant testing records the same safe metadata in `node_modules/.cache/ceriga-ai/usage.jsonl`, with a zero UUID identifying local development, never a customer's bill.
- Only the server can write normal customer usage. Superadmins can inspect records and call `admin_ai_usage_summary(14)`. Ordinary accounts cannot read or alter internal costs.
- Unknown usage/pricing remains null. Reports distinguish known cost from unpriced calls: zero known cost does **not** mean free usage. Text-token prices never price image generation. Priced rows retain the exact rate snapshot.
- `CERIGA_AI_RATE_CARD` is optional server configuration: JSON keyed by the exact returned model ID with `input`, `cachedInput`, `output` USD per million tokens. Configure only verified rates; no assumptions from the review are hardcoded.
- Logging failures produce a content-free server warning. This observation phase does not charge, block existing tools, grant credits, or claim to be ready for billing.
- The full custom garment/part Python pipeline and legacy OpenRouter endpoint still need authenticated central metering. Local Python logs are not yet a billing source.

## Before enabling paid access

1. Finish provider coverage, expose internal usage reporting and alert on missing/failed writes. Reconcile recorded usage and model rates with provider invoices for at least two weeks. Image modality rates need their own verified estimator; they currently remain unpriced.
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

Production migration was blocked by automatic approval review because the required existing `apply_superadmin_access()` helper refreshes RLS/grants across all public tables. No deployment workaround was attempted. Production deployment needs explicit user approval; no live billing or paid AI test has been enabled.

Offline checks: `node scripts/test-ai-usage.mjs`, `node scripts/test-ai-usage-db.mjs`, `node scripts/verify-tech-pack-openai.mjs`, `node scripts/verify-design-spec-ai.mjs`, `node scripts/typecheck.mjs`.

References: [Stripe webhooks](https://docs.stripe.com/webhooks), [subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks), [Stripe Tax](https://docs.stripe.com/tax), [OpenAI spend limits](https://developers.openai.com/api/docs/guides/spend-limits).
