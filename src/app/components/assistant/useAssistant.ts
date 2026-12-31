import { liveState } from '../../lib/assistant/liveState';
import {isBriefTool} from '../../../../shared/assistant/artworkBriefPolicy';
import {closeAiRequest,type AiCustomerRequest} from '../../lib/aiCustomerRequests';
import {beginCanvasEdit,finishCanvasEdit} from './canvasEditFeedback';
import {toolPayload} from './toolPayload';
import {updateVisualReview,referenceReviewReply,type VisualReview} from '../../lib/assistant/visualReview';
import {useAuth} from '../../contexts/AuthContext';
import {saveAiTrace,markTrace,requestTopics,traceArguments,type AiTrace} from '../../lib/assistant/learning';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TOOL_BY_NAME, validateArgs } from '../../../../shared/assistant/tools';
import { analyseReference } from './referenceAnalysis';
import { searchKnowledge } from '../../../../shared/assistant/knowledge';
import type { CustomPart } from './builderAdapter';
import type { BrandKit } from '../../lib/brandKit';
import { cropImage, editImage, generateImage, runStep, canReviewAssistantBilling, finishAssistantBilling, confirmAssistantBilling, type Attachment } from './transport';
import type { AssistantAdapter, BatchHandle, ToolEnv, ToolOutcome } from './types';
import { ideaMemory, rememberIdeas, type CreativeIdea } from './creativeIdeas';
import { briefMessage, type BriefAnswer, type BriefQuestion, type CreativeBriefCard } from './CreativeBrief';

/**
 * Ceriga AI conversation engine, shared by every Builder.
 * The browser runs the loop: it sends the conversation and a fresh design summary, streams the model's reply,
 * runs any tool calls through the Builder adapter (validated against the shared registry), and sends results back.
 * All edits from one reply form one batch: kept as one undo step, or rolled back completely on failure or Stop.
 */
export type ActionItem = { id: string; label: string; status: 'running' | 'done' | 'failed' | 'declined' | 'waiting'; detail?: string; tool?: string };
/** A tappable option. `send` is the request it makes (e.g. "Apply heavyweight fleece to the whole hoodie"). */
export type ChoiceOption = { label: string; detail?: string; send?: string; swatch?: string; palette?: { hex: string; role: string; share?: number }[]; fabric?: string; font?: string; sample?: string };

export type ChatMessage = {
  id: string; role: 'user' | 'assistant'; text: string; builder: string; at: number;
  attachments?: { id: string; name: string; thumb: string }[];
  actions?: ActionItem[];
  state?: 'streaming' | 'done' | 'error' | 'stopped';
  error?: string;
  /** What happened to this reply's edits. */
  batch?: 'applied' | 'undone' | 'restored' | 'rolled-back';
  /** Real alternatives offered when something asked for doesn't exist; picking one sends it as the next message. */
  choices?: { question: string; options: ChoiceOption[]; upload?: CustomPart; picked?: string };
  /** A short brief asked before making a new graphic. */
  brief?: CreativeBriefCard;
  /** Pictures a tool produced, e.g. a part drawn from a photo. */
  previews?: { src: string; name: string }[];
};
export type Approval = { messageId: string; title: string; detail: string; resolve: (ok: boolean) => void };

/** Matching a reference takes several build-look-correct rounds. */
const MAX_STEPS = 28;
/** A settled render is required after the last edit, including corrections made during review. */
const ART_REVIEW = `[Studio review, not from the user] Inspect the rendered piece against the user's brief and chosen direction.
First, as a critical art director seeing it for the first time: name to yourself the weakest thing in it.
- Does the idea show without being explained, or is it a shape beside a name, a word on an empty canvas, or anything a template could give? Unless the user asked for something simple, that is not finished: rebuild the weak part properly (the idea, the scale, the lettering, how parts interlock, the background).
- Is there one dominant element at confident scale, and do the parts depend on each other?
- Is the colour committed? A background or gradient must be obvious at a glance, with real depth and organic grain, never a pale wash, a mesh or an even dot screen.
- Did every treatment land on the surface the user meant: canvas, logo or the whole piece?
- Check exact wording, letter spacing, legibility, image crops, masks, layer order, cut-out edges and texture scale. Distinguish an intentional crop from accidental clipping.
- If you drew the subject: is it drawn well? Check proportion, gaze, overlaps, gaps between parts, mechanical symmetry, flat areas with no shading and lines that wobble or stop short. Redraw or refine the weak parts; do not swap them for a generated picture.
- Is it all flat pen shapes? Use the rest of the studio where it helps the idea: type, ready-made shapes, brushes, patterns, repeats, blends, warps, masks, effects, print finishes, texture.
- Can the user click its parts and change them? A generated picture they did not ask for fails this: redraw it as editable parts.
- Improve it with editable tools. Do not pile on effects, invented slogans or small captions.
Any correction invalidates this picture: call view_design again after the correction, wait for the rendered result, and inspect it before finishing. Read layout_check for potentially clipped text; keep edge crops only when the brief deliberately calls for them. Do not rely on an earlier screenshot or coordinates alone.
When it truly meets this standard, stop: do not change it only to have changed something. Do not invent a quality score or call it an exact match just because tools succeeded. Reply briefly with what changed and useful edit options.`;
/** The server accepts 120 input items; fold older steps of a reply well before that. */
const COMPACT_AT = 84, COMPACT_KEEP = 44;
const HISTORY = 14;
const STORE = 'ceriga.ai.v1:';
const id = () => crypto.randomUUID().slice(0, 10);
// Let React commit both the document update and the editor's dependent state before
// another tool reads it (several calls can arrive together in one model response).
/** Let React commit and paint between edits. Background tabs get no frames, so a timer stands in there: switching tabs mid-reply must not freeze the AI. */
const nextFrame = () => new Promise<void>(resolve => {
  let done = false; const finish = () => { if (!done) { done = true; resolve(); } };
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(finish, 0)));
  setTimeout(finish, document.hidden ? 30 : 250);
});

function load(key: string): ChatMessage[] {
  try { const raw = localStorage.getItem(STORE + key); const parsed = raw ? JSON.parse(raw) : null; return Array.isArray(parsed?.messages) ? parsed.messages : []; } catch { return []; }
}
function save(key: string, messages: ChatMessage[]) {
  const kept = messages.filter(message => message.state !== 'streaming').slice(-60);
  try { localStorage.setItem(STORE + key, JSON.stringify({ version: 1, messages: kept })); }
  catch { try { localStorage.setItem(STORE + key, JSON.stringify({ version: 1, messages: kept.slice(-20).map(message => ({ ...message, attachments: message.attachments?.map(a => ({ ...a, thumb: '' })) })) })); } catch { /* storage full: memory stays in this tab */ } }
}

export function useAssistant(adapter: AssistantAdapter | null, brand: BrandKit | null) {
  const {user}=useAuth();const learningOwner=user?.id??user?.email??'local';
  const key = adapter?.memoryKey ?? '';
  const [messages, setMessages] = useState<ChatMessage[]>(() => (key ? load(key) : []));
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [approval, setApproval] = useState<Approval | null>(null);
  const adapterRef = useRef(adapter); adapterRef.current = adapter;
  const brandRef = useRef(brand); brandRef.current = brand;
  const messagesRef = useRef(messages); messagesRef.current = messages;
  /** Full-size attachments live only in this tab; the saved conversation keeps thumbnails. */
  const attachments = useRef<Attachment[]>([]);
  const batches = useRef(new Map<string, BatchHandle>());
  const abort = useRef<AbortController | null>(null);

  const previousKey = useRef(key);
  useEffect(() => {
    const previous = previousKey.current; previousKey.current = key;
    if (previous === key) return;
    // A new project gets its real id on first save: carry the conversation across instead of losing it.
    const draftSaved = previous.startsWith('draft-') && previous.split(':')[1] === key.split(':')[1] && !load(key).length;
    if (draftSaved) { localStorage.removeItem(STORE + previous); return; }
    setMessages(key ? load(key) : []); attachments.current = []; batches.current.clear();
  }, [key]);
  useEffect(() => { if (key && !busy) save(key, messages); }, [key, messages, busy]);
  useEffect(() => () => abort.current?.abort(), [learningOwner]);

  const patch = useCallback((messageId: string, change: Partial<ChatMessage> | ((message: ChatMessage) => Partial<ChatMessage>)) =>
    setMessages(list => list.map(message => message.id === messageId ? { ...message, ...(typeof change === 'function' ? change(message) : change) } : message)), []);

  /** The conversation as model input: recent turns in full, older turns as a short recap. Images only from this tab. */
  const history = useCallback((list: ChatMessage[]) => {
    const recent = list.filter(message => message.state !== 'streaming' && (message.text || message.attachments?.length || message.choices || message.brief)).slice(-HISTORY);
    const older = list.slice(0, Math.max(0, list.length - HISTORY)).filter(message => message.role === 'user').map(message => message.text.slice(0, 160));
    const items: unknown[] = [];
    if (older.length) items.push({ role: 'user', content: `Earlier requests in this conversation (for context only; the design state is the truth): ${older.join(' | ')}` }, { role: 'assistant', content: [{ type: 'output_text', text: 'Noted.' }] });
    recent.forEach((message, index) => {
      if (message.role === 'assistant') {
        const done = message.actions?.filter(action => action.status === 'done').map(action => action.detail ?? action.label) ?? [];
        const note = message.batch === 'undone' || message.batch === 'restored' ? ' [The user later undid these changes.]' : message.batch === 'rolled-back' ? ' [These changes were not kept.]' : '';
        const offered = message.choices ? `\n[Offered: ${message.choices.question} ${message.choices.options.map(option => option.label).join(' / ')}${message.choices.upload ? ` / upload a photo to draw a custom ${message.choices.upload}` : ''}]` : '';
        const asked = message.brief ? `\n[Asked a creative brief: ${message.brief.question} Ideas shown: ${message.brief.ideas.map(item => `${item.name}: ${item.sketch}`).join(' / ')}${message.brief.questions.map(item => `. ${item.question}: ${item.options.map(option => option.palette?.length ? `${option.label} (${option.palette.join(' ')})` : option.label).join(' / ')}`).join('')}]` : '';
        const text = `${message.text}${done.length ? `\n[Applied: ${done.join('; ')}]` : ''}${offered}${asked}${note}`.trim();
        if (text) items.push({ role: 'assistant', content: [{ type: 'output_text', text }] });
        return;
      }
      const numbered = (message.attachments ?? []).map(attachment => ({ attachment, number: attachments.current.findIndex(item => item.id === attachment.id) + 1 }));
      const parts: unknown[] = [{ type: 'input_text', text: message.text + (numbered.length ? `\n(Attached: ${numbered.map(({ attachment, number }) => `${number > 0 ? `#${number} ` : ''}${attachment.name}`).join(', ')})` : '') }];
      const withImages = index >= recent.length - 6;
      for (const { number } of numbered) if (withImages && number > 0) parts.push({ type: 'input_image', image_url: attachments.current[number - 1].dataUrl });
      items.push({ role: 'user', content: parts });
    });
    return items;
  }, []);

  const contextFor = useCallback((target: AssistantAdapter) => ({
    ...target.context('summary'),
    selected: target.selection(),
    ...(target.scope.includes('artwork') ? { idea_memory: ideaMemory() } : {}),
    attachments_available: attachments.current.map((item, index) => `#${index + 1} ${item.name}`),
    brand_kit: brandRef.current ? { name: brandRef.current.name, items: brandRef.current.items.length } : 'none',
  }), []);

  /** Runs one tool through the adapter, after validating it against the registry and getting approval if needed. */
  const runTool = useCallback(async (target: AssistantAdapter, messageId: string, name: string, rawArgs: string, signal: AbortSignal, state: { batchOpen: boolean; request: string; asked?: string;billing?:AiCustomerRequest }): Promise<ToolOutcome> => {
    const spec = TOOL_BY_NAME.get(name);
    if (!spec || !spec.builders.some(area => target.scope.includes(area))) return { ok: false, error: `The tool ${name} is not available ${target.title ? `in the ${target.title}` : 'here'}.` };
    let args: Record<string, unknown>;
    try { args = JSON.parse(rawArgs || '{}'); } catch { return { ok: false, error: 'The arguments were not valid JSON.' }; }
    const errors = validateArgs(spec.parameters, args);
    if (errors.length) return { ok: false, error: `Invalid arguments: ${errors.slice(0, 6).join('; ')}` };
    if (spec.name === 'get_design_state') return { ok: true, summary: 'Read the design', data: { ...target.context(args.detail === 'full' ? 'full' : 'summary'), selected: target.selection() } };
    if (spec.name === 'search_design_knowledge') return { ok: true, summary: 'Checked design guidance', data: searchKnowledge(String(args.query), args.topic as string | undefined) };
    if (spec.name === 'analyse_reference') {
      const file = attachments.current[Number(args.image) - 1];
      if (!file || file.kind !== 'image') return { ok: false, error: `There is no image #${args.image} in this chat.` };
      setPhase(spec.label);
      try {
        const crop=args.crop?await cropImage(file.dataUrl,args.crop as {x:number;y:number;width:number;height:number}):null;
        const result = await analyseReference(crop?.dataUrl??file.dataUrl);
        const sizing = result.stripes ? ` · ${result.stripes.direction} stripes, about ${result.stripes.repeats_across_garment} repeats` : '';
        return { ok: true, summary: `Read ${result.colours.length} colours from ${file.name}${sizing}`, data: result };
      } catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'The image could not be measured.' }; }
    }
    if (spec.name === 'get_brand_kit') {
      const kit = brandRef.current;
      if (!kit) return { ok: true, summary: 'No Brand Kit yet', data: { brand_kit: 'none', note: 'The user has not set up a Brand Kit. Do not invent a logo.' } };
      return { ok: true, summary: `Read ${kit.name}`, data: { name: kit.name, profile: kit.profile, items: kit.items.map(item => ({ kind: item.kind, role: item.role, name: item.name, hex: item.data.hex, production_reference: item.data.confirmed && item.data.reference ? item.data.reference : undefined, font: item.data.family })) } };
    }
    if (spec.name === 'offer_choices') {
      const options = (args.choices as ChoiceOption[]).filter(option => option.label?.trim()).slice(0, 6).map(option => ({ ...option, swatch: /^#[0-9a-f]{6}$/i.test(option.swatch ?? '') ? option.swatch : undefined, palette: option.palette?.filter(item => /^#[0-9a-f]{6}$/i.test(item.hex)).slice(0, 6) }));
      if (!options.length && !args.upload_part) return { ok: false, error: 'Give at least one real choice.' };
      const upload = target.scope.includes('garment') ? args.upload_part as CustomPart | undefined : undefined;
      patch(messageId, () => ({ choices: { question: String(args.question), options, upload } }));
      return { ok: true, summary: 'Showed the options', data: { shown: true, next: 'The question is already shown with the buttons. Do not repeat it; stop here and apply nothing until the user picks.' } };
    }
    if (spec.name === 'ask_creative_brief') {
      const ideas: CreativeIdea[] = (args.ideas as CreativeIdea[]).filter(item => item.name?.trim() && item.sketch?.trim()).slice(0, 3).map(({ name, idea, sketch }) => ({ name, idea, sketch }));
      if (ideas.length < 2) return { ok: false, error: 'Offer at least two different ideas.' };
      const questions = ((args.questions as BriefQuestion[] | undefined) ?? []).slice(0, 2).map(item => ({ question: item.question, options: item.options.filter(option => option.label?.trim()).slice(0, 5).map(option => ({ label: option.label.trim(), palette: option.palette?.filter(hex => /^#[0-9a-f]{6}$/i.test(hex)).slice(0, 5) })) }));
      const card: CreativeBriefCard = { question: String(args.question), ideas, questions, tip: typeof args.picture_tip === 'string' ? args.picture_tip : undefined };
      rememberIdeas('shown', ideas);
      patch(messageId, () => ({ brief: card }));
      return { ok: true, summary: 'Asked about the look', data: { shown: true, next: 'The card is on screen. Stop here: make nothing and add no text until the user answers.' } };
    }
    if (spec.name === 'check_production') { const issues = target.check(); return { ok: true, summary: issues.length ? `${issues.length} production note${issues.length === 1 ? '' : 's'}` : 'No production problems found', data: { issues, ready: !issues.some(issue => issue.level !== 'info') } }; }

    const actionId = id();
    patch(messageId, message => ({ actions: [...(message.actions ?? []), { id: actionId, label: spec.label, tool: name, status: spec.risk === 'confirm' ? 'waiting' : 'running' }] }));
    const finish = (status: ActionItem['status'], detail?: string) => patch(messageId, message => ({ actions: message.actions?.map(action => action.id === actionId ? { ...action, status, detail } : action) }));
    if (spec.risk === 'confirm') {
      const ok = await new Promise<boolean>(resolve => {
        const reason = typeof args.reason === 'string' ? args.reason : '';
        setApproval({ messageId, title: spec.label, detail: reason || 'Ceriga AI wants to make a change that removes or replaces work.', resolve });
        signal.addEventListener('abort', () => resolve(false), { once: true });
      });
      setApproval(null);
      if (!ok) { finish('declined', `${spec.label} (declined)`); return { ok: false, error: 'The user declined this change. Do not retry it; continue without it or ask what they would prefer.' }; }
      patch(messageId, message => ({ actions: message.actions?.map(action => action.id === actionId ? { ...action, status: 'running' } : action) }));
    }
    if (!state.batchOpen && spec.risk !== 'read') { target.beginBatch(state.request); state.batchOpen = true; }
    setPhase(spec.label);
    const env: ToolEnv = { attachments: attachments.current, brand: brandRef.current, request: state.asked, signal, progress: label => setPhase(label), generateImage: request => generateImage(request, signal,state.billing), editImage: request => editImage(request, signal, state.billing) };
    const canvasCue=beginCanvasEdit(actionId,name,args);
    let outcome: ToolOutcome;
    try { outcome = await target.run(name, args, env); }
    catch (error) { outcome = { ok: false, error: error instanceof Error ? error.message : 'The change could not be made.' }; }
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
    if (outcome.ok && spec.risk !== 'read') { const area = (name==='edit_surface_artwork'||name==='place_surface_image'||name==='edit_surface_structure'||name==='trace_surface_artwork') ? args.area as 'labels'|'packaging' : spec.builders.find(item => target.scope.includes(item)); if (area) target.reveal?.(name, area); }
    await nextFrame();
    if(canvasCue)finishCanvasEdit(actionId,outcome.ok,outcome.ok?outcome.data:undefined);
    const preview = outcome.ok ? (outcome.data as { preview?: unknown; name?: unknown } | undefined) : undefined;
    if (typeof preview?.preview === 'string') {
      const src = preview.preview, name = String(preview.name ?? 'Drawn part');
      patch(messageId, message => ({ previews: [...(message.previews ?? []), { src, name }] }));
      outcome = { ...outcome, data: { ...(preview as object), preview: undefined } } as ToolOutcome;
    }
    finish(outcome.ok ? 'done' : 'failed', outcome.ok ? outcome.summary : (outcome as { error: string }).error);
    return outcome;
  }, [patch]);

  const send = useCallback(async (text: string, files: Attachment[] = [], retryOf?: string) => {
    const target = adapterRef.current;
    if (!target || busy || (!text.trim() && !files.length)) return;
    attachments.current.push(...files);
    const userMessage: ChatMessage = { id: id(), role: 'user', text: text.trim(), builder: target.builder, at: Date.now(), attachments: files.map(file => ({ id: file.id, name: file.name, thumb: file.thumb })) };
    const reply: ChatMessage = { id: id(), role: 'assistant', text: '', builder: target.builder, at: Date.now(), state: 'streaming', actions: [] };
    const base = retryOf ? messagesRef.current.filter(message => message.id !== retryOf) : messagesRef.current;
    const list = [...base, userMessage];
    // Build on the newest state: picking an option marks it on the same tick, and that mark must survive.
    setMessages(current => [...(retryOf ? current.filter(message => message.id !== retryOf) : current), userMessage, reply]);
    setBusy(true);
    setPhase(files.length ? 'Reviewing your references' : 'Understanding your request');
    const controller = new AbortController(); abort.current = controller;
    const state = { billing:undefined as AiCustomerRequest|undefined,batchOpen: false, asked: text, request: text.trim().slice(0, 80) || 'Ceriga AI change' };
    const trace:AiTrace={id:reply.id,version:1,at:new Date().toISOString(),request:requestTopics(text),area:target.builder,tools:[],status:'running'};
    if(/\b(no[,. ]|instead|wrong|meant)\b/i.test(text)){const previous=[...base].reverse().find(message=>message.role==='assistant');if(previous)markTrace(previous.id,'correction',learningOwner);}
    let input = history(list), changed = false;
    const referenceRequest=files.some(file=>file.kind==='image'&&!file.loose)||attachments.current.some(file=>file.kind==='image'&&!file.loose)&&/\b(reference|recreat\w*|match\w*|same|photo|picture)\b/i.test(text);
    let visualReview:VisualReview|undefined;
    // Long replies (a full reference recreation can run 60+ tools) would pass the server's item limit and lose all
    // the work. Older finished steps are folded into one short "already done" note; recent steps stay in full.
    let headLength = input.length; let stepStarts: number[] = [];
    const compact = () => {
      if (input.length <= COMPACT_AT) return;
      const cut = stepStarts.find(start => input.length - start <= COMPACT_KEEP);
      if (!cut || cut <= headLength) return;
      const removed = input.slice(headLength, cut) as { type?: string; call_id?: string; name?: string; arguments?: string; output?: unknown }[];
      const outputs = new Map(removed.filter(item => item.type === 'function_call_output').map(item => [item.call_id, item.output]));
      const lines = removed.filter(item => item.type === 'function_call').map(call => {
        const out = outputs.get(call.call_id);
        let result = 'viewed';
        if (typeof out === 'string') { try { const r = JSON.parse(out) as { ok?: boolean; summary?: string; error?: string }; result = r.ok === false ? `FAILED: ${r.error ?? ''}` : r.summary ?? 'ok'; } catch { result = 'ok'; } }
        return `- ${call.name}(${String(call.arguments ?? '').slice(0, 140)}) → ${String(result).slice(0, 140)}`;
      });
      const note = { role: 'user', content: `[Earlier in this same reply you already ran these tools; they are applied. Do not repeat them. Read the design state if you need current ids.]\n${lines.join('\n')}`.slice(0, 38_000) };
      input = [...input.slice(0, headLength), note, ...input.slice(cut)];
      const shift = cut - headLength - 1;
      stepStarts = stepStarts.filter(start => start > cut).map(start => start - shift);
      headLength += 1;
    };
    try {
      setPhase('Reviewing credit cost');state.billing=await confirmAssistantBilling('assistant',controller.signal);setPhase(files.length ? 'Reviewing your references' : target.scope.includes('artwork') ? 'Working on your artwork' : 'Understanding your request');
      // Every artwork edit invalidates the final view, including small placement corrections.
      let artworkRevision = 0, viewedRevision = -1, reviewRounds = 0, waitingForAnswer = false, reviewWarning = '', finalArtworkText = '';
      const artworkScope = target.scope.includes('artwork');
      const needsArtworkReview = () => changed && target.scope.includes('artwork') && !waitingForAnswer;
      const stateFor = liveState(contextFor(target));
      for (let step = 0; step < MAX_STEPS; step++) {
        compact();
        const calls: { call_id: string; name: string; arguments: string }[] = [];
        let output: unknown[] = [], failure: { message: string } | null = null, stepText = '';
        await runStep({ builder: target.builder, scope: target.scope, ...stateFor(contextFor(target), input) }, event => {
          if (event.type === 'text') { if (artworkScope) stepText += event.delta; else { setPhase(''); patch(reply.id, message => ({ text: message.text + event.delta })); } }
          else if (event.type === 'tool') calls.push(event);
          else if (event.type === 'done') output = event.output;
          else if (event.type === 'error') failure = event;
        }, controller.signal,state.billing);
        if (controller.signal.aborted) throw new DOMException('Stopped', 'AbortError');
        if (failure) throw new Error((failure as { message: string }).message);
        if (!calls.length) {
          finalArtworkText = stepText;
          if (!needsArtworkReview()) break;
          if (reviewRounds > 0 && viewedRevision === artworkRevision) break;
          if (!canReviewAssistantBilling(state.billing) || reviewRounds >= 3 || step >= MAX_STEPS - 2) {
            if (viewedRevision !== artworkRevision) reviewWarning = 'The changes are applied, but the result after the latest edits has not been visually verified. Check clipping and placement before treating it as finished.';
            break;
          }
          setPhase(reviewRounds ? 'Checking the corrected layout' : 'Reviewing the finished artwork');
          const view = await runTool(target, reply.id, 'view_design', '{}', controller.signal, state), viewData = view.ok ? view.data : undefined, picture = (viewData as { image?: unknown } | undefined)?.image;
          if (typeof picture !== 'string') { reviewWarning = 'The changes are applied, but the final rendered artwork could not be inspected. Clipping and placement remain unverified.'; break; }
          trace.tools.push({name:'view_design',arguments:{review_round:reviewRounds+1},ok:view.ok});
          reviewRounds++; viewedRevision = artworkRevision;
          visualReview = updateVisualReview(visualReview, 'view_design', true, viewData, false);
          const diagnostics = (viewData as {layout_check?:unknown}|undefined)?.layout_check;
          stepStarts.push(input.length);
          input = [...input, ...output, { role: 'user', content: [{ type: 'input_text', text: ART_REVIEW + (diagnostics ? '\nRendered layout check: ' + JSON.stringify(diagnostics) : '') }, { type: 'input_image', image_url: picture }] }];
          patch(reply.id, () => ({ text: '' }));
          continue;
        }
        stepStarts.push(input.length);
        input = [...input, ...output];
        const briefCall = calls.find(call => isBriefTool(call.name));
        for (const call of calls) {
          if (briefCall && call !== briefCall) { input.push({type:'function_call_output',call_id:call.call_id,output:JSON.stringify({ok:false,error:'A question is being shown. This operation was not executed; wait for the user.'})}); continue; }
          const outcome = await runTool(target, reply.id, call.name, call.arguments, controller.signal, state);
          if (outcome.ok && isBriefTool(call.name)) waitingForAnswer = true;
          visualReview=updateVisualReview(visualReview,call.name,outcome.ok,outcome.ok?outcome.data:undefined,TOOL_BY_NAME.get(call.name)?.risk!=='read');
          if (outcome.ok && TOOL_BY_NAME.get(call.name)?.risk !== 'read') { changed = true; artworkRevision++; }
          if (outcome.ok && call.name === 'view_design' && typeof (outcome.data as {image?:unknown}|undefined)?.image === 'string') viewedRevision = artworkRevision;
          let parsed:Record<string,unknown>={};try{parsed=JSON.parse(call.arguments)}catch{}
          trace.tools.push({name:call.name,arguments:traceArguments(parsed),ok:outcome.ok});
          const comparison=(outcome.ok?outcome.data:undefined) as {comparison?:{colour_score?:number}}|undefined;
          if(typeof comparison?.comparison?.colour_score==='number')trace.score=comparison.comparison.colour_score;
          const picture = outcome.ok ? (outcome.data as { image?: unknown } | undefined)?.image : undefined;
          if (typeof picture === 'string') {
            // Keep only the newest design pictures in the loop, so requests stay small.
            let seen = 0;
            for (let i = input.length - 1; i >= 0; i--) {
              const item = input[i] as { type?: string; output?: unknown };
              if (item.type === 'function_call_output' && Array.isArray(item.output) && ++seen >= 2) item.output = JSON.stringify({ ok: true, summary: 'An earlier view of the design (picture removed).' });
            }
            const rest = { ...outcome, data: { ...((outcome as { data?: object }).data ?? {}), image: undefined } };
            input.push({ type: 'function_call_output', call_id: call.call_id, output: [{ type: 'input_text', text: toolPayload(rest) }, { type: 'input_image', image_url: picture }] });
          } else input.push({ type: 'function_call_output', call_id: call.call_id, output: toolPayload(outcome) });
        }
        if (waitingForAnswer) { patch(reply.id, {text: ''}); break; }
        // Separate the narration of each step.
        patch(reply.id, message => ({ text: message.text && !message.text.endsWith('\n') ? message.text + '\n\n' : message.text }));
        setPhase('Updating the design');
        if (step === MAX_STEPS - 1) patch(reply.id, message => ({ text: message.text + 'I stopped here to keep this change manageable. Say "continue" to carry on.' }));
      }
      if (needsArtworkReview() && viewedRevision !== artworkRevision && !reviewWarning) reviewWarning = 'The changes are applied, but the last edits have not had a final visual check. Clipping and placement remain unverified.';
      await finishAssistantBilling(state.billing, controller.signal);
      const handle = state.batchOpen ? target.commitBatch() : null;
      if (handle && changed) batches.current.set(reply.id, handle);
      patch(reply.id, message => ({ state: 'done', text: reviewWarning || (changed&&referenceRequest?referenceReviewReply((artworkScope?finalArtworkText:message.text).trim()||'Changes applied.',visualReview):(artworkScope?finalArtworkText:message.text).trim() || (changed ? 'Done.' : '')), ...(handle && changed ? { batch: 'applied' as const } : {}) }));
    } catch (error) {
      const stopped = (error as Error)?.name === 'AbortError';
      // A failure partway through keeps what was already applied (one Undo still reverses it all);
      // only Stop and undo throws the reply's changes away.
      let kept = false;
      if (state.batchOpen) {
        if (!stopped && changed) { const handle = target.commitBatch(); if (handle) { batches.current.set(reply.id, handle); kept = true; } }
        else target.rollbackBatch();
      }
      patch(reply.id, message => ({ state: stopped ? 'stopped' : 'error', error: stopped ? undefined : (error as Error)?.message || 'Something went wrong.',
        ...(kept ? { batch: 'applied' as const } : state.batchOpen && changed ? { batch: 'rolled-back' as const } : {}),
        actions: message.actions?.map(action => action.status === 'running' || action.status === 'waiting' ? { ...action, status: 'failed' as const } : action) }));
    } finally {
      await closeAiRequest(state.billing);
      trace.status=controller.signal.aborted?'stopped':state.batchOpen&&!batches.current.has(reply.id)?'no-commit':'completed';void saveAiTrace(trace,learningOwner);
      setApproval(null); setBusy(false); setPhase(''); abort.current = null;
    }
  }, [busy, contextFor, history, patch, runTool,learningOwner]);

  const stop = useCallback(() => abort.current?.abort(), []);
  const retry = useCallback((replyId: string) => {
    const list = messagesRef.current, index = list.findIndex(message => message.id === replyId), prompt = list[index - 1];
    if (index < 1 || prompt?.role !== 'user') return;
    markTrace(replyId,'retry',learningOwner);
    const files = (prompt.attachments ?? []).map(item => attachments.current.find(a => a.id === item.id)).filter((a): a is Attachment => Boolean(a));
    attachments.current = attachments.current.filter(a => !files.includes(a));
    setMessages(list.filter(message => message.id !== replyId && message.id !== prompt.id));
    messagesRef.current = list.filter(message => message.id !== replyId && message.id !== prompt.id);
    void send(prompt.text, files);
  }, [send,learningOwner]);
  const undo = useCallback((replyId: string) => {
    const handle = batches.current.get(replyId);
    if (!handle) return;
    if (handle.isLatest()) { handle.undo(); patch(replyId, { batch: 'undone' }); }
    else { handle.restore(); patch(replyId, { batch: 'restored' }); }
    markTrace(replyId,'undo',learningOwner);
    batches.current.delete(replyId);
  }, [patch,learningOwner]);
  const canUndo = useCallback((replyId: string) => batches.current.has(replyId), []);
  const clear = useCallback(() => { abort.current?.abort(); setMessages([]); attachments.current = []; batches.current.clear(); if (key) localStorage.removeItem(STORE + key); }, [key]);

  /** Pick an offered choice: it is sent as the user's next message. */
  const pick = useCallback((messageId: string, choice: string | ChoiceOption, files: Attachment[] = []) => {
    if (busy) return;
    const label = typeof choice === 'string' ? choice : choice.label, request = typeof choice === 'string' ? choice : choice.send?.trim() || choice.label;
    patch(messageId, message => ({ choices: message.choices && { ...message.choices, picked: files.length ? `upload:${message.choices.upload}` : label } }));
    void send(request, files);
  }, [busy, patch, send]);
  /** Answer the brief card: sent as the user's next message, with their pictures when they add some. */
  const answerBrief = useCallback((messageId: string, answered: BriefAnswer, files: Attachment[] = []) => {
    if (busy) return;
    patch(messageId, message => ({ brief: message.brief && { ...message.brief, answered } }));
    const ideas = messagesRef.current.find(message => message.id === messageId)?.brief?.ideas ?? [], picked = answered.picked.map(index => ideas[index]).filter(Boolean);
    if (picked.length) rememberIdeas('liked', picked);
    // The sketch they chose goes with the message, so the finished piece keeps its idea.
    const sketches = picked.filter(item => item.image).map((item): Attachment => ({ id: id(), name: `Idea sketch · ${item.name}`, kind: 'image', dataUrl: item.image!, thumb: item.image!, width: 360, height: 360, loose: true }));
    void send(briefMessage(ideas, answered), [...files.map(file => ({ ...file, loose: true })), ...sketches].slice(0, 8));
  }, [busy, patch, send]);
  /** The full-size picture for an attachment sent in this tab (saved chats keep only thumbnails). */
  const fullImage = useCallback((id: string) => attachments.current.find(item => item.id === id)?.dataUrl, []);
  return { messages, busy, phase, approval, send, stop, retry, undo, canUndo, clear, pick, answerBrief, fullImage };
}
