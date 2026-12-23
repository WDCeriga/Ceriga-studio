import { cropImage } from './transport';

/** An idea the AI made up for this one request. There is no list of styles behind it. */
export type CreativeIdea = { name: string; idea: string; sketch: string; image?: string };

/* What this person has been shown and liked, so new ideas go somewhere new and taste builds up over time. */
const STORE = 'ceriga.ai.ideas.v1', SHOWN = 60, LIKED = 24;
type Memory = { shown: string[]; liked: string[] };
const clean = (value: unknown, limit: number) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(-limit) : [];
export function ideaMemory(): Memory {
  try { const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}'); return { shown: clean(saved.shown, SHOWN), liked: clean(saved.liked, LIKED) }; } catch { return { shown: [], liked: [] }; }
}
export function rememberIdeas(kind: keyof Memory, ideas: CreativeIdea[]) {
  const memory = ideaMemory(), lines = ideas.map(item => `${item.name}: ${item.idea}`.slice(0, 140));
  memory[kind] = [...memory[kind].filter(line => !lines.includes(line)), ...lines].slice(-(kind === 'shown' ? SHOWN : LIKED));
  try { localStorage.setItem(STORE, JSON.stringify(memory)); } catch { /* Storage full or blocked: ideas still work. */ }
}

const gridFor = (count: number) => count <= 4 ? [2, 2] : [3, 2]; // Square panels: the server draws up to four on a square sheet and more on a 3:2 one.
/** One quick picture holds a rough sketch of every idea, so seeing them costs one image, not one each. */
export function sheetPrompt(ideas: CreativeIdea[]) {
  const [columns, rows] = gridFor(ideas.length);
  return `${columns} columns by ${rows} row${rows > 1 ? 's' : ''}, ${ideas.length} panels, read left to right, top to bottom.${ideas.length < columns * rows ? ' Leave any panel left over plain white.' : ''} Compose each one for its square panel, with the whole subject inside it and clear space at its edges.\n${ideas.map((item, index) => `Panel ${index + 1}: ${item.sketch}`).join('\n')}`;
}
export async function cutSheet(sheet: string, count: number): Promise<string[]> {
  const [columns, rows] = gridFor(count), inset = .012;
  return Promise.all(Array.from({ length: count }, async (_, index) => {
    const cell = await cropImage(sheet, { x: (index % columns) / columns + inset, y: Math.floor(index / columns) / rows + inset, width: 1 / columns - inset * 2, height: 1 / rows - inset * 2 });
    const picture = new Image(); picture.src = cell.dataUrl; await picture.decode();
    const scale = Math.min(1, 360 / Math.max(cell.width, cell.height)), canvas = document.createElement('canvas');
    canvas.width = Math.round(cell.width * scale); canvas.height = Math.round(cell.height * scale);
    const context = canvas.getContext('2d')!; context.imageSmoothingQuality = 'high'; context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', .8);
  }));
}
