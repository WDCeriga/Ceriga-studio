import { money, pieceFacts, styleCode, type Drop } from './drops';
import { garmentImageForWeb } from './garmentPicture';
import type { ProjectListItem } from './projectsDb';
import type { SharePayload, SharePiece } from './shares';

/** Snapshots for Ceriga links. Pictures are taken from the thumbnails on the current page. */
const brandOf = (name?: string | null) => (name && name !== 'My brand' ? name : undefined);

async function piece(project: ProjectListItem, extra: Partial<SharePiece> = {}): Promise<SharePiece> {
  const facts = pieceFacts(project);
  return {
    name: project.name || 'Untitled design',
    type: facts.type ?? undefined,
    fabric: facts.fabric ?? undefined,
    colourways: facts.colourways,
    sizes: facts.sizes ?? undefined,
    image: (await garmentImageForWeb(project.id)) ?? undefined,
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
