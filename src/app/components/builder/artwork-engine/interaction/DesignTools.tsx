import { lazy, Suspense, useEffect, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { ClipboardCheck } from 'lucide-react';
import type { DesignToolsProps, Tab } from './DesignToolsPanel';
import './design-tools.css';

const DesignToolsPanel = lazy(() => import('./DesignToolsPanel'));

/** Tools for the whole design: a print check, find and replace, and colour sets. */
export function DesignTools(props: DesignToolsProps) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<Tab>('check'), hasText = props.elements.some(element => element.type === 'text' || element.type === 'group');
  useEffect(() => { const key = (event: KeyboardEvent) => { if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'f' || !hasText || (event.target as Element)?.closest?.('[role="dialog"]')) return; event.preventDefault(); setTab('find'); setOpen(true); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [hasText]);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild><button type="button" className="cx-dock-toggle cx-snap-trigger" aria-label="Check artwork, find text and change colours"><ClipboardCheck size={15} /><span>Check</span></button></Popover.Trigger>
    <Popover.Portal><Popover.Content className="cx-tools" side="top" align="center" sideOffset={12} collisionPadding={12} aria-label="Design tools" onOpenAutoFocus={event => event.preventDefault()} onInteractOutside={event => { if ((event.target as Element)?.closest?.('.print-garment-stage')) event.preventDefault(); }}>
      <Suspense fallback={<p className="cx-tools__note" role="status">Opening…</p>}><DesignToolsPanel {...props} tab={tab} setTab={setTab} /></Suspense>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
