import { execSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import path from 'path'
import { fileURLToPath } from 'url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { garmentFromPhotoPlugin } from './scripts/collar/garment-vite-plugin'
import { customAssetPlugin } from './scripts/collar/custom-asset-plugin'
import { techPackDevPlugin } from './scripts/tech-pack-vite-plugin'
import { assistantDevPlugin } from './scripts/assistant-vite-plugin'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// This checkout is also reachable through a symlink in Downloads. Vite resolves
// module ids to the real path, so root/fs.allow must use the real path too or the
// strict fs check rejects every file and the app renders a black screen.
const projectRoot = realpathSync(path.resolve(__dirname))

/** Figma Make exports use `figma:asset/<hash>.png`; serve matching files from `src/assets/`. */
function resolveFigmaAssets(): Plugin {
  const assetsDir = path.resolve(__dirname, 'src/assets')
  const placeholder = path.resolve(assetsDir, 'figma-placeholder.png')
  return {
    name: 'resolve-figma-assets',
    enforce: 'pre',
    resolveId(id) {
      if (!id.startsWith('figma:asset/')) return
      const file = path.basename(id.slice('figma:asset/'.length))
      const resolved = path.resolve(assetsDir, file)
      if (existsSync(resolved)) return resolved
      return placeholder
    },
  }
}

/** Shown in the account menu: the version people talk about, and the exact build (commit and date) behind it. */
const appVersion = '1.0'
const appBuild = (() => {
  let commit = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7)
  if (!commit) { try { commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { commit = 'local' } }
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })
  return `${commit} · ${date}`
})()

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion), __APP_BUILD__: JSON.stringify(appBuild) },
  // Expose Vercel Supabase integration public keys (NEXT_PUBLIC_*) to the client.
  // Do NOT add bare "SUPABASE_" — that would leak SERVICE_ROLE_KEY into the browser.
  envPrefix: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_GOOGLE_CLIENT_ID', 'VITE_TOOLS_URL', 'VITE_DEV_SUPERADMIN_PREVIEW', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
  server: {
    // Python reads its source on each upload. Temporary processing files and
    // bytecode must not reload the browser and cancel a paid in-flight request.
    watch:{ignored:['**/.sleeve-upload-*/**','**/.garment-upload-*/**','**/scripts/collar/**/*.py','**/scripts/collar/**/__pycache__/**']},
    fs: {
      allow: [projectRoot],
    },
    // Avoid browsers serving a stale localhost HTML/JS shell from another project on the same port.
    headers: {
      'Cache-Control': 'no-store',
    },
  },
  build: {
    chunkSizeWarningLimit: 900,
    // update.html is the phone page of one order: small on purpose, so it shares nothing with the app.
    rollupOptions: { input: { index: path.resolve(projectRoot, 'index.html'), update: path.resolve(projectRoot, 'update.html') }, output: { manualChunks(id) {
      // Vite's lazy-loading helper is used by every page. Left alone, Rollup put it inside pdf-vendor,
      // so every page downloaded the PDF libraries (~740 KB) just to load the helper.
      if (id.includes('vite/preload-helper')) return 'vite-runtime';
      // Prevent worker entry points from leaking their import() into unrelated vendor chunks.
      if (id.endsWith('.worker.ts') || id.endsWith('.worker.js')) return;
      if (!id.includes('node_modules')) return;
      if (['react','react-dom','react-router','react-router-dom','scheduler'].some(name=>id.includes('/node_modules/'+name+'/'))) return 'react-vendor';
      if (id.includes('/@supabase/')) return 'supabase-vendor';
      if (id.includes('/recharts/') || id.includes('/node_modules/d3-')) return 'charts-vendor';
      if (['jspdf','svg2pdf.js','canvg','html2canvas'].some(name=>id.includes('/node_modules/'+name+'/'))) return 'pdf-vendor';
      // Large UI/third-party packages get their own chunk for parallel download + cache reuse.
      if (id.includes('@radix-ui/') || id.includes('/@floating-ui/') || id.includes('/@uiw/')) return 'radix-ui';
    } } },
  },
  // Pre-bundle libraries that are only reached through lazily loaded pages (order detail, QC report, tech pack PDF).
  // Without this, the dev server finds them mid-session, re-optimizes, and answers "504 Outdated Optimize Dep",
  // which breaks the page with "Failed to fetch dynamically imported module".
  optimizeDeps: {
    include: ['jspdf'],
  },
  plugins: [
    resolveFigmaAssets(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
    garmentFromPhotoPlugin(),
    customAssetPlugin(),
    // Tech-pack check with OpenAI while developing. Reads OPENAI_API_KEY from .env.
    techPackDevPlugin(),
    // Ceriga AI design assistant while developing. Reads OPENAI_API_KEY from .env.
    assistantDevPlugin(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
