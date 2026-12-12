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

- Region `us-east4` (next to Supabase in us-east-1), allow unauthenticated invocations (the server checks sign-in itself)
- Container port 8080, memory 2 GiB, 2 CPU, request timeout 3600 s, maximum concurrent requests 2,
  minimum instances 0, maximum instances 5, session affinity on (the sleeve tool's confirm step must reach the same copy)
- Variables:
  - `SUPABASE_URL` = `https://yzpahvwywvalegsztnif.supabase.co`
  - `SUPABASE_ANON_KEY` = the anon (public) key
  - `OPENAI_API_KEY` = the OpenAI key (better: a Secret Manager secret)
  - `TOOLS_ALLOWED_ORIGINS` = the site addresses, comma separated, `*` allowed in a host name,
    e.g. `https://ceriga.com,https://*.vercel.app`
- Then add `VITE_TOOLS_URL` = the service URL (no trailing slash) in Vercel and redeploy.

Check: `https://<service URL>/health` answers `{"ok":true}`.

`railway.json` is kept for Railway, which builds the same Dockerfile.

## Run it locally

`npm run tools` builds `dist-tools/server.mjs` and starts it on port 8080. Set the variables above, plus `PYTHON`
and `POTRACE` if they are not on the PATH. While developing you don't need it: `npm run dev` answers the same
`/api/...` routes itself.
