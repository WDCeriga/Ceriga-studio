import { useState, type ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { SlidersHorizontal } from 'lucide-react';

/** Everything that changes how the canvas looks or behaves, not the artwork, kept behind one button. */
export function ViewMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Popover.Root modal={false} open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild><button type="button" className="cx-dock-toggle cx-snap-trigger" aria-label="View options"><SlidersHorizontal size={15} /><span>View</span></button></Popover.Trigger>
    <Popover.Portal><Popover.Content className="cx-context-menu cx-view-menu" side="top" align="end" sideOffset={12} collisionPadding={12} aria-label="View options" onOpenAutoFocus={event => event.preventDefault()}
      onInteractOutside={event => { if ((event.detail.originalEvent.target as Element | null)?.closest?.('[data-guide-handle],[data-guide-control],[data-radix-popper-content-wrapper]')) event.preventDefault(); }}>{children}</Popover.Content></Popover.Portal>
  </Popover.Root>;
}
