import { useState } from 'react';
import { Barcode, QrCode } from 'lucide-react';
import type { DesignElement } from '../PrintStudioEditor';
import { useArtworkDocument } from '../printsStudio/ArtworkDocumentContext';
import { usePrintsStudio } from '../printsStudio/PrintsStudioContext';
import { changeCode, CODE_LEAST, codeProblem, newCode } from '../../../lib/scanCodeElement';
import type { ScanCode } from '../../../lib/scanCodes';
import './scan-codes.css';

const PLACEHOLDER = { qr: 'yourbrand.com/shop', barcode: '4006381333931' } as const;

/** Makes a QR code or product barcode that really scans. */
export function ScanCodeAdd() {
  const document_ = useArtworkDocument(), studio = usePrintsStudio(), [kind, setKind] = useState<ScanCode['kind'] | null>(null), [value, setValue] = useState(''), [tried, setTried] = useState(false);
  if (!document_) return null;
  const problem = kind && codeProblem({ kind, value }), pick = (next: ScanCode['kind']) => { setKind(kind === next ? null : next); setValue(''); setTried(false); };
  const add = () => {
    if (!kind) return; if (problem) { setTried(true); return; }
    const zone = document.querySelector<HTMLElement>('[data-print-design-zone]'), element = newCode({ kind, value }, { width: zone?.clientWidth || 800, height: zone?.clientHeight || 700 }, studio.unitsPerCm, document_.side);
    document_.onChange([...document_.elements, element], element.id); document_.onSelect(element.id); setKind(null); setValue('');
  };
  return <section className="scan-codes" aria-label="Codes">
    <div className="cx-tool-pair"><button type="button" className="studio-outline-action" aria-pressed={kind === 'qr'} onClick={() => pick('qr')}><QrCode size={16} /><span>QR code</span></button><button type="button" className="studio-outline-action" aria-pressed={kind === 'barcode'} onClick={() => pick('barcode')}><Barcode size={16} /><span>Barcode</span></button></div>
    {kind && <form onSubmit={event => { event.preventDefault(); add(); }}>
      <input autoFocus aria-label={kind === 'qr' ? 'Link or words for the QR code' : 'Product number'} placeholder={PLACEHOLDER[kind]} inputMode={kind === 'qr' ? 'text' : 'numeric'} maxLength={300} value={value} onChange={event => setValue(event.target.value)} /><button type="submit" className="studio-solid-action">Add</button>
      <p role={tried && problem ? 'alert' : undefined}>{tried && problem ? problem : kind === 'qr' ? 'A link, website or a few words.' : 'The 12 or 13 numbers from your barcode supplier.'}</p>
    </form>}
  </section>;
}

/** Changes what an existing code says. It keeps its place, size and colour. */
export function ScanCodeControls({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const units = usePrintsStudio().unitsPerCm, code = element.scanCode, [draft, setDraft] = useState<{ id: string; value: string } | null>(null);
  if (!code) return null;
  const value = draft?.id === element.id ? draft.value : code.value, problem = codeProblem({ ...code, value }), width = element.width / units * 10, small = width < CODE_LEAST[code.kind] - .05;
  return <section className="scan-codes" data-editing aria-label={code.kind === 'qr' ? 'QR code' : 'Barcode'}>
    <label><span>{code.kind === 'qr' ? 'Opens' : 'Product number'}</span><input disabled={element.locked} maxLength={300} inputMode={code.kind === 'qr' ? 'text' : 'numeric'} value={value} onChange={event => { const next = event.target.value; setDraft({ id: element.id, value: next }); if (!codeProblem({ ...code, value: next })) update(changeCode(element, { ...code, value: next })); }} onBlur={() => setDraft(null)} /></label>
    <p role={problem ? 'alert' : undefined}>{problem ?? (small ? `Make it ${CODE_LEAST[code.kind] / 10} cm wide or more so it scans.` : 'Keep it darker than what is behind it, with clear space around.')}</p>
  </section>;
}
