# Ceriga tools server

Runs the photo tools that need Python, OpenCV and potrace (garment import from a photo or drawing, custom
collar / sleeve / pocket / hood uploads). Vercel and Supabase functions cannot run these, so they live here.

The server mounts the same handlers the Vite dev server uses (`scripts/collar/garment-vite-plugin.ts`,
`scripts/collar/custom-asset-plugin.ts`). It refuses requests from other sites (`TOOLS_ALLOWED_ORIGINS`) and from
anyone without a signed-in Supabase session.

## Host it (Google Cloud Run)

Cloud Run → Deploy container → "Continuously deploy from a repository" → Cloud Build, GitHub
`WDCeriga/Ceriga-studio`, branch `codex/connect-supabase` (later `main`), build type Dockerfile,
source location `/Dockerfile.tools`.

- Current production: project `ceriga-tools`, service `ceriga-tools`, region `europe-west1`. Allow unauthenticated invocations at the Cloud Run layer; the server checks Supabase sign-in itself.
- Container port 8080, memory 2 GiB, 2 CPU, request timeout 3600 s, maximum concurrent requests 2,
  minimum instances 0, maximum instances 5, session affinity on (the sleeve tool's confirm step must reach the same copy)
- Variables:
  - `SUPABASE_URL` = `https://yzpahvwywvalegsztnif.supabase.co`
  - `SUPABASE_ANON_KEY` = the anon (public) key
  - `SUPABASE_SERVICE_ROLE_KEY` = server-only Supabase service-role key, supplied through Secret Manager. Never use a `VITE_` variable for this key.
  - `OPENAI_API_KEY` = the OpenAI key (better: a Secret Manager secret)
  - `TOOLS_ALLOWED_ORIGINS` = the site addresses, comma separated, `*` allowed in a host name,
    e.g. `https://ceriga.com,https://*.vercel.app`
- Then add `VITE_TOOLS_URL` = the service URL (no trailing slash) in Vercel and redeploy.

Check: `https://<service URL>/health` answers `{"ok":true,"spendingProtectionConfigured":true}` when the server credential is configured. This is a configuration check; verify an authenticated zero-limit account is blocked before provider work when changing deployment settings.

`railway.json` is kept for Railway, which builds the same Dockerfile.

## Run it locally

`npm run tools` builds `dist-tools/server.mjs` and starts it on port 8080. Set the variables above, plus `PYTHON`
and `POTRACE` if they are not on the PATH. While developing you don't need it: `npm run dev` answers the same
`/api/...` routes itself.

## Credit and spending protection

The shared upload handlers authenticate the owner themselves, including local Vite requests. Set the Supabase
URL, anon key and service-role key on the trusted Node host. Python receives only a temporary loopback proxy
address and a placeholder provider key. It cannot directly use the provider or database credentials.

Each uncached custom-part or photo processing stage reserves against `custom_part` / `photo_to_mockup` before
its first provider call. The SQL migration is `20261218040000_ai_upload_policies.sql`. Both prices are unset;
charging stays disabled. If paid pricing is enabled later, these routes refuse unacknowledged prices.

Input detection that stays local, trace-only work and cache hits make no reservation. Reconstruction and the
later construction-region pass are separate stages in the account's daily limits. Isolation previews release
customer credits; confirmation is a new processing stage. Actual provider costs from every stage still count.
An isolation token is bound to the authenticated owner. It cannot be resumed or deleted by another account.

A stage allows at most eight provider attempts, one image per image request, and a 13-minute protected session
(shorter than the ledger hold). All attempts are metered against the same reservation. Provider failures,
cancellation and incomplete output release customer credits; unknown costs keep the conservative budget bound.
The stage's $25 budget reservation is an estimate, not a provider-enforced dollar cap. Model prices must be
configured and the OpenAI project should retain its own spending controls. No extra image generation is used
for verification tests. Existing high-quality image settings are preserved.

Deploy this Dockerfile and configure the service-role secret before enabling the updated frontend. Without
billing configuration the provider call fails closed. `CERIGA_ALLOW_UNMETERED_AI=1` is an explicit offline/CLI
developer escape hatch only; do not set it on production. The upload handlers always supply a protected proxy.


## One-request price approval

New clients send `X-Ceriga-Customer-Request-Id` from a server-issued, accepted quote. The tools host binds it
to the verified Supabase owner, validates the operation/view on every paid stage, and reserves customer credits
once for the complete request. Each provider stage still receives its own budget reservation and safe usage log.
The parent reservation is credit-only and cannot be used as an unbudgeted provider call. A front/back batch
shares one approval and completes after every approved view. Custom-part isolation retains its approved request;
confirmation from a different request/account is rejected. Expiry and explicit discard release the parent hold.
Assistant-driven custom parts borrow the assistant's request and do not show a second price review.

Apply migration `20261218050000_ai_customer_requests.sql` before deploying this tools version. The old preview
client remains usable with charging off; it cannot start a positive paid action by sending a numeric price.
Customer charging remains off until prices and the rest of the paid launch requirements are agreed.
