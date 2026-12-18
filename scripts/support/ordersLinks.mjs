// The real src/app/lib/ordersLinks.ts, for tests that load single components with their imports supplied by hand.
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const loaded = { exports: {} };
new Function('module', 'exports', (await transformWithEsbuild(await readFile('src/app/lib/ordersLinks.ts', 'utf8'), 'links.ts', { format: 'cjs' })).code)(loaded, loaded.exports);
export const ordersLinks = loaded.exports;
