import { useEffect, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ClipboardCheck, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import { findWords, likeCase, replaceWords } from '../../../../lib/artworkWords';
import { artworkIssues, type ReadyIssue } from '../../../../lib/artworkReady';
import { findPalettes, matchPalette, type Palette } from '../../../../lib/palettes';
import { noteColour } from '../../../../lib/recentColours';
import { recolourSelection, selectionColours } from '../state/sharedProperties';
import './design-tools.css';

type Tab = 'check' | 'find' | 'colours';
type Props = { elements: DesignElement[]; selectionIds: string[]; unitsPerCm: number; area?: { width: number; height: number }; onChange: (elements: DesignElement[], id?: string) => void; onSelect: (id: string | null) => void };

function CheckTab({ elements, unitsPerCm, area, onChange, onSelect }: Props) {
  const [issues, setIssues] = useState<ReadyIssue[] | null>(null);
  useEffect(() => { let live = true; const timer = window.setTimeout(() => { void artworkIssues(elements, unitsPerCm, area).then(found => { if (live) setIssues(found); }); }, 120); return () => { live = false; window.clearTimeout(timer); }; }, [elements, unitsPerCm, area?.width, area?.height]);
  if (!issues) return <p className="cx-tools__note" role="status">Checking your artwork…</p>;
  if (!issues.length) return <div className="cx-tools__clear" role="status"><Check size={18} /><strong>Ready to print</strong><span>{elements.length ? 'Size, sharpness, line weight and words all look fine.' : 'Add some artwork, then check it here.'}</span></div>;
  const fix = (issue: ReadyIssue) => onChange(issue.typo ? replaceWords(elements, [issue.typo], issue.typo.suggestion) : elements.map(element => element.id === issue.id ? { ...element, ...issue.patch } : element), issue.id);
  return <ul className="cx-tools__issues" aria-label="Things to fix">{issues.map(issue => <li key={issue.key}>
    <button type="button" className="cx-tools__issue" onClick={() => onSelect(issue.id)}><small>{issue.name}</small><strong>{issue.message}</strong><span>{issue.fix}</span></button>
    {(issue.typo && !issue.typo.locked || issue.patch) && <button type="button" className="cx-tools__fix" aria-label={`Fix ${issue.name}: ${issue.message}`} onClick={() => fix(issue)}>Fix</button>}
  </li>)}</ul>;
}

function FindTab({ elements, onChange, onSelect }: Props) {
  const [find, setFind] = useState(''), [next, setNext] = useState(''), [whole, setWhole] = useState(false), [exact, setExact] = useState(false), at = useRef(0), box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const hits = useMemo(() => findWords(elements, find, { wholeWord: whole, matchCase: exact }), [elements, find, whole, exact]), open = hits.filter(hit => !hit.locked);
  const step = () => { if (hits.length) { onSelect(hits[at.current % hits.length].layer); at.current++; } };
  const all = () => { if (!open.length) return; onChange(replaceWords(elements, open, next)); toast(`${open.length} change${open.length > 1 ? 's' : ''} made.`); };
  return <div className="cx-tools__find">
    <label><Search size={14} /><input ref={box} aria-label="Find text" placeholder="Find" maxLength={120} value={find} onChange={event => { setFind(event.target.value); at.current = 0; }} onKeyDown={event => { if (event.key === 'Enter') step(); }} /></label>
    <label><input aria-label="Replace with" placeholder="Replace with" maxLength={200} value={next} onChange={event => setNext(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') all(); }} /></label>
    <div className="cx-tools__options"><button type="button" aria-pressed={whole} onClick={() => setWhole(!whole)}>Whole words</button><button type="button" aria-pressed={exact} onClick={() => setExact(!exact)}>Match capitals</button></div>
    {find && (hits.length ? <ul className="cx-tools__hits" aria-label="Found">{hits.slice(0, 40).map((hit, i) => <li key={i}><button type="button" onClick={() => onSelect(hit.layer)}><span>{hit.content.slice(Math.max(0, hit.start - 14), hit.start)}<mark>{hit.content.slice(hit.start, hit.end)}</mark>{hit.content.slice(hit.end, hit.end + 18)}</span></button>{!hit.locked ? <button type="button" className="cx-tools__fix" onClick={() => onChange(replaceWords(elements, [hit], next), hit.layer)}>{next ? 'Replace' : 'Remove'}</button> : <small>Locked</small>}</li>)}</ul> : <p className="cx-tools__note" role="status">No text says “{find}”.</p>)}
    <button type="button" className="cx-tools__main" disabled={!open.length} onClick={all}>{open.length > 1 ? `Change all ${open.length}` : 'Change all'}{next && open.length ? <span> to “{likeCase(open[0].content.slice(open[0].start, open[0].end), next).slice(0, 18)}”</span> : null}</button>
  </div>;
}

function ColoursTab({ elements, selectionIds, onChange }: Props) {
  const [query, setQuery] = useState(''), palettes = useMemo(() => findPalettes(query), [query]);
  const scope = selectionIds.length ? elements.filter(element => selectionIds.includes(element.id)) : elements, groups = useMemo(() => selectionColours(scope.filter(element => !element.hidden)), [scope]);
  const apply = (palette: Palette) => {
    palette.colours.slice().reverse().forEach(colour => noteColour(colour));
    const swap = matchPalette(groups.map(group => group.colour), palette.colours); if (!swap.size) { toast('Saved to your recent colours.'); return; }
    let next = elements; for (const group of groups) { const to = swap.get(group.colour.toLowerCase()); if (to) next = recolourSelection(next, group.uses, to); } onChange(next);
  };
  return <div className="cx-tools__palettes">
    <label><Search size={14} /><input aria-label="Find colours by word" placeholder="Try sunset, 90s or coffee" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <p className="cx-tools__note">{groups.length ? `Tap a set to recolour ${selectionIds.length ? 'your selection' : 'the whole design'}. Pictures keep their own colours.` : 'Tap a set to add it to your recent colours.'}</p>
    <div className="cx-tools__sets" role="group" aria-label="Colour sets">{palettes.map(palette => <button key={palette.name} type="button" onClick={() => apply(palette)}><span>{palette.colours.map(colour => <i key={colour} style={{ background: colour }} />)}</span><small>{palette.name}</small></button>)}</div>
    {!palettes.length && <p className="cx-tools__note" role="status">No set matches that. Try a season, place or decade.</p>}
  </div>;
}

/** Tools for the whole design: a print check, find and replace, and colour sets. */
export function DesignTools(props: Props) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<Tab>('check'), hasText = props.elements.some(element => element.type === 'text' || element.type === 'group');
  useEffect(() => { const key = (event: KeyboardEvent) => { if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'f' || !hasText || (event.target as Element)?.closest?.('[role="dialog"]')) return; event.preventDefault(); setTab('find'); setOpen(true); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [hasText]);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild><button type="button" className="cx-dock-toggle cx-snap-trigger" aria-label="Check artwork, find text and change colours"><ClipboardCheck size={15} /><span>Check</span></button></Popover.Trigger>
    <Popover.Portal><Popover.Content className="cx-tools" side="top" align="center" sideOffset={12} collisionPadding={12} aria-label="Design tools" onOpenAutoFocus={event => event.preventDefault()} onInteractOutside={event => { if ((event.target as Element)?.closest?.('.print-garment-stage')) event.preventDefault(); }}>
      <div className="cx-tools__tabs" role="tablist" aria-label="Design tools">{([['check', 'Check'], ['find', 'Find text'], ['colours', 'Colours']] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
      {tab === 'check' ? <CheckTab {...props} /> : tab === 'find' ? <FindTab {...props} /> : <ColoursTab {...props} />}
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
