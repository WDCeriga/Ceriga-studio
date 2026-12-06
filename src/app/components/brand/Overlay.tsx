import { useEffect, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Popover from '@radix-ui/react-popover';
import { X } from 'lucide-react';
import '../../../styles/brand-ui.css';

const PHONE = '(max-width: 700px)';

export function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/**
 * A side drawer on desktop and tablet; a bottom sheet on phones (full height when `full`).
 * Esc closes, focus is trapped inside and returns to the trigger.
 */
export function Drawer({ open, onOpenChange, title, sub, width = 440, full, footer, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; sub?: ReactNode; width?: number; full?: boolean; footer?: ReactNode; children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="bx-scrim" />
        <Dialog.Content className="bx-drawer" data-full={full || undefined} style={{ ['--bx-w' as string]: `${width}px` }} aria-describedby={undefined}>
          <span className="bx-grab" aria-hidden="true" />
          <header className="bx-drawer-head">
            <div>
              <Dialog.Title className="bx-drawer-title">{title}</Dialog.Title>
              {sub && <p className="bx-drawer-sub">{sub}</p>}
            </div>
            <Dialog.Close className="bx-icon-btn" aria-label="Close"><X size={16} /></Dialog.Close>
          </header>
          <div className="bx-drawer-body">{children}</div>
          {footer && <footer className="bx-drawer-foot">{footer}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Anchored to its trigger on desktop; a bottom sheet on phones, where a small floating panel is hard to use. */
export function Pop({ trigger, open, onOpenChange, label, width = 340, align = 'start', children }: {
  trigger: ReactNode; open: boolean; onOpenChange: (open: boolean) => void; label: string; width?: number; align?: 'start' | 'center' | 'end'; children: ReactNode;
}) {
  const phone = useIsPhone();
  if (phone) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="bx-scrim" />
          <Dialog.Content className="bx-drawer bx-sheet" aria-describedby={undefined}>
            <span className="bx-grab" aria-hidden="true" />
            <header className="bx-drawer-head"><Dialog.Title className="bx-drawer-title">{label}</Dialog.Title><Dialog.Close className="bx-icon-btn" aria-label="Close"><X size={16} /></Dialog.Close></header>
            <div className="bx-drawer-body">{children}</div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="bx-pop" aria-label={label} sideOffset={8} align={align} collisionPadding={16} style={{ width }}>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Small segmented control used across the kit. */
export function Seg<T extends string>({ value, options, onChange, label, size }: { value: T; options: readonly (readonly [NoInfer<T>, ReactNode])[]; onChange: (v: T) => void; label: string; size?: 'sm' }) {
  return (
    <div className="bx-seg" data-size={size} role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  );
}
