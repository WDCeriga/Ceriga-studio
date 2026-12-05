import { loadPrefs } from '../lib/settings';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useUserOrders, type UserOrder } from '../data/userOrders';
import { euro } from '../lib/appOverview';
import { ChevronRight, Download, Printer } from 'lucide-react';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';

const what = (o: UserOrder) => (o.kind === 'tech-pack' ? 'Tech pack only' : 'Made by Ceriga');

function exportCsv(list: UserOrder[]) {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [['Date', 'Order', 'Item', 'Type', 'Amount (EUR)'], ...list.map((o) => [o.orderDate, o.id.toUpperCase(), o.productName, what(o), (paidAmount(o) ?? 0).toFixed(2)])];
  const blob = new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: 'ceriga-payments.csv' });
  a.click();
  URL.revokeObjectURL(url);
}

/** A plain receipt in a new window, ready to print or save as PDF. */
function printReceipt(o: UserOrder) {
  const win = window.open('', '_blank', 'width=520,height=680');
  if (!win) return;
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const prefs = loadPrefs();
  const billLines = [prefs.billingCompany || prefs.brand, prefs.billingAddress, prefs.billingVat && `VAT ${prefs.billingVat}`, prefs.billingEmail].filter(Boolean) as string[];
  const billTo = billLines.length ? `<p style="color:#63635e;margin:0 0 4px">Billed to</p><p style="margin:0 0 24px">${billLines.map((l) => esc(l).split(String.fromCharCode(10)).join('<br>')).join('<br>')}</p>` : '';
  win.document.write(`<!doctype html><title>Receipt ${esc(o.id.toUpperCase())}</title>
<body style="font:13px/1.5 Inter,system-ui,sans-serif;color:#1f1f1d;padding:40px;max-width:420px;margin:auto">
<p style="font-weight:600;font-size:15px;margin:0">Ceriga</p><p style="color:#63635e;margin:0 0 28px">Receipt</p>${billTo}
<table style="width:100%;border-collapse:collapse">
<tr><td style="color:#63635e;padding:4px 0">Order</td><td style="text-align:right">${esc(o.id.toUpperCase())}</td></tr>
<tr><td style="color:#63635e;padding:4px 0">Date</td><td style="text-align:right">${esc(o.orderDate)}</td></tr>
<tr><td style="color:#63635e;padding:4px 0">Item</td><td style="text-align:right">${esc(o.productName)}</td></tr>
<tr><td style="color:#63635e;padding:4px 0">Type</td><td style="text-align:right">${what(o)}</td></tr>
<tr><td style="padding:14px 0 0;border-top:1px solid #e6e5e0;font-weight:600">Paid</td><td style="padding:14px 0 0;border-top:1px solid #e6e5e0;text-align:right;font-weight:600">${euro(paidAmount(o) ?? 0)}</td></tr>
</table><script>window.onload=()=>window.print()<\/script></body>`);
  win.document.close();
}

type Filter = 'all' | 'production' | 'tech-pack';

function paidAmount(order: UserOrder) {
  if (order.paidAmountCents != null) return order.paidAmountCents / 100;
  return null;
}

/** Purchases: every payment, told apart by what it bought, and what is still to pay. */
export function Purchases() {
  const orders = useUserOrders();
  const [filter, setFilter] = useState<Filter>('all');

  const paid = useMemo(() => orders.filter((o) => paidAmount(o) != null), [orders]);
  const due = useMemo(() => orders.filter((o) => o.status === 'awaiting_payment' || o.status === 'priced'), [orders]);
  const shown = paid.filter((o) => filter === 'all' || o.kind === filter);
  const total = (list: UserOrder[]) => list.reduce((sum, o) => sum + (paidAmount(o) ?? 0), 0);

  return (
    <div className="cx-page">
      <div className="cx-wrap" style={{ maxWidth: 960, gap: 24 }}>
        <header className="cx-head">
          <div>
            <h1 className="cx-title">Billing</h1>
            <p className="cx-sub">Payments, receipts and what is due.</p>
          </div>
          <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => exportCsv(shown)} disabled={!shown.length}>
            <Download size={13} aria-hidden="true" /> Export CSV
          </button>
        </header>

        <div className="cx-stats">
          <div className="cx-stat">
            <span className="cx-stat-label">Production</span>
            <span className="cx-stat-value">{euro(total(paid.filter((o) => o.kind === 'production')))}</span>
            <span className="cx-stat-note">{paid.filter((o) => o.kind === 'production').length} orders made by Ceriga</span>
          </div>
          <div className="cx-stat">
            <span className="cx-stat-label">Tech packs</span>
            <span className="cx-stat-value">{euro(total(paid.filter((o) => o.kind === 'tech-pack')))}</span>
            <span className="cx-stat-note">{paid.filter((o) => o.kind === 'tech-pack').length} bought to download</span>
          </div>
          <Link to={due[0] ? `/orders/${due[0].id}` : '/orders'} className="cx-stat" data-alert={due.length > 0}>
            <span className="cx-stat-label">Due now <ChevronRight size={14} color="var(--cx-faint)" /></span>
            <span className="cx-stat-value">{due.length}</span>
            <span className="cx-stat-note">{due.length ? due.map((o) => o.productName).slice(0, 2).join(', ') : 'Nothing to pay'}</span>
          </Link>
        </div>

        <section aria-labelledby="history">
          <div className="cx-board-head" style={{ marginBottom: 8 }}>
            <h2 id="history" className="cx-group-title" style={{ margin: 0 }}>Payment history <span>{shown.length}</span></h2>
          </div>
          <div className="cx-underline-tabs" role="tablist" aria-label="Payment type">
            {([['all', 'All'], ['production', 'Made by Ceriga'], ['tech-pack', 'Tech packs']] as [Filter, string][]).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
          {shown.length > 0 ? (
            <div className="cx-plainlist" style={{ borderTop: 0 }}>
              {shown.map((order) => (
                <div key={order.id} className="cx-item">
                  <span className="cx-item-thumb"><GarmentFlatIcon type={order.garmentType} /></span>
                  <Link to={`/orders/${order.id}`} style={{ minWidth: 0 }}>
                    <span className="cx-item-title" style={{ display: 'block' }}>{order.productName}</span>
                    <span className="cx-item-line" style={{ display: 'block' }}>{what(order)} · {order.id.toUpperCase()} · {order.orderDate}</span>
                  </Link>
                  <span className="cx-item-side">
                    <span style={{ color: 'var(--cx-ink)', fontWeight: 500 }}>{euro(paidAmount(order)!)}</span>
                    <button type="button" className="cx-btn cx-btn-sm cx-btn-soft" onClick={() => printReceipt(order)} aria-label={`Receipt for ${order.productName}`}><Printer size={13} /> Receipt</button>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="cx-stat" style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: 200, marginTop: 16 }}>
              <span className="cx-group-title" style={{ margin: 0 }}>No payments yet</span>
              <span className="cx-stat-note">Payments for production and tech packs show here.</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
