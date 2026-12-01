import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { cn } from '../ui/utils';

/**
 * First step for “tech pack spec” flow: attach reference artwork / files without using the on-garment editor.
 */
export function TechPackReferenceUpload({
  fileNamesText,
  notes,
  onFileNamesChange,
  onNotesChange,
  onFilesChange,
}: {
  fileNamesText: string;
  notes: string;
  onFileNamesChange: (names: string) => void;
  onNotesChange: (value: string) => void;
  onFilesChange?: (files:File[])=>Promise<void>;
}) {
  useCerigaTranslation();

  const inputRef = useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');

  return (
    <div className="space-y-5">
      <div>
        <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">{cerigaTranslate("interface.text_6f36593bcc923f6c")}</Label>
        <p className="mb-3 text-[11px] leading-relaxed text-white/45">{cerigaTranslate("interface.text_ed6b35da664185bd")}</p>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          multiple
          accept="image/*,.pdf,.ai,.eps,.svg,application/pdf"
          disabled={busy}
          onChange={async(e) => {
            const files = e.target.files;
            if (!files?.length) {
              return;
            }
            setBusy(true);setError('');
            try{
            if(onFilesChange)await onFilesChange(Array.from(files));
            onFileNamesChange(
              Array.from(files)
                .map((f) => f.name)
                .join(', '),
            );
            }catch(cause){setError(cause instanceof Error?cause.message:'Could not upload order files');}
            finally{setBusy(false);}
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className={cn(
            'flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/18 bg-white/[0.04] px-4 py-8 text-[11px] font-medium text-white/70 transition hover:border-white/28 hover:bg-white/[0.07]',
          )}
        >
          <Upload className="h-5 w-5 shrink-0 text-[#CC2D24]" strokeWidth={2} />
          <span>{busy?cerigaTranslate('common.saving'):cerigaTranslate("interface.text_1bad7ae981942b19")}</span>
        </button>
        {error&&<p role="alert" className="text-xs text-red-300">{cerigaTranslateLabel(error)}</p>}
        {fileNamesText ? (
          <p className="mt-2 text-[10px] leading-relaxed text-white/45">
            <span className="font-semibold text-white/55">{cerigaTranslate("interface.text_bef9d85df8ea13fe")}{" "}</span>
            {fileNamesText}
          </p>
        ) : (
          <p className="mt-2 text-[10px] text-white/35">{cerigaTranslate("interface.text_fea4d5c227cfbaba")}</p>
        )}
      </div>

      <div>
        <Label className="mb-1.5 block text-[10px] uppercase tracking-wider text-white/60">{cerigaTranslate("interface.text_d94affd2fb8951a9")}</Label>
        <Textarea
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          className="min-h-[100px] border-[#252528] bg-white/5 text-[11px] text-white placeholder:text-white/30"
          placeholder={cerigaTranslate("interface.text_aa65521c2ac87ee7")}
        />
      </div>
    </div>
  );
}
