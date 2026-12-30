import {confirmAiRequest,closeAiRequest,type AiCustomerRequest,type AiRequestKind} from '../../lib/aiCustomerRequests';
import { getSupabase, isSupabaseConfigured, supabaseFunctionUrl, supabasePublicKey } from '../../lib/supabaseClient';
import { ILLUSTRATOR_ACCEPT } from '../../lib/illustrator';
import type { AssistantEvent } from '../../../../shared/assistant/server';
import type { AssistantBuilder } from '../../../../shared/assistant/tools';

/**
 * How the browser reaches Ceriga AI: the Vite dev endpoint while developing with a local key,
 * otherwise the ceriga-assistant Edge Function (signed in). The OpenAI key never reaches the browser.
 */
type Route = { kind: 'local' } | { kind: 'remote' } | { kind: 'none'; reason: string };
let route: Promise<Route> | null = null;

export function assistantRoute(): Promise<Route> {
  const pending = route ??= (async (): Promise<Route> => {
    // Normal local use shares production credits/caps. A local key is an explicit developer opt-in.
    if (import.meta.env.DEV && isSupabaseConfigured && import.meta.env.VITE_USE_LOCAL_AI !== '1') return { kind: 'remote' };
    if (import.meta.env.DEV) {
      // The dev server restarts often (file edits, config changes); try twice before giving up on it.
      for (let attempt = 0; attempt < 2; attempt++) {
        const local = await fetch('/api/assistant/status').then(r => r.ok ? r.json() : null).catch(() => null) as { ai?: boolean } | null;
        if (local?.ai) return { kind: 'local' };
        if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 1500));
      }
    }
    if (isSupabaseConfigured) return { kind: 'remote' };
    return { kind: 'none', reason: import.meta.env.DEV ? 'Ceriga AI is not set up here. Add OPENAI_API_KEY to .env and restart the dev server.' : 'Ceriga AI is not available right now.' };
  })();
  // While developing, only remember the local route: a check made during a restart must not stick for the tab's life.
  if (import.meta.env.DEV) void pending.then(result => { if (result.kind !== 'local' && route === pending) route = null; });
  return pending;
}

const deferredBilling=new WeakSet<AiCustomerRequest>();
export const canReviewAssistantBilling=(billing:AiCustomerRequest|undefined)=>!billing||deferredBilling.has(billing);
export async function confirmAssistantBilling(kind:AiRequestKind,signal:AbortSignal){
  const target=await assistantRoute();if(target.kind==='none')throw Error(target.reason);if(target.kind!=='remote')return undefined;
  // Negotiate before the price confirmation: frontend and function deployments may arrive separately.
  const supportsReview=kind==='assistant'?await post('status',{},signal).then(response=>response.ok?response.json():null).then(value=>value?.deferredCompletion===true).catch(error=>{if(signal.aborted)throw error;return false;}):false;
  const billing=await confirmAiRequest(kind,signal);if(supportsReview)deferredBilling.add(billing);return billing;
}
async function post(action: 'step' | 'image' | 'edit' | 'render' | 'finish' | 'status', body: Record<string, unknown>, signal: AbortSignal, billing?:AiCustomerRequest) {
  const target = await assistantRoute();
  if (target.kind === 'none') throw new Error(target.reason);
  if (target.kind === 'local') return fetch('/api/assistant/' + action, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const { data } = await getSupabase().auth.getSession();
  if (!data.session) throw new Error('Sign in to use Ceriga AI.');
  return fetch(supabaseFunctionUrl('ceriga-assistant'), { method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}`, apikey: supabasePublicKey },
    body: JSON.stringify({ action, ...body, requestId: crypto.randomUUID(), customerRequestId: billing?.id }) });
}

async function failure(response: Response) {
  const body = await response.json().catch(() => null) as { error?: string } | null;
  return new Error(body?.error ?? (response.status === 413 ? 'The attachments are too large.' : 'Ceriga AI could not be reached. Please retry.'));
}

/** One model step. Streams events to onEvent; resolves when the step ends. */
export async function runStep(body: { builder: AssistantBuilder; scope?: AssistantBuilder[]; input: unknown[]; context: unknown }, onEvent: (event: AssistantEvent) => void, signal: AbortSignal, billing?:AiCustomerRequest) {
  const response = await post('step', { ...body, deferCompletion: canReviewAssistantBilling(billing) }, signal,billing);
  if (!response.ok || !response.body) throw await failure(response);
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let line: number;
    while ((line = buffer.indexOf('\n')) >= 0) {
      const raw = buffer.slice(0, line).trim();
      buffer = buffer.slice(line + 1);
      if (raw) try { onEvent(JSON.parse(raw) as AssistantEvent); } catch { /* ignore a malformed line */ }
    }
  }
}

export async function generateImage(body: { prompt: string; kind: string; transparent?: boolean; colours?: string[]; shape?: string }, signal: AbortSignal,billing?:AiCustomerRequest): Promise<string> {
  const own=billing?undefined:await confirmAssistantBilling('artwork_image',signal);try{
  const response = await post('image', body, signal,billing??own);
  if (!response.ok) throw await failure(response);
  const result = await response.json() as { image?: string };
  if (!result.image) throw new Error('No image came back. Please retry.');
  return result.image;
  }finally{await closeAiRequest(own);}
}

/** Different drawings of a described garment to choose from. One price for all of them. */
export type DrawingOption = { image: string; name: string; note: string };
export async function drawGarmentOptions(words: string, signal: AbortSignal): Promise<DrawingOption[]> {
  const own = await confirmAssistantBilling('artwork_image', signal);
  try {
    const response = await post('image', { prompt: words, kind: 'technical-flat', transparent: false, options: 3 }, signal, own);
    if (!response.ok) throw await failure(response);
    const result = await response.json() as { image?: string; options?: DrawingOption[] };
    const options = (result.options ?? []).filter(item => item?.image);
    if (!options.length && result.image) options.push({ image: result.image, name: '', note: '' });
    if (!options.length) throw new Error('No drawing came back. Please retry.');
    return options;
  } finally { await closeAiRequest(own); }
}

/** Complete the one approved request only after the browser's final artwork review. No provider work. */
export async function finishAssistantBilling(billing: AiCustomerRequest | undefined, signal: AbortSignal) {
  if (!billing || !deferredBilling.has(billing)) return;
  const response = await post('finish', {}, signal, billing);
  if (!response.ok) throw await failure(response);
}

/**
 * Changes part of a picture. The picture is centred on one of the model's three canvas shapes and cut back out
 * afterwards, so the result lands exactly where the original was.
 */
export async function editImage(body: { source: string; change: string }, signal: AbortSignal, billing?: AiCustomerRequest) {
  const picture = await loadImage(body.source, true), w = picture.naturalWidth || 1024, h = picture.naturalHeight || 1024, ratio = w / h;
  const [cw, ch] = ratio > 1.2 ? [1536, 1024] : ratio < 1 / 1.2 ? [1024, 1536] : [1024, 1024], fit = Math.min(cw / w, ch / h);
  const box = { width: Math.max(1, Math.round(w * fit)), height: Math.max(1, Math.round(h * fit)) }, x = Math.round((cw - box.width) / 2), y = Math.round((ch - box.height) / 2);
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true })!;
  canvas.width = box.width; canvas.height = box.height; context.drawImage(picture, 0, 0, box.width, box.height);
  const pixels = context.getImageData(0, 0, box.width, box.height).data;
  let transparent = false; for (let i = 3; i < pixels.length && !transparent; i += 4) transparent = pixels[i] < 250;
  canvas.width = cw; canvas.height = ch;
  if (!transparent) { context.fillStyle = `rgb(${pixels[0]},${pixels[1]},${pixels[2]})`; context.fillRect(0, 0, cw, ch); }
  context.drawImage(picture, x, y, box.width, box.height);
  const own = billing ? undefined : await confirmAssistantBilling('artwork_image', signal);
  try {
    const response = await post('edit', { image: canvas.toDataURL('image/png'), change: body.change, size: `${cw}x${ch}`, transparent }, signal, billing ?? own);
    if (!response.ok) throw await failure(response);
    const result = await response.json() as { image?: string; transparent?: boolean };
    if (!result.image) throw new Error('No picture came back. Please retry.');
    const edited = await loadImage(result.image), scale = edited.naturalWidth / cw;
    canvas.width = Math.round(box.width * scale); canvas.height = Math.round(box.height * scale);
    context.drawImage(edited, x * scale, y * scale, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return { image: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, transparent: !transparent || result.transparent === true };
  } finally { await closeAiRequest(own); }
}

/* ── Attachments ─────────────────────────────────────────── */
export type Attachment = { /** Material or a rough for a new idea, not a design to match. */ loose?: boolean; id: string; name: string; kind: 'image' | 'pdf-page'; dataUrl: string; /** The same picture with its empty background, for measuring outlines. */ cutout?: string; thumb: string; width: number; height: number };
export const ATTACH_ACCEPT = `image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf,${ILLUSTRATOR_ACCEPT}`;
const MAX_SIDE = 1536;

function loadImage(src: string, shared = false) {
  return new Promise<HTMLImageElement>((resolve, reject) => { const image = new Image(); if (shared) image.crossOrigin = 'anonymous'; image.onload = () => resolve(image); image.onerror = () => reject(new Error('This image could not be read.')); image.src = src; });
}
function draw(image: HTMLImageElement, max: number, type: 'image/png' | 'image/jpeg', quality = 0.86) {
  const scale = Math.min(1, max / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((image.naturalWidth || max) * scale)); canvas.height = Math.max(1, Math.round((image.naturalHeight || max) * scale));
  const context = canvas.getContext('2d')!;
  if (type === 'image/jpeg') { context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { url: canvas.toDataURL(type, quality), width: canvas.width, height: canvas.height };
}
/** Reads a file into model-sized images: photos and screenshots down to 1536 px, SVG rasterised, PDFs as their first pages. */
export async function readAttachment(file: File): Promise<Attachment[]> {
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is over 25 MB.`);
  const id = () => crypto.randomUUID().slice(0, 8);
  if (file.type === 'application/pdf') {
    const { renderPdfThumbs } = await import('../../lib/pdfThumbs');
    const pages: string[] = [];
    await renderPdfThumbs(file, { max: 4, width: 640, onThumb: (index, url) => { pages[index] = url; } });
    if (!pages.length) throw new Error(`${file.name} has no readable pages.`);
    return Promise.all(pages.filter(Boolean).map(async (url, index) => {
      const image = await loadImage(url), thumb = draw(image, 160, 'image/jpeg', 0.7);
      return { id: id(), name: `${file.name} · page ${index + 1}`, kind: 'pdf-page' as const, dataUrl: url, thumb: thumb.url, width: image.naturalWidth, height: image.naturalHeight };
    }));
  }
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) throw new Error(`${file.name}: attach PNG, JPG, WebP, GIF, SVG or PDF.`);
  const source = URL.createObjectURL(file);
  try {
    const image = await loadImage(source);
    const keepAlpha = file.type === 'image/png' || file.type === 'image/svg+xml' || file.type === 'image/webp' || file.type === 'image/gif';
    const full = draw(image, MAX_SIDE, keepAlpha ? 'image/png' : 'image/jpeg'), thumb = draw(image, 160, 'image/jpeg', 0.7);
    return [{ id: id(), name: file.name, kind: 'image', dataUrl: full.url, thumb: thumb.url, width: full.width, height: full.height }];
  } finally { URL.revokeObjectURL(source); }
}

/** A print from an uploaded design, for Ceriga AI to look at while it redraws it: shown on the garment's colour, so white ink is visible. */
export async function printReference(src: string, name: string, colour: string): Promise<Attachment> {
  const image = await loadImage(src), scale = Math.min(4, Math.max(1, 700 / Math.max(image.naturalWidth, image.naturalHeight)), MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d')!; context.fillStyle = colour; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/png'), thumb = draw(await loadImage(url), 160, 'image/jpeg', 0.7);
  return { id: crypto.randomUUID().slice(0, 8), name, kind: 'image', dataUrl: url, cutout: src, thumb: thumb.url, width: canvas.width, height: canvas.height };
}

/** Cut a region (fractions of the image, 0–1) out of a picture, e.g. the graphic on a reference photo. */
export async function cropImage(src: string, box: { x: number; y: number; width: number; height: number }) {
  const image = await loadImage(src);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const x = clamp(box.x), y = clamp(box.y), w = Math.min(clamp(box.width), 1 - x), h = Math.min(clamp(box.height), 1 - y);
  const sx = Math.round(x * image.naturalWidth), sy = Math.round(y * image.naturalHeight);
  const sw = Math.max(4, Math.round(w * image.naturalWidth)), sh = Math.max(4, Math.round(h * image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = sw; canvas.height = sh;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This image could not be cropped.');
  context.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
  return { dataUrl: canvas.toDataURL('image/png'), width: sw, height: sh };
}

export async function imagePixels(src: string) {
  const image = await loadImage(src);
  return { width: image.naturalWidth, height: image.naturalHeight };
}

/** Real view: a photo of the real garment made from the mockup picture and the garment brief. */
export async function renderRealGarment(body: { reference: string; brief: string; view: 'front' | 'back'; prints?: { image: string; label: string }[]; /** The finished photo of the other side, so both look like one garment. */ otherSide?: string }, signal: AbortSignal): Promise<{ image: string; used?: number; limit?: number }> {
  const billing=await confirmAssistantBilling('real_view',signal);try{
  const response = await post('render', body, signal,billing);
  if (!response.ok) throw await failure(response);
  const result = await response.json() as { image?: string; used?: number; limit?: number };
  if (!result.image) throw new Error('No picture came back. Please retry.');
  return { image: result.image, used: result.used, limit: result.limit };
  }finally{await closeAiRequest(billing);}
}
