import { useId, useState } from 'react';
import { Check, ImageUp, RefreshCw } from 'lucide-react';
import type { CreativeIdea } from './creativeIdeas';

export type BriefQuestion = { question: string; options: { label: string; palette?: string[] }[] };
/** `picked` holds places in the card's own list of ideas. */
export type BriefAnswer = { picked: number[]; answers: Record<string, string>; how: 'made' | 'surprise' | 'upload' | 'more' };
export type CreativeBriefCard = { question: string; ideas: CreativeIdea[]; questions: BriefQuestion[]; /** Sketches are still being drawn. */ drawing?: boolean; /** Shown when their own photo would beat a made one. */ tip?: string; answered?: BriefAnswer };

/** What the card sends, in words the user would write. */
export function briefMessage(ideas: CreativeIdea[], { picked, answers, how }: BriefAnswer) {
  const names = picked.map(index => ideas[index]).filter(Boolean).map(item => `${item.name} (${item.idea.replace(/\.$/, '')})`).join(' mixed with ');
  return [how === 'more' ? 'None of these yet. Show me completely different ideas.' : how === 'surprise' ? 'Surprise me: follow your own best idea.' : how === 'upload' ? `Use the pictures I attached.${names ? ` Idea: ${names}.` : ''}` : names ? `Idea: ${names}.` : 'You choose the idea.',
    ...Object.entries(answers).filter(([, value]) => value.trim()).map(([question, value]) => `${question.replace(/[?:]$/, '')}: “${value.trim()}”`)].join('\n');
}

/** Before a new graphic with an open look: the AI's own ideas for it, room for the user's, then Create. */
export function CreativeBrief({ brief, busy, onAnswer }: { brief: CreativeBriefCard; busy: boolean; onAnswer: (answer: BriefAnswer) => void }) {
  const name = useId(), [picked, setPicked] = useState<number[]>([]), [answers, setAnswers] = useState<Record<string, string>>({}), [direction, setDirection] = useState('');
  // Once answered, the message below carries the choice and its sketch.
  if (brief.answered) return null;
  const chosen = picked.length || direction.trim() || Object.values(answers).some(value => value.trim()), reply = (how: BriefAnswer['how']) => onAnswer({ picked: how === 'surprise' || how === 'more' ? [] : picked, answers: {...answers,...(direction.trim()?{'My direction':direction.trim()}:{})}, how });
  // Two ideas can be mixed; a third pick replaces the older one.
  const toggle = (index: number) => setPicked(list => list.includes(index) ? list.filter(item => item !== index) : [...list, index].slice(-2));
  const answer = (question: string, value: string) => setAnswers(all => ({ ...all, [question]: all[question] === value ? '' : value }));
  const pictures = brief.drawing || brief.ideas.some(item => item.image);

  return <div className="cai-brief" role="group" aria-label={brief.question}>
    <p>{brief.question}<small>{brief.drawing ? 'Sketching the ideas…' : 'Pick one, mix two, or describe your own below'}</small></p>
    <div className="cai-brief-ideas" data-pictures={pictures || undefined}>
      {brief.ideas.map((item, index) => <button key={index} type="button" aria-pressed={picked.includes(index)} disabled={busy} onClick={() => toggle(index)}>
        {pictures && (item.image ? <img src={item.image} alt="" /> : <i className="cai-brief-blank" data-drawing={brief.drawing || undefined} aria-hidden="true" />)}
        {picked.includes(index) && <i className="cai-tile-check" aria-hidden="true"><Check size={11} strokeWidth={2.6} /></i>}
        <span>{item.name}</span><small>{item.idea}</small>
      </button>)}
    </div>
    {brief.questions.map((item, index) => {
      const value = answers[item.question] ?? '', own = Boolean(value) && !item.options.some(option => option.label === value);
      return <div key={item.question} className="cai-brief-question" role="group" aria-labelledby={`${name}-${index}`}>
        <span id={`${name}-${index}`}>{item.question}</span>
        <div>
          {item.options.map(option => <button key={option.label} type="button" aria-pressed={value === option.label} disabled={busy} onClick={() => answer(item.question, option.label)}>
            {!!option.palette?.length && <i aria-hidden="true">{option.palette.map((hex, k) => <b key={k} style={{ background: hex }} />)}</i>}{option.label}
          </button>)}
          <input type="text" disabled={busy} aria-label={`${item.question}: your own answer`} placeholder="Your own…" maxLength={80} value={own ? value : ''} data-filled={own || undefined} onChange={event => setAnswers(all => ({ ...all, [item.question]: event.target.value }))}
            onKeyDown={event => { if (event.key === 'Enter' && chosen && !busy) reply('made'); }} />
        </div>
      </div>;
    })}
    <label className="cai-brief-direction"><span>Your direction <small>Optional</small></span><textarea aria-label="Describe your own creative direction" placeholder="Mix ideas, describe a different direction, or say what to avoid…" maxLength={1000} rows={3} disabled={busy} value={direction} onChange={event=>setDirection(event.target.value)} /></label>
    {brief.tip && <p className="cai-brief-tip">{brief.tip}</p>}
    <div className="cai-brief-actions">
      <button type="button" className="is-main" disabled={busy || !chosen} onClick={() => reply('made')}>Create</button>
      <button type="button" disabled={busy} onClick={() => reply('more')}><RefreshCw size={13} aria-hidden="true" />More ideas</button>
      <button type="button" disabled={busy} onClick={() => reply('surprise')}>Surprise me</button>
      <button type="button" disabled={busy} onClick={() => reply('upload')}><ImageUp size={14} aria-hidden="true" />Use my pictures</button>
    </div>
  </div>;
}
