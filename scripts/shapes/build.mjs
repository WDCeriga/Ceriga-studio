// Draws the shape library: node scripts/shapes/build.mjs
import { writeFileSync } from 'node:fs';
import { DRAWINGS } from './drawings.mjs';
import { draw } from './kit.mjs';
const rows = DRAWINGS.map(([id, label, family, size, make]) => { const art = draw(make(), size); return `  [${[id, label, family].map(v => JSON.stringify(v)).join(', ')}, [${art.size}], ${JSON.stringify(art.d)}],`; });
writeFileSync('src/app/components/builder/artwork-engine/geometry/shapes/drawn.ts', `// Made by scripts/shapes/build.mjs from scripts/shapes/drawings.mjs. Change the drawings there, not here.\nexport const DRAWN_SHAPES: [id: string, label: string, family: string, size: [number, number], path: string][] = [\n${rows.join('\n')}\n];\n`);
console.log(rows.length, 'shapes,', rows.join('').length, 'characters');
