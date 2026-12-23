import { money, pieceFacts, styleCode, type Drop } from './drops';
import { garmentImageForWeb } from './garmentPicture';
import { getProject, STATE_PENDING, type ProjectListItem } from './projectsDb';
import type { SharePayload, SharePiece } from './shares';

/** Snapshots for Ceriga links. Pictures are taken from the thumbnails on the current page. */
const brandOf = (name?: string | null) => (name && name !== 'My brand' ? name : undefined);

/** The saved design (project lists hold only names until a card is drawn). */
async function fullProject(project: ProjectListItem): Promise<ProjectListItem> {
  const state = project.state as Record<string, unknown> | null | undefined;
  if (state && !state[STATE_PENDING]) return project;
  try { const row = await getProject(project.id); return row?.state ? { ...project, state: row.state } as ProjectListItem : project; } catch { return project; }
}

/** Garments are drawn again at full size so the share page is sharp; labels and packaging keep the card picture. */
async function sharpPicture(project: ProjectListItem, view: 'front' | 'back'): Promise<string | null> {
  if (project.product_id === 'labels' || project.flow_type === 'packaging') return null;
  const state = project.state as Record<string, unknown> | null | undefined;
  if (!state || state[STATE_PENDING]) return null;
  try {
    const { garmentPictureHd } = await import('./garmentHd');
    return await garmentPictureHd(state, project.garment_type, 1600, view);
  } catch { return null; }
}

/** The picture saved with this version of the project, as drawn when it was last saved. */
async function savedPicture(project: ProjectListItem): Promise<string | null> {
  if (!project.cover) return null;
  try {
    const answer = await fetch(project.cover);
    if (!answer.ok) return null;
    const blob = await answer.blob();
    return await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
  } catch { return null; }
}

async function piece(listed: ProjectListItem, extra: Partial<SharePiece> = {}): Promise<SharePiece> {
  const project = await fullProject(listed);
  const facts = pieceFacts(project);
  const image = (await sharpPicture(project, 'front')) ?? (await savedPicture(listed)) ?? (await garmentImageForWeb(project.id)) ?? undefined;
  const back = (await sharpPicture(project, 'back')) ?? undefined;
  return {
    name: project.name || 'Untitled design',
    type: facts.type ?? undefined,
    fabric: facts.fabric ?? undefined,
    colourways: facts.colourways,
    sizes: facts.sizes ?? undefined,
    image,
    back,
    ...extra,
  };
}

export async function dropSnapshot(drop: Drop, rows: { project: ProjectListItem; index: number; piece: Drop['pieces'][number] }[], brand: string | null | undefined, prices: boolean): Promise<SharePayload> {
  const pieces: SharePiece[] = [];
  // One at a time: each picture draws a full garment.
  for (const r of rows) {
    pieces.push(await piece(r.project, {
      code: styleCode(drop, r.index),
      wholesale: prices ? money(r.piece.wholesaleCents, drop.currency) || undefined : undefined,
      retail: prices ? money(r.piece.retailCents, drop.currency) || undefined : undefined,
      note: r.piece.note || undefined,
    }));
  }
  return {
    v: 1, kind: 'drop', brand: brandOf(brand), title: drop.name,
    meta: [drop.season, `${rows.length} ${rows.length === 1 ? 'piece' : 'pieces'}`, drop.launch && `Launch ${drop.launch}`].filter((x): x is string => !!x),
    terms: prices ? drop.terms || undefined : undefined,
    pieces,
  };
}

export async function projectSnapshot(project: ProjectListItem, brand: string | null | undefined): Promise<SharePayload> {
  return { v: 1, kind: 'project', brand: brandOf(brand), title: project.name || 'Untitled design', meta: [], pieces: [await piece(project)] };
}
