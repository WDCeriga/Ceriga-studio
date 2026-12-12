# Ceriga tools server

Runs the photo tools that need Python, OpenCV and potrace (garment import from a photo or drawing, custom
collar / sleeve / pocket / hood uploads). Vercel and Supabase functions cannot run these, so they live here.

The server mounts the same handlers the Vite dev server uses (`scripts/collar/garment-vite-plugin.ts`,
`scripts/collar/custom-asset-plugin.ts`). It refuses requests from other sites (`TOOLS_ALLOWED_ORIGINS`) and from
anyone without a signed-in Supabase session.

## Host it (Railway)

1. railway.com → sign in with GitHub → New Project → Deploy from GitHub repo → `WDCeriga/Ceriga-studio`.
   `railway.json` makes it build `Dockerfile.tools`.
2. Variables:
   - `SUPABASE_URL` = `https://yzpahvwywvalegsztnif.supabase.co`
   - `SUPABASE_ANON_KEY` = the anon (public) key
   - `OPENAI_API_KEY` = the OpenAI key
   - `TOOLS_ALLOWED_ORIGINS` = the site addresses, comma separated, `*` allowed in a host name,
     e.g. `https://ceriga.com,https://*.vercel.app`
3. Settings → Networking → Generate Domain.
4. In Vercel add `VITE_TOOLS_URL` = that address (no trailing slash) and redeploy.

Check: `https://<address>/health` answers `{"ok":true}`.

Give it at least 2 GB of memory: tracing a garment uses OpenCV and SciPy on large images.

## Run it locally

`npm run tools` builds `dist-tools/server.mjs` and starts it on port 8080. Set the variables above, plus `PYTHON`
and `POTRACE` if they are not on the PATH. While developing you don't need it: `npm run dev` answers the same
`/api/...` routes itself.
