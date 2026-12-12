import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../i18n/i18n';
import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog';

type MessageImagePreviewProps = {
  url: string;
  name: string;
  className?: string;
  imageClassName?: string;
  children?: ReactNode;
  appearance?: 'light' | 'dark';
};

export function MessageImagePreview({ url, name, className, imageClassName, children, appearance = 'dark' }: MessageImagePreviewProps) {
  useCerigaTranslation();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className={['cursor-zoom-in text-left', className].filter(Boolean).join(' ')}
          aria-label={cerigaTranslate("interface.text_557151c7b66fcee2",{value0:(name)})}
        >
          <img src={url} alt={name} loading="lazy" className={imageClassName} />
          {children}
        </button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className={(appearance==='light'?'border-neutral-200 bg-white text-neutral-900 [&>button]:bg-white [&>button]:text-neutral-700 ':'border-neutral-700 bg-neutral-950 text-white [&>button]:bg-neutral-800 [&>button]:text-white ')+"max-w-[calc(100vw-1.5rem)] gap-3 p-3 sm:max-w-[min(72rem,calc(100vw-3rem))] sm:p-4 [&>button]:p-2"}
      >
        <DialogTitle className="min-h-9 break-all pr-12 text-sm leading-normal">{name}</DialogTitle>
        <img src={url} alt={name} className="mx-auto max-h-[75dvh] max-w-full rounded object-contain" />
      </DialogContent>
    </Dialog>
  );
}
