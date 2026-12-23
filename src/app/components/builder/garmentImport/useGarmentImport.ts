import {confirmAiRequest,closeAiRequest,type AiCustomerRequest} from '../../../lib/aiCustomerRequests';
import { useEffect, useRef, useState } from 'react';
import { canAcceptImportedConstruction, importedBuilderCategories, importedRegionTypes, mergeImportedGarmentView, normalizeImportedGarment, type ImportedGarment, type ImportedInputType } from '../../../data/importedGarment';
import { constructionRegionsForView, isConstructionInk } from '../../../data/importedConstructionRegions';
import { markEstimatedBack } from '../../../data/importedGarmentBack';
import { drawingForBack } from './frontOnlyParts';
import { readGarmentImage } from '../ImportedGarmentTraceReview';
import { friendlyError } from '../../../lib/friendlyError';
import { toolsFetch } from '../../../lib/toolsApi';

export function validateImportedResult(value: ImportedGarment) {
  if (value.source !== 'azure-garment-reconstruction-v1' || !value.manifest?.garmentType ||
    !Array.isArray(value.parts) || value.parts.length < 1 || value.parts.length > 128 || !value.provenance?.garmentVersion || !canAcceptImportedConstruction(value)) throw new Error('Missing source-evidenced construction. Re-analyze the source.');
  const ids = new Set<string>();
  for (const part of value.parts) {
    if (ids.has(part.id) || !/^[a-z][a-z0-9-]{0,63}$/.test(part.id)) throw new Error('Invalid region identity.');
    ids.add(part.id);
  }
  const constructions = (['front', 'back'] as const).flatMap(view => {
    const data = constructionRegionsForView(value, view);
    if (!data) return [];
    if (data.version !== 1 || !['needs-review', 'reviewed'].includes(data.status) || !Array.isArray(data.regions) ||
      data.regions.some(region => region.view !== view || !ids.has(region.id) || !importedRegionTypes.includes(region.semanticType) ||
        !Object.hasOwn(importedBuilderCategories, region.builderCategory) || !region.path?.trim() || /[^a-zA-Z0-9+.,\s-]/.test(region.path) ||
        !Number.isFinite(region.confidence) || region.confidence <= 0 || region.confidence > 1)) throw new Error('Invalid construction region response.');
    return [data];
  });
  for (const raw of [...constructions.map(data => data.constructionInk), ...value.parts.flatMap(part => [part.svg, part.constructionSvg, part.stitchSvg]),
    ...(value.detailLayers ?? []).flatMap(detail => [detail.constructionSvg, detail.stitchSvg]),
    ...(value.tracePreview ? [value.tracePreview.tracedSvg] : [])]) {
    const root = new DOMParser().parseFromString(raw, 'image/svg+xml');
    if (root.querySelector('parsererror') || root.documentElement.localName !== 'svg') throw new Error('Invalid traced SVG.');
    for (const element of root.querySelectorAll('*')) {
      if (!['svg', 'title', 'desc', 'g', 'path', 'defs', 'clipPath', 'rect'].includes(element.localName) ||
        Array.from(element.attributes).some(attribute => /^on/i.test(attribute.name) || /href|style/i.test(attribute.name))) throw new Error('Unsafe SVG response.');
    }
  }
  return normalizeImportedGarment(value);
}

/** A view added to this garment is the same garment, whatever name its own analysis gave it (a henley back read as a long-sleeve top). */
export const sameGarment = (view: ImportedGarment, garment: ImportedGarment): ImportedGarment =>
  ({ ...view, manifest: { ...view.manifest, garmentType: garment.manifest.garmentType } });

/** Reads a newline-delimited JSON stream of progress, error and result events. */
async function readStream(response: Response, onProgress: (label: string) => void, unavailable: string) {
  if (!response.ok || !response.body) throw new Error(`${unavailable} (${response.status}).`);
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let pending = '', result: ImportedGarment | undefined;
  const consume = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === 'error') throw new Error(event.error || 'Processing failed.');
    if (event.type === 'progress') onProgress(event.label);
    if (event.type === 'result') result = validateImportedResult(event.garment ?? event);
  };
  while (true) {
    const next = await reader.read();
    pending += decoder.decode(next.value, { stream: !next.done });
    const lines = pending.split('\n'); pending = lines.pop()!; lines.forEach(consume);
    if (next.done) break;
  }
  consume(pending);
  return result;
}

export type GarmentUpload = {
  file: File | null;
  back?: File | null;
  appendView?: 'front' | 'back';
  frontDrawing?: string;
  frontType?: ImportedInputType;
  backType?: ImportedInputType;
  /** The customer's own description. Sent with the image so the reader can use it; saved to the tech pack either way. */
  notes?: string;
};

export function useGarmentImport({ value, view, onChange, onReplace, onSelect, onUploaded, onSegmented, prepareResult }: {
  value?: ImportedGarment;
  view: 'front' | 'back';
  onChange: (value: ImportedGarment) => void;
  onReplace: () => void;
  onSelect: (id: string | null) => void;
  onUploaded?: (result: ImportedGarment) => void;
  onSegmented?: (view: 'front' | 'back') => void;
  prepareResult?: (garment:ImportedGarment, views:('front'|'back')[])=>Promise<ImportedGarment>;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const currentValue = useRef(value); currentValue.current = value;
  useEffect(() => () => request.current?.abort(), []);

  const cancel = () => { request.current?.abort(); setBusy(false); setProgress(''); };

  const segmentConstruction = async () => {
    if (!value || !value.parts.some(part => part.view === view) || value.manifest[view === 'front' ? 'frontView' : 'backView']?.inference) return;
    const before = value;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setProgress('Finding the parts');
    let billing:AiCustomerRequest|undefined;
    try {
      billing=await confirmAiRequest('photo_regions',controller.signal,[view]);
      let result = await readStream(await toolsFetch('/api/garment-construction-regions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ garment: before, requestedView: view }), signal: controller.signal,customerRequest:billing }), setProgress, 'Part finder unavailable');
      if (!result || !constructionRegionsForView(result, view)?.regions.length) throw new Error('No parts came back.');
      if (controller.signal.aborted) return;
      if (currentValue.current !== before) throw new Error('The garment changed while it was reading. Try again.');
      const originalInk = before.parts.filter(part => part.view === view && isConstructionInk(part));
      if (originalInk.some(part => !result!.parts.some(candidate => candidate.view === view && isConstructionInk(candidate) && candidate.svg === part.svg)))
        throw new Error('The part finder changed the drawing.');
      const key = view === 'front' ? 'frontView' : 'backView';
      const data = { ...constructionRegionsForView(result, view)!, status: 'needs-review' as const };
      result = { ...result, ...(result.manifest.view === view ? { constructionRegions: data } : {}),
        manifest: { ...result.manifest, [key]: { ...result.manifest[key], constructionRegions: data } } };
      let next: ImportedGarment = { ...mergeImportedGarmentView(before, result, view), accepted: false, reviewed: false };
      if (prepareResult) next = await prepareResult(next, [view]);
      if (controller.signal.aborted) return;
      onChange(next); onSelect(null); onSegmented?.(view);
    } catch (failure) {
      if (!controller.signal.aborted) setError(`${friendlyError(failure, 'We couldn’t find the garment’s parts. Try a flat drawing or a photo on a plain background.')} Your garment is unchanged.`);
      controller.abort();
    } finally { await closeAiRequest(billing);if (request.current === controller) { setBusy(false); setProgress(''); } }
  };

  const upload = async ({ file, back, appendView, frontDrawing, frontType = 'auto', backType = 'auto', notes }: GarmentUpload) => {
    const customerNotes = notes?.trim().slice(0, 600) || undefined;
    if ([file, back].some(item => item && (item.size > 12 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(item.type)))) { setError('Use a PNG, JPEG or WebP under 12 MB.'); return; }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(''); setProgress(frontDrawing ? 'Drawing the back' : 'Reading the image');
    let billing:AiCustomerRequest|undefined;
    const steps: Partial<Record<'front' | 'back', string>> = {};
    let result: ImportedGarment | undefined;
    const report = (side: 'front' | 'back', label: string) => {
      steps[side] = label;
      setProgress(steps.front && steps.back ? `Front: ${steps.front} · Back: ${steps.back}` : label);
    };
    try {
      const imageBase64 = frontDrawing ? await drawingForBack(currentValue.current, frontDrawing) : await readGarmentImage(file!);
      const backImageBase64 = back ? await readGarmentImage(back) : undefined;
      if (controller.signal.aborted) return;
      billing=await confirmAiRequest('photo_mockup',controller.signal,backImageBase64?['front','back']:[appendView??'front']);
      const processImage = async (imageBase64: string, inputType: ImportedInputType | 'estimated-back', requestedView: 'front' | 'back') => {
        const progress = (label: string) => report(requestedView, label);
        // The other side of a garment already read is the same garment: say what it is, so a hat's back is not drawn as a hoodie.
        const known = (requestedView === 'back' && result ? result : appendView ? currentValue.current : undefined)?.manifest.garmentType;
        const knownType = known && !/^(unknown|other)$/i.test(known) ? known : undefined;
        const read = await readStream(await toolsFetch('/api/garment-reconstruction', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64, inputType, requestedView, ...(customerNotes ? { customerNotes } : {}), ...(knownType ? { garmentType: knownType } : {}) }), signal: controller.signal,customerRequest:billing }), progress, 'Garment reader unavailable');
        if (!read) throw new Error('The garment could not be read. Try another image.');
        const traced = knownType ? { ...read, manifest: { ...read.manifest, garmentType: knownType } } : read;
        try {
          progress('Finding the parts');
          const routed = await readStream(await toolsFetch('/api/garment-construction-regions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ garment: traced, requestedView }), signal: controller.signal,customerRequest:billing }), progress, 'Part finder unavailable');
          if (!routed) throw new Error('No parts came back.');
          const originalInk = traced.parts.filter(part => part.view === requestedView && isConstructionInk(part));
          if (originalInk.some(part => !routed.parts.some(candidate => candidate.view === requestedView && isConstructionInk(candidate) && candidate.svg === part.svg))) throw new Error('The part finder changed the drawing.');
          return normalizeImportedGarment({ ...routed, accepted: false, reviewed: false });
        } catch (failure) {
          if (controller.signal.aborted) throw failure;
          // Keep the usable trace when part finding needs a retry.
          setError('Garment ready. Some parts need checking.');
          return { ...traced, accepted: false, reviewed: false, reviewNotes: [...traced.reviewNotes, 'Automatic part routing needs review. The original trace is preserved.'] };
        }
      };
      // Process each view within the same approved price without holding two full provider budgets at once.
      const backJob = backImageBase64 ? () => processImage(backImageBase64, backType, 'back').then(value => ({ value }), error => ({ error })) : undefined;
      result = await processImage(imageBase64, frontDrawing ? 'estimated-back' : frontType, appendView ?? 'front');
      if (frontDrawing) result = markEstimatedBack(result);
      if (backJob && !controller.signal.aborted) {
        try {
          const settled = await backJob();
          if ('error' in settled) throw settled.error;
          result = mergeImportedGarmentView(result, sameGarment(settled.value, result), 'back');
        } catch (failure) {
          if (controller.signal.aborted) throw failure;
          setError('Front ready. The back didn’t work: ' + (friendlyError(failure, 'try the back again.')));
          result = { ...result, reviewNotes: [...result.reviewNotes, 'The back reference needs another attempt; only the completed front was imported.'] };
        }
      }
      if (!controller.signal.aborted) {
        const current = currentValue.current;
        let next = appendView && current ? mergeImportedGarmentView(current, sameGarment(result, current), appendView) : result;if(prepareResult)next=await prepareResult(next,appendView?[appendView]:back?['front','back']:['front']);if(controller.signal.aborted)return;
        if (!appendView) onReplace();
        onChange(next); onSelect(null); onUploaded?.(result);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(friendlyError(failure, 'Ceriga AI couldn’t read this picture. Try again, or use a clearer picture of the whole garment, front on.'));
      controller.abort();
    } finally { await closeAiRequest(billing);if (request.current === controller) { setBusy(false); setProgress(''); } }
  };

  const frontDrawing = (value?.manifest.frontView?.cleanDrawing ?? (value?.manifest.view === 'front' ? value.cleanDrawing : ''))?.split(',')[1];
  const drawBack = (notes?: string) => { if (frontDrawing) void upload({ file: null, appendView: 'back', frontDrawing, notes }); };

  return { busy, progress, error, setError, upload, segmentConstruction, drawBack, canDrawBack: Boolean(frontDrawing), cancel };
}
