import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Drawer, Seg } from '../brand/Overlay';
import { useAuth } from '../../contexts/AuthContext';
import { createShare, listShares, shareUrl, sharesAvailable, stopShare, updateShare, type ShareKind, type ShareLink, type SharePayload } from '../../lib/shares';
import { friendlyError } from '../../lib/friendlyError';
import '../../../styles/share.css';

/**
 * Share a drop or a design as a Ceriga link. The link opens a clean read-only page, signed in or not.
 * It is a snapshot: "Update" re-takes it at the same address, "Stop sharing" turns the address off.
 */
export function ShareDrawer({ open, onOpenChange, kind, refId, name, build, priced = false }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: ShareKind;
  refId: string;
  name: string;
  /** Builds the snapshot from what's on the page now. */
  build: (options: { prices: boolean }) => Promise<SharePayload>;
  /** Offer the "show prices" choice (drops). */
  priced?: boolean;
}) {
  const { user } = useAuth();
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [prices, setPrices] = useState<'with' | 'without'>('with');
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const canShare = sharesAvailable && !!user;

  useEffect(() => {
    if (!open || !canShare) return;
    let live = true;
    setLinks(null);
    listShares(kind, refId).then((l) => live && setLinks(l)).catch(() => live && setLinks([]));
    return () => { live = false; };
  }, [open, canShare, kind, refId]);

  const copy = async (token: string) => {
    try { await navigator.clipboard.writeText(shareUrl(token)); setCopied(token); setTimeout(() => setCopied((c) => (c === token ? null : c)), 1600); }
    catch { toast.error('Couldn’t copy. Select the link and copy it.'); }
  };

  const create = async () => {
    setBusy('new');
    try {
      const link = await createShare(kind, refId, await build({ prices: priced && prices === 'with' }));
      setLinks((l) => [link, ...(l ?? [])]);
      await copy(link.token);
      toast.success('Link created and copied');
    } catch (err) { toast.error(friendlyError(err, 'The link couldn’t be made. Try again in a moment.')); }
    finally { setBusy(null); }
  };

  const refresh = async (link: ShareLink) => {
    setBusy(link.token);
    try {
      await updateShare(link.token, await build({ prices: priced && prices === 'with' }));
      setLinks((l) => (l ?? []).map((x) => (x.token === link.token ? { ...x, updatedAt: new Date().toISOString() } : x)));
      toast.success('Link updated');
    } catch (err) { toast.error(friendlyError(err, 'The link couldn’t be updated. Try again in a moment.')); }
    finally { setBusy(null); }
  };

  const stop = async (link: ShareLink) => {
    setBusy(link.token);
    try { await stopShare(link.token); setLinks((l) => (l ?? []).filter((x) => x.token !== link.token)); toast.success('Link stopped. It no longer opens.'); }
    catch (err) { toast.error(friendlyError(err, 'Couldn’t stop the link. Try again in a moment.')); }
    finally { setBusy(null); }
  };

  const what = kind === 'drop' ? 'drop' : 'design';

  return (
    <Drawer open={open} onOpenChange={onOpenChange} title="Share" sub={name} width={440}
      footer={canShare ? <button type="button" className="bx-btn bx-btn-dark" disabled={busy != null} onClick={() => void create()}>{busy === 'new' ? <Loader2 size={14} className="sh-spin" /> : <Link2 size={14} />}Create link</button> : undefined}>
      {!canShare ? (
        <p className="sh-muted">{sharesAvailable ? `Sign in to share this ${what} as a link.` : 'Links need a Ceriga account. This copy of Ceriga is saving to this device only.'}</p>
      ) : (
        <>
          <p className="sh-muted">Anyone with the link can view this {what}: pictures, fabric, colourways and sizes. They can’t edit anything or see your other work.</p>
          {priced && (
            <div className="sh-field">
              <span>Prices</span>
              <Seg<'with' | 'without'> label="Prices on the page" value={prices} onChange={setPrices} options={[['with', 'Show prices'], ['without', 'Hide prices']] as const} />
            </div>
          )}
          <div className="sh-links">
            <span className="sh-links-h">Links</span>
            {links == null ? <p className="sh-muted"><Loader2 size={13} className="sh-spin" /> Loading…</p>
              : !links.length ? <p className="sh-muted">No links yet.</p>
              : links.map((link) => (
                <div key={link.token} className="sh-link">
                  <div className="sh-link-row">
                    <Link2 size={14} className="sh-link-ic" aria-hidden="true" /><input className="sh-url" readOnly value={shareUrl(link.token)} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
                    <button type="button" className="sh-copy" onClick={() => void copy(link.token)}>{copied === link.token ? <Check size={13} /> : <Copy size={13} />}{copied === link.token ? 'Copied' : 'Copy'}</button>
                  </div>
                  <div className="sh-link-meta">
                    <span>{link.views === 1 ? '1 view' : `${link.views} views`} · Updated {new Date(link.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                    <button type="button" className="sh-linkbtn" disabled={busy != null} onClick={() => void refresh(link)}>{busy === link.token ? <Loader2 size={12} className="sh-spin" /> : <RefreshCw size={12} />}Update</button>
                    <button type="button" className="sh-linkbtn sh-danger" disabled={busy != null} onClick={() => void stop(link)}>Stop sharing</button>
                  </div>
                </div>
              ))}
          </div>
          <p className="sh-hint">A link shows the {what} as it is when you create or update it. Changes you make later appear after you press Update.</p>
        </>
      )}
    </Drawer>
  );
}
