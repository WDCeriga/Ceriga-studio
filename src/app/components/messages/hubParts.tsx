import { useEffect, useRef, useState } from 'react';
import { FileText, Mic, Pause, Play, Square, X } from 'lucide-react';
import { activeLocale, translateInterface } from '../../i18n/i18n';
import { MessageImagePreview } from '../MessageImagePreview';
import { languageName, useTranslated } from '../../lib/chatTranslate';
import type { ChatAttachment } from '../../data/superadminMock';

/** Shared pieces of the Messages redesign (Figma "redesigned pages" → Messages · MF / SA). */
export const h = (key: string, values?: Record<string, unknown>) => translateInterface('msgHub.' + key, values);
export const errorText = (cause: unknown, fallback = 'genericError') => (cause as { message?: string } | null)?.message || h(fallback);

const COLORS = ['#2f6b3f', '#2b5f93', '#8a5a2b', '#5a4a8a', '#2f6f6a', '#7a3b5c', '#4f5d2f', '#33557a'];
export const BRAND = '#9b2c2c';
export function colorFor(id: string) { let sum = 0; for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) >>> 0; return COLORS[sum % COLORS.length]; }
export function initials(name: string) {
  const parts = name.replace(/[·↔#].*$/, '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? '')).toUpperCase();
}
export function Avatar({ text, color, round = false, size = 'md' }: { text: string; color: string; round?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`mh-avatar mh-avatar-${size}${round ? ' is-round' : ''}`} style={{ background: color }} aria-hidden>{text}</span>;
}
export const firstName = (name: string) => name.split(/\s+/)[0] || name;
export function joinNames(names: string[]) {
  try { return new Intl.ListFormat(activeLocale(), { style: 'long', type: 'conjunction' }).format(names); } catch { return names.join(', '); }
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(activeLocale(), { hour: '2-digit', minute: '2-digit' });
/** List time: clock today, "Yesterday", weekday this week, then a short date. */
export function listTime(iso?: string | null, now = new Date()) {
  if (!iso) return '';
  const date = new Date(iso), days = Math.floor((new Date(now.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 864e5);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (days <= 0) return minutes < 1 ? h('justNow') : minutes < 60 ? h('minutesShort', { count: minutes }) : clock(iso);
  if (days === 1) return h('yesterday');
  if (days < 7) return date.toLocaleDateString(activeLocale(), { weekday: 'short' });
  return date.toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short' });
}
export function fileSize(bytes?: number) {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
const duration = (seconds?: number) => { const s = Math.max(0, Math.round(seconds ?? 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const extension = (name: string) => name.split('.').pop()?.slice(0, 4).toUpperCase() || 'FILE';

/** A message body, shown in the reader's language when the browser can translate it on this computer. */
export function MessageText({ text, lang, reader, translate }: { text: string; lang: string | null; reader: string; translate: boolean }) {
  const translated = useTranslated(text, lang, reader, translate);
  const [original, setOriginal] = useState(false);
  if (!text.trim()) return null;
  return <>
    <p className="mh-text">{translated && !original ? translated : text}</p>
    {translated && <p className="mh-translated">{h(original ? 'originalIn' : 'translatedFrom', { language: languageName(lang, activeLocale()) })} · <button type="button" onClick={() => setOriginal(value => !value)}>{h(original ? 'seeTranslation' : 'seeOriginal')}</button></p>}
  </>;
}

/** Voice note player: play/pause, a simple wave and the length. Transcripts are not made. */
export function VoicePlayer({ file, dark }: { file: ChatAttachment; dark?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false), [progress, setProgress] = useState(0), [length, setLength] = useState(file.duration ?? 0);
  const bars = Array.from({ length: 22 }, (_, index) => 30 + ((file.name.charCodeAt(index % file.name.length) * (index + 7)) % 70));
  return <span className={'mh-voice' + (dark ? ' is-dark' : '')}>
    <button type="button" aria-label={h(playing ? 'pauseVoice' : 'playVoice')} disabled={!file.url} onClick={() => { const el = audio.current; if (!el) return; if (el.paused) void el.play(); else el.pause(); }}>
      {playing ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
    </button>
    <span className="mh-wave" aria-hidden>{bars.map((height, index) => <i key={index} style={{ height: height + '%', opacity: index / bars.length <= progress ? 1 : .45 }} />)}</span>
    <span className="mh-voice-time">{duration(length)}</span>
    <audio ref={audio} src={file.url || undefined} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => { setPlaying(false); setProgress(0); }} onLoadedMetadata={event => { const value = event.currentTarget.duration; if (Number.isFinite(value) && value > 0) setLength(value); }}
      onTimeUpdate={event => { const el = event.currentTarget; if (el.duration) setProgress(el.currentTime / el.duration); }} />
  </span>;
}

export function Attachments({ files, dark }: { files: ChatAttachment[]; dark?: boolean }) {
  const images = files.filter(file => file.kind === 'image'), others = files.filter(file => file.kind !== 'image');
  return <>
    {images.length > 0 && <div className="mh-photos">{images.map((file, index) => <MessageImagePreview key={index} appearance="light" url={file.url} name={file.name} className="mh-photo"><span className="sr-only">{file.name}</span></MessageImagePreview>)}</div>}
    {others.map((file, index) => file.kind === 'audio' ? <VoicePlayer key={index} file={file} dark={dark} />
      : <a key={index} className="mh-file" href={file.url || undefined} download={file.name} target="_blank" rel="noopener noreferrer"><span className="mh-file-ext">{extension(file.name)}</span><span><strong>{file.name}</strong><small>{fileSize(file.size)}</small></span></a>)}
  </>;
}

export type Pending = ChatAttachment & { id: string };
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export function pendingFrom(files: File[], onReject: (message: string) => void, kind?: 'audio', seconds?: number): Pending[] {
  const accepted: Pending[] = [];
  for (const file of files) {
    if (file.size === 0 || file.size > MAX_FILE_BYTES) { onReject(h('fileTooLarge', { name: file.name })); continue; }
    accepted.push({ id: 'pending-' + Math.random().toString(36).slice(2), kind: kind ?? (file.type.startsWith('image/') ? 'image' : 'file'), name: file.name, size: file.size,
      mimeType: file.type, url: URL.createObjectURL(file), ...(seconds ? { duration: seconds } : {}) });
  }
  return accepted;
}
export const revoke = (files: { url?: string }[]) => files.forEach(file => { if (file.url?.startsWith('blob:')) try { URL.revokeObjectURL(file.url); } catch { /* already gone */ } });
export function PendingList({ files, disabled, onRemove }: { files: Pending[]; disabled: boolean; onRemove: (id: string) => void }) {
  return <ul className="mh-pending">{files.map(file => <li key={file.id}>
    {file.kind === 'image' ? <img src={file.url} alt="" /> : file.kind === 'audio' ? <Mic size={14} aria-hidden /> : <FileText size={14} aria-hidden />}
    <span>{file.kind === 'audio' ? h('voiceNote', { length: duration(file.duration) }) : file.name}</span>
    <button type="button" disabled={disabled} aria-label={h('removeFile', { name: file.name })} onClick={() => onRemove(file.id)}><X size={12} aria-hidden /></button>
  </li>)}</ul>;
}

/** Records a voice note with the microphone; the result is attached like a file. */
export function VoiceButton({ disabled, onRecorded, onError }: { disabled: boolean; onRecorded: (file: File, seconds: number) => void; onError: (message: string) => void }) {
  const [recording, setRecording] = useState(false), [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null), chunks = useRef<Blob[]>([]), started = useRef(0), keep = useRef(true), stream = useRef<MediaStream | null>(null);
  useEffect(() => { if (!recording) return; const timer = window.setInterval(() => setSeconds(Math.round((Date.now() - started.current) / 1000)), 500); return () => window.clearInterval(timer); }, [recording]);
  useEffect(() => () => { keep.current = false; recorder.current?.state === 'recording' && recorder.current.stop(); stream.current?.getTracks().forEach(track => track.stop()); }, []);
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { onError(h('voiceUnsupported')); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const next = new MediaRecorder(stream.current); chunks.current = []; keep.current = true;
      next.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data); };
      next.onstop = () => {
        stream.current?.getTracks().forEach(track => track.stop()); setRecording(false);
        const length = Math.max(1, Math.round((Date.now() - started.current) / 1000));
        if (!keep.current || !chunks.current.length) return;
        const type = next.mimeType || 'audio/webm';
        onRecorded(new File(chunks.current, `voice-note-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type }), length);
      };
      recorder.current = next; started.current = Date.now(); setSeconds(0); next.start(); setRecording(true);
    } catch { onError(h('microphoneBlocked')); }
  }
  if (recording) return <span className="mh-recording" role="status">
    <i aria-hidden />{h('recording', { length: duration(seconds) })}
    <button type="button" className="mh-btn" onClick={() => { keep.current = true; recorder.current?.stop(); }}><Square size={11} aria-hidden />{h('stop')}</button>
    <button type="button" className="mh-btn" onClick={() => { keep.current = false; recorder.current?.stop(); }}>{h('cancel')}</button>
  </span>;
  return <button type="button" className="mh-btn" disabled={disabled} onClick={() => void start()}>{h('voice')}</button>;
}
