// The Ceriga AI server function runs on Deno: every file it loads must be named in full (.ts), and stay free of browser code.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { transform } from 'esbuild';
const seen = new Set();
async function visit(file, from) {
  if (seen.has(file)) return;
  assert(existsSync(file), `${from} loads ${file}, which Deno cannot find. Name the file in full, with .ts.`);
  seen.add(file);
  if (file.endsWith('.json')) return;
  // Type-only imports disappear here, as they do when the function is bundled.
  const { code } = await transform(readFileSync(file, 'utf8'), { loader: 'ts', target: 'esnext' });
  for (const [, spec] of code.matchAll(/(?:^|\n)\s*(?:import|export)\b[^;]*?["']([^"'\n]+)["']/g)) if (spec.startsWith('.')) await visit(path.join(path.dirname(file), spec), file);
}
await visit(path.normalize('supabase/functions/ceriga-assistant/index.ts'), 'Supabase');
assert(seen.size < 25, `The AI function loads ${seen.size} files; browser code has probably been pulled in.`);
console.log(`Ceriga AI function: ${seen.size} files, all loadable on the server.`);
