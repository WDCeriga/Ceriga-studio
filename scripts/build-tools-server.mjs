// Bundles server/tools into dist-tools/server.mjs. The tool handlers locate their Python scripts from their own
// file location, so import.meta.url inside them is pointed back at scripts/collar.
import { build } from 'esbuild';
await build({
  entryPoints: ['server/tools/index.ts'],
  outfile: 'dist-tools/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  alias: { vite: './server/tools/vite-shim.ts' },
  define: { 'import.meta.url': '__collarUrl' },
  banner: { js: "const __collarUrl = new URL('../scripts/collar/garment-vite-plugin.ts', import.meta.url).href;" },
  logLevel: 'info',
});
