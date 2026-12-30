import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowUp, Check, ChevronDown, Copy, ImageUp, Loader2, Maximize2, Minimize2, Paperclip, RotateCcw, Square, SquarePen, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { WoolMark } from './WoolMark';
import { ReplyText } from './ReplyText';
import { ChoiceVisual, hasVisual } from './ChoiceVisual';
import { useBrandKit } from '../../lib/brandKit';
import { assistantRoute, ATTACH_ACCEPT, readAttachment, type Attachment } from './transport';
import { CreativeBrief, type BriefAnswer } from './CreativeBrief';
import { useAssistant, type ActionItem, type ChatMessage, type ChoiceOption } from './useAssistant';
import { TOOL_BY_NAME } from '../../../../shared/assistant/tools';
import type { AssistantAdapter } from './types';
import type { CustomPart } from './builderAdapter';
import './assistant.css';
import { LiveDesignActivity } from './LiveDesignActivity';

type Rect = { x: number; y: number; w: number; h: number };
const LAYOUT_KEY = 'ceriga.ai.panel.v1';
const MIN_W = 300, MIN_H = 280, EDGE = 8, TOP = 52;
const clampRect = (r: Rect): Rect => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(Math.max(r.w, MIN_W), vw - EDGE * 2), h = Math.min(Math.max(r.h, MIN_H), vh - TOP - EDGE);
  return { w, h, x: Math.min(Math.max(r.x, EDGE), vw - w - EDGE), y: Math.min(Math.max(r.y, TOP), vh - h - EDGE) };
};
const loadRect = (): Rect | null => { try { const r = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null'); return r && [r.x, r.y, r.w, r.h].every(Number.isFinite) ? clampRect(r) : null; } catch { return null; } };
type Handle = 'move' | 'w' | 'e' | 's' | 'sw' | 'se';

/**
 * Ceriga AI panel: floats over the right of the canvas, opens and closes without touching the design.
 * One panel for every Builder; the adapter supplies the Builder's context, tools and suggestions.
 */
/** A job the Builder hands to Ceriga AI, such as redrawing the prints of an uploaded design. Sent once. */
export type AssistantTask = { id: string; text: string; files: Attachment[] };

export function AssistantPanel({ adapter, open, onClose, start, task }: { adapter: AssistantAdapter | null; open: boolean; onClose: () => void; start?: string; task?: AssistantTask | null }) {
  const { kit } = useBrandKit();
  const ai = useAssistant(adapter, kit);
  const [viewer, setViewer] = useState<{ src: string; alt: string } | null>(null);
  const closeViewer = useCallback(() => setViewer(null), []);
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState('');
  const [available, setAvailable] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const pinned = useRef(true);
  const panel = useRef<HTMLElement>(null);
  /** null = docked on the right. Moving or resizing it floats it; double-click the header to dock it again. */
  const [rect, setRect] = useState<Rect | null>(() => typeof window === 'undefined' ? null : loadRect());
  const [focus, setFocus] = useState(false);
  const gesture = useRef<{ handle: Handle; x: number; y: number; start: Rect } | null>(null);
  /** Set when the user chose "Upload a photo" for a missing part: the photo is sent straight away to be drawn. */
  const drawFor = useRef<{ part: CustomPart; messageId: string } | null>(null);

  useEffect(() => { void assistantRoute().then(route => setAvailable(route.kind === 'none' ? route.reason : '')); }, []);
  useEffect(() => { if (open) requestAnimationFrame(() => input.current?.focus()); }, [open]);
  // A garment started from a description: send it once, as soon as Ceriga AI can answer (or leave it ready to send).
  const startSent = useRef(false);
  useEffect(() => {
    if (!open || !start || startSent.current || available === null || !adapter || ai.busy) return;
    startSent.current = true;
    if (available) { setDraft(start); return; }
    pinned.current = true;
    void ai.send(start);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, start, available, adapter, ai.busy]);
  const taskSent = useRef('');
  useEffect(() => {
    if (!open || !task || taskSent.current === task.id || available === null || !adapter?.scope.includes('artwork') || ai.busy) return;
    taskSent.current = task.id;
    if (available) { setDraft(task.text); setFiles(task.files.slice(0, 8)); return; }
    pinned.current = true;
    void ai.send(task.text, task.files);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task, available, adapter, ai.busy]);
  useEffect(() => { const el = list.current; if (el && pinned.current) el.scrollTop = el.scrollHeight; }, [ai.messages, ai.phase, ai.approval]);
  useEffect(() => {
    const el = input.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 168) + 'px';
  }, [draft]);

  useEffect(() => { if (rect) localStorage.setItem(LAYOUT_KEY, JSON.stringify(rect)); else localStorage.removeItem(LAYOUT_KEY); }, [rect]);
  useEffect(() => {
    const keep = () => setRect(current => current && clampRect(current));
    window.addEventListener('resize', keep); return () => window.removeEventListener('resize', keep);
  }, []);
  // Docked, it takes the place of the right-hand panel, so the two never show through each other.
  useEffect(() => { const root = document.documentElement; root.classList.toggle('cai-docked', open && !rect); return () => root.classList.remove('cai-docked'); }, [open, rect]);
  // Focus mode hides the Builder's side panels: just the canvas, its controls and Ceriga AI.
  useEffect(() => {
    const root = document.documentElement, on = focus && open;
    root.classList.toggle('cai-focus', on);
    root.style.setProperty('--cai-reserve', on && !rect ? `${(panel.current?.offsetWidth ?? 372) + 24}px` : '0px');
    if (on) window.dispatchEvent(new Event('resize'));
    return () => { root.classList.remove('cai-focus'); root.style.removeProperty('--cai-reserve'); };
  }, [focus, open, rect]);
  const startGesture = (handle: Handle) => (event: ReactPointerEvent) => {
    if (event.button !== 0 || (handle === 'move' && (event.target as Element).closest('button,input,textarea,a'))) return;
    const box = panel.current?.getBoundingClientRect(); if (!box) return;
    event.preventDefault(); (event.currentTarget as Element).setPointerCapture(event.pointerId);
    gesture.current = { handle, x: event.clientX, y: event.clientY, start: { x: box.left, y: box.top, w: box.width, h: box.height } };
    if (handle === 'move') panel.current?.setAttribute('data-moving', '');
  };
  const moveGesture = (event: ReactPointerEvent) => {
    const g = gesture.current; if (!g) return;
    const dx = event.clientX - g.x, dy = event.clientY - g.y, s0 = g.start;
    if (g.handle === 'move') { setRect(clampRect({ ...s0, x: s0.x + dx, y: s0.y + dy })); return; }
    let { x, w, h } = s0;
    if (g.handle.includes('w')) { const nw = Math.max(MIN_W, s0.w - dx); x = s0.x + s0.w - nw; w = nw; }
    if (g.handle.includes('e')) w = s0.w + dx;
    if (g.handle.includes('s')) h = s0.h + dy;
    setRect(clampRect({ x, y: s0.y, w, h }));
  };
  const endGesture = () => { gesture.current = null; panel.current?.removeAttribute('data-moving'); };
  const gestureProps = (handle: Handle) => ({ onPointerDown: startGesture(handle), onPointerMove: moveGesture, onPointerUp: endGesture, onPointerCancel: endGesture });

  const briefFor = useRef<{ messageId: string; answer: BriefAnswer } | null>(null);
  const answerBrief = (messageId: string, answer: BriefAnswer) => {
    if (answer.how !== 'upload') { pinned.current = true; ai.answerBrief(messageId, answer); return; }
    briefFor.current = { messageId, answer }; picker.current?.click();
  };
  const attach = async (picked: File[]) => {
    if (!picked.length) return;
    setReading(true); setNotice('');
    try {
      const read: Attachment[] = [];
      for (const file of picked.slice(0, 8)) {
        try { read.push(...await readAttachment(file)); } catch (error) { setNotice((error as Error).message); }
      }
      const brief = briefFor.current; briefFor.current = null;
      if (brief && read.length) { pinned.current = true; ai.answerBrief(brief.messageId, brief.answer, read.slice(0, 8)); return; }
      const ask = drawFor.current; drawFor.current = null;
      if (ask && read.length) { pinned.current = true; ai.pick(ask.messageId, `Draw a custom ${ask.part} from this photo.`, read.slice(0, 1)); return; }
      setFiles(current => [...current, ...read].slice(0, 8));
      if (picked.length > 8) setNotice('Up to 8 images per message.');
    } finally { setReading(false); }
  };
  const submit = () => {
    if (ai.busy || reading || (!draft.trim() && !files.length)) return;
    const text = draft.trim() || 'Here are my references.';
    pinned.current = true;
    void ai.send(text, files);
    setDraft(''); setFiles([]); setNotice('');
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
  };
  const onPaste = (event: ClipboardEvent) => {
    // Word, Excel and web pages copy a picture along with the text: the text wins.
    if (event.clipboardData.getData('text/plain').trim()) return;
    const images = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
    if (images.length) { event.preventDefault(); briefFor.current = null; void attach(images); }
  };
  const onDrop = (event: DragEvent) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); briefFor.current = null; void attach([...event.dataTransfer.files]); };

  const activity = <LiveDesignActivity busy={ai.busy} phase={ai.phase} actions={ai.messages.at(-1)?.actions ?? []} waiting={Boolean(ai.approval)} />;
  if (!adapter) return null;
  if (!open) return activity;
  const selection = adapter.selection()?.replace(/\s*\(id [^)]*\)$/, '') ?? null;
  const empty = !ai.messages.length;
  return (<>{activity}
    <aside ref={panel} className="cai" data-floating={rect ? '' : undefined} data-focus={focus ? '' : undefined} role="complementary" aria-label="Ceriga AI"
      style={rect ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h } as CSSProperties : undefined} onDragOver={event => event.dataTransfer.types.includes('Files') && event.preventDefault()} onDrop={onDrop}
      onKeyDown={event => { if (event.key === 'Escape' && !ai.approval) { event.stopPropagation(); onClose(); } }}>
      {(['w', 'e', 's', 'sw', 'se'] as const).map(handle => <div key={handle} className={`cai-resize cai-resize-${handle}`} aria-hidden="true" {...gestureProps(handle)} />)}
      <header className="cai-head" {...gestureProps('move')} onDoubleClick={event => { if (!(event.target as Element).closest('button')) setRect(null); }}>
        <span className="cai-grip" aria-hidden="true" />
        <div><WoolMark size={18} busy={ai.busy} /><strong>Ceriga AI</strong>{adapter.title && <span>{adapter.title}</span>}</div>
        <div className="cai-head-actions">
          {!empty && (confirmClear
            ? <span className="cai-clear-confirm">Start over? <button type="button" onClick={() => { ai.clear(); setConfirmClear(false); }}>Clear chat</button><button type="button" onClick={() => setConfirmClear(false)}>Keep</button></span>
            : <button type="button" className="cai-icon" onClick={() => setConfirmClear(true)} disabled={ai.busy} data-tip="New chat" data-tip-align="end" aria-label="New chat"><SquarePen size={16} /></button>)}
          <button type="button" className="cai-icon" onClick={() => setFocus(value => !value)} aria-pressed={focus} aria-label={focus ? 'Exit focus mode' : 'Focus mode'} data-tip={focus ? 'Show side panels' : 'Focus mode'} data-tip-align="end">{focus ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
          <button type="button" className="cai-icon" onClick={onClose} aria-label="Close Ceriga AI" data-tip="Close · Esc" data-tip-align="end"><X size={16} /></button>
        </div>
      </header>

      <div className="cai-list" ref={list} onScroll={event => { const el = event.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }} aria-live="polite">
        {empty && <div className="cai-empty">
          <WoolMark size={30} className="cai-empty-mark" />
          <p>{adapter.title ? `Describe what you want to make or change. I'll work in the ${adapter.title} for you.` : 'Describe what you want to make or change.'}</p>
          <div className="cai-suggestions">{adapter.suggestions().map(prompt => <button key={prompt} type="button" onClick={() => { setDraft(prompt); input.current?.focus(); }}>{prompt}</button>)}</div>
        </div>}
        {ai.messages.map((message, index) => <Message onOpen={setViewer} fullImage={ai.fullImage} key={message.id} message={message} last={index === ai.messages.length - 1} phase={ai.phase}
          canUndo={ai.canUndo(message.id)} onUndo={() => ai.undo(message.id)} onRetry={() => ai.retry(message.id)} busy={ai.busy}
          onPick={option => { pinned.current = true; ai.pick(message.id, option); }} onBrief={answer => answerBrief(message.id, answer)} onUpload={part => { drawFor.current = { part, messageId: message.id }; picker.current?.click(); }} />)}
        {ai.approval && <div className="cai-approval" role="alertdialog" aria-label={ai.approval.title}>
          <strong>{ai.approval.title}?</strong>
          <p>{ai.approval.detail}</p>
          <div><button type="button" className="cai-primary" onClick={() => ai.approval?.resolve(true)} autoFocus>Allow</button><button type="button" onClick={() => ai.approval?.resolve(false)}>Don't</button></div>
        </div>}
      </div>

      <div className="cai-compose">
        {available && <p className="cai-notice" role="status">{available}</p>}
        {notice && <p className="cai-notice" role="status">{notice}</p>}
        {(files.length > 0 || reading) && <ul className="cai-files" aria-label="Attachments">
          {files.map(file => <li key={file.id}><img src={file.thumb} alt="" /><span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(current => current.filter(item => item.id !== file.id))}><X size={12} /></button></li>)}
          {reading && <li className="is-reading"><Loader2 size={14} className="cai-spin" /><span>Reading…</span></li>}
        </ul>}
        {selection && <p className="cai-selection" >Selected: {selection.charAt(0).toUpperCase() + selection.slice(1)}</p>}
        <div className="cai-field">
          <textarea ref={input} rows={1} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={onKey} onPaste={onPaste}
            placeholder={empty ? 'e.g. ' + (adapter.suggestions()[0] ?? 'Make it oversized') : 'Ask for a change…'} aria-label="Message Ceriga AI" disabled={Boolean(available)} />
          <div className="cai-field-row">
            <button type="button" className="cai-icon" onClick={() => { drawFor.current = null; briefFor.current = null; picker.current?.click(); }} disabled={ai.busy || Boolean(available)} aria-label="Attach images or a PDF" data-tip="Attach images or a PDF" data-tip-side="top" data-tip-align="start"><Paperclip size={16} /></button>
            <input ref={picker} type="file" accept={ATTACH_ACCEPT} multiple hidden onChange={event => { void attach([...(event.target.files ?? [])]); event.target.value = ''; }} />
            {ai.busy
              ? <button type="button" className="cai-send is-stop" onClick={ai.stop} aria-label="Stop" data-tip="Stop and undo this reply" data-tip-side="top" data-tip-align="end"><Square size={12} fill="currentColor" /></button>
              : <button type="button" className="cai-send" onClick={submit} disabled={reading || Boolean(available) || (!draft.trim() && !files.length)} aria-label="Send"><ArrowUp size={16} /></button>}
          </div>
        </div>
      </div>
    </aside>{viewer && <ImageViewer image={viewer} onClose={closeViewer} />}</>
  );
}

/** Copies a whole message. Where the browser refuses, it says so: the text can still be selected. */
function CopyText({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const timer = setTimeout(() => setState('idle'), 1800); return () => clearTimeout(timer); }, [state]);
  const copy = async () => { try { await navigator.clipboard.writeText(text.replace(/\*\*/g, '')); setState('copied'); } catch { setState('failed'); } };
  return <button type="button" className="cai-copy" onClick={() => void copy()} aria-live="polite">{state === 'copied' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}{state === 'copied' ? 'Copied' : state === 'failed' ? 'Select the text to copy it' : 'Copy'}</button>;
}

function Message({ message, last, phase, canUndo, onUndo, onRetry, busy, onPick, onUpload, onOpen, fullImage, onBrief }: { onBrief: (answer: BriefAnswer) => void; onOpen: (image: { src: string; alt: string }) => void; fullImage: (id: string) => string | undefined; message: ChatMessage; last: boolean; phase: string; canUndo: boolean; onUndo: () => void; onRetry: () => void; busy: boolean; onPick: (option: ChoiceOption) => void; onUpload: (part: CustomPart) => void }) {
  if (message.role === 'user') return <div className="cai-user">
    {!!message.attachments?.length && <div className="cai-user-files">{message.attachments.map((file, index) => file.thumb ? <button key={file.id} type="button" className="cai-open" aria-label={`Enlarge ${file.name}`} onClick={() => onOpen({ src: fullImage(file.id) ?? file.thumb, alt: file.name })}><img src={file.thumb} alt={file.name} /></button> : <span key={file.id}>Image {index + 1}</span>)}</div>}
    {message.text && <><p data-allow-select>{message.text}</p><CopyText text={message.text} /></>}
  </div>;
  const streaming = message.state === 'streaming';
  return <div className="cai-reply">
    {!!message.actions?.length && <ActionSummary actions={message.actions} working={streaming} />}
    {message.text && <div data-allow-select><ReplyText text={message.text} /></div>}
    {!!message.previews?.length && <div className="cai-previews">{message.previews.map((item, index) => <figure key={index}><button type="button" className="cai-open" aria-label={`Enlarge ${item.name}`} onClick={() => onOpen({ src: item.src, alt: item.name })}><img src={item.src} alt={item.name} /></button><figcaption>{item.name}</figcaption></figure>)}</div>}
    {message.choices && message.state !== 'streaming' && <Choices choices={message.choices} busy={busy} onPick={onPick} onUpload={onUpload} />}
    {message.brief && <CreativeBrief brief={message.brief} busy={busy} onAnswer={onBrief} />}
    {streaming && last && phase && !message.actions?.some(action => action.status === 'running' || action.status === 'waiting') && <p className="cai-phase"><WoolMark size={15} busy />{phase}…</p>}
    {message.text && !streaming && <CopyText text={message.text} />}
    {message.state === 'error' && <p className="cai-error"><span data-allow-select>{message.error}</span>{message.batch === 'rolled-back' ? ' Your design is as it was before.' : message.batch === 'applied' ? ' The changes made so far are kept.' : ''} <button type="button" onClick={onRetry} disabled={busy}>Retry</button></p>}
    {message.state === 'stopped' && <p className="cai-muted">Stopped.{message.batch === 'rolled-back' ? ' Changes from this reply were undone.' : ''}</p>}
    {(message.state === 'done' || message.state === 'error') && message.batch === 'applied' && canUndo && <button type="button" className="cai-undo" onClick={onUndo} disabled={busy}><RotateCcw size={12} />Undo these changes</button>}
    {(message.batch === 'undone' || message.batch === 'restored') && <p className="cai-muted">{message.batch === 'undone' ? 'Undone.' : 'Design restored to before this change.'}</p>}
  </div>;
}

const ARTWORK_TOOLS = /^(draw_artwork|finish_redraw|edit_drawn_shapes|create_text|create_shape|update_object|apply_effect|transform_objects|edit_artwork_structure|generate_artwork|edit_artwork_image|place_object|place_reference_image|trace_artwork|align_objects|arrange_layer|delete_objects|replace_all_artwork|edit_surface_artwork|place_surface_image|apply_image_filter|create_pattern|update_pattern|add_distress|select_object)$/;
const areaOf = (tool = '') => /label/.test(tool) ? 'Labels' : /packaging/.test(tool) ? 'Packaging' : ARTWORK_TOOLS.test(tool) ? 'Artwork' : 'Garment';
/** Plain wording for a finished step: no internal words, no raw codes. */
const plain = (action: ActionItem) => (action.detail ?? action.label).replace(/\bnative\s+/gi, '').replace(/\beditable\s+/gi, '').replace(/\s*\(library:[^)]*\)/i, '');

/**
 * What Ceriga AI did, without a wall of ticks: one live line while it works, then a single summary
 * ("Made 24 changes · Garment, Labels") that opens to the full list. Reads and looks are not counted as changes.
 */
function ActionSummary({ actions, working }: { actions: ActionItem[]; working: boolean }) {
  const [open, setOpen] = useState(false);
  const changes = actions.filter(action => !action.tool || TOOL_BY_NAME.get(action.tool)?.risk !== 'read');
  const done = changes.filter(action => action.status === 'done'&&action.tool!=='add_spec_note');
  const notes=changes.filter(action=>action.status==='done'&&action.tool==='add_spec_note');
  const missed = changes.filter(action => action.status === 'failed' || action.status === 'declined');
  const current = [...actions].reverse().find(action => action.status === 'running' || action.status === 'waiting');
  // Between tool calls the reply's own status line ("Updating the design…") speaks; show nothing twice.
  if (working && !open && !current) return null;
  if (working && !open) return <p className="cai-live" aria-live="polite">
    <Loader2 size={13} className="cai-spin" /><span>{current!.label}…</span>{done.length > 0 && <small>{done.length} {done.length === 1 ? 'change' : 'changes'} so far</small>}
  </p>;
  if (!done.length && !missed.length&&!notes.length) return null;
  const areas = [...new Set(done.map(action => areaOf(action.tool)))];
  return <div className="cai-summary" data-open={open || undefined}>
    <button type="button" className="cai-summary-head" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <span>{done.length ? `Made ${done.length} ${done.length === 1 ? 'change' : 'changes'}` : notes.length?`Saved ${notes.length} ${notes.length===1?'note':'notes'}`:'No changes made'}</span>
      {areas.length > 0 && <small>{areas.join(', ')}</small>}{done.length>0&&notes.length>0&&<small>{notes.length} {notes.length===1?'note':'notes'}</small>}
      {missed.length > 0 && <small className="cai-summary-miss">{missed.length} skipped</small>}
      <ChevronDown size={13} aria-hidden="true" />
    </button>
    {open && <ul className="cai-summary-list">{changes.map(action => <li key={action.id} data-status={action.status}>
      <span>{action.status === 'failed' ? `${action.label} (couldn’t be done)` : action.status === 'declined' ? `${action.label} (you said no)` : plain(action)}</span>
    </li>)}</ul>}
  </div>;
}

function Choices({ choices, busy, onPick, onUpload }: { choices: NonNullable<ChatMessage['choices']>; busy: boolean; onPick: (option: ChoiceOption) => void; onUpload: (part: CustomPart) => void }) {
  const picked = choices.picked;
  const visual = choices.options.some(hasVisual);
  return <div className="cai-choices" role="group" aria-label={choices.question} data-visual={visual || undefined}>
    {!!choices.question && <p>{choices.question}</p>}
    <div>
      {choices.options.map(option => <button key={option.label} type="button" disabled={busy || Boolean(picked)} aria-pressed={picked === option.label} onClick={() => onPick(option)}>
        {visual && <ChoiceVisual option={option} />}
        {visual && picked === option.label && <i className="cai-tile-check" aria-hidden="true"><Check size={11} strokeWidth={2.6} /></i>}
        <span>{option.label}</span>{option.detail && <small>{option.detail}</small>}
      </button>)}
      {choices.upload && <button type="button" className="cai-choice-upload" disabled={busy} aria-pressed={picked === `upload:${choices.upload}`} onClick={() => onUpload(choices.upload!)}>
        <ImageUp size={14} aria-hidden="true" /><span>Upload a photo</span><small>Ceriga draws the {choices.upload} and puts it on your garment</small>
      </button>}
    </div>
  </div>;
}

/** A chat picture at full size: click outside, the close button or Esc to go back. */
function ImageViewer({ image, onClose }: { image: { src: string; alt: string }; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); back?.focus?.({ preventScroll: true }); };
  }, [onClose]);
  return createPortal(
    <div className="cai-viewer" role="dialog" aria-modal="true" aria-label={image.alt} onClick={onClose}>
      <img src={image.src} alt={image.alt} onClick={event => event.stopPropagation()} />
      <button ref={close} type="button" className="cai-viewer-close" aria-label="Close picture" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      {image.alt && <p className="cai-viewer-name">{image.alt}</p>}
    </div>,
    document.body,
  );
}
