import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';

// Superadmin order detail (refined design): header, progress, next action, key facts, sections and side cards.
const i18n = original => specifier => { if (/\/i18n\/i18n$/.test(specifier)) return localeMocks['../../i18n/i18n']; return original(specifier); };
const load = async (file, resolve) => { const mod = { exports: {} }; new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(file, 'utf8'), file.split('/').pop(), { format: 'cjs' })).code)(React, i18n(n => { if (n.endsWith('.css')) return {}; const value = resolve(n); if (value === undefined) throw new Error('Unexpected import ' + n); return value; }), mod, mod.exports); return mod.exports; };
const el = React.createElement;
const link = { Link: ({ to, children, ...p }) => el('a', { ...p, href: to }, children) };
const STATUS_LABELS = { draft: 'Draft', submitted: 'Received', assigned: 'At manufacturer', priced: 'Manufacturer quoted', pending_review: 'Awaiting your review', sent_to_brand: 'Sent to brand', paid: 'Paid', in_production: 'In production', shipped: 'Shipped', completed: 'Completed' };
const superadminMock = { STATUS_LABELS, formatMoney: c => 'EUR ' + (c / 100).toFixed(2), getOrderQuoteTiers: o => o.quoteTiers ?? [], resolveMarginForManufacturer: () => ({ platformMarginPercent: 20, planName: 'Standard' }), withCalculatedQuoteTiers: (tiers, m) => tiers.map(t => ({ ...t, calculatedPriceCents: Math.round(t.manufacturerQuoteCents * (1 + m / 100)) })) };
const task = await load('src/app/components/superadmin/InternalOrderTask.tsx', n => ({ 'react-router': link, '../../data/superadminMock': superadminMock })[n]);
let data = { orders: [], loading: false, error: '' }, params = {}, refreshed = 0;
const stub = name => props => el('div', { 'data-stub': name }, name + (props.orderId ? ' ' + props.orderId : ''));
const sum = by => Object.values(by).reduce((a, b) => a + b, 0);
const imports = {
  react: React, 'react-router': { ...link, useParams: () => params, useNavigate: () => () => {} }, 'lucide-react': Icons, sonner: { toast: { success() {}, error() {}, message() {} } },
  '../../components/superadmin/ManufacturerQuotationTerms': { ManufacturerQuotationTerms: stub('Quotation terms') },
  '../../components/superadmin/InternalWorkPanel': { InternalWorkPanel: stub('Internal work') },
  '../../components/superadmin/AdminRecordControls': { AdminRecordControls: () => el('button', { type: 'button', className: 'actions' }, 'Actions') },
  '../../components/orders/OrderCommunication': { OrderCommunication: stub('Conversation') },
  '../../components/superadmin/InternalOrderTask': task,
  '../../components/superadmin/AdminFactoryDocuments': { AdminFactoryDocuments: stub('Factory documents') },
  '../../components/freight/FreightTotalPreview': { FreightTotalPreview: stub('Freight total') },
  '../../components/freight/FreightReview': { FreightReview: stub('Shipping review') },
  '../../components/manufacturer/ProductionProgress': { ProductionProgress: stub('Production progress') },
  '../../lib/currency': { amountToCents: v => (v === '' || isNaN(Number(v)) ? null : Math.round(Number(v) * 100)), formatMoney: (c, cur) => cur + ' ' + (c / 100).toFixed(2) },
  '../../lib/accountCurrency': { displayMoney: (c, cur) => (cur ?? 'EUR') + ' ' + (c / 100).toFixed(2), useCurrency: () => {} },
  '../../components/superadmin/RejectQuotation': { RejectQuotation: stub('Reject quotation') },
  '../../components/superadmin/OrderRoutingHistory': { OrderRoutingHistory: stub('Routing history') },
  '../../components/superadmin/AdminOrderDetailsTabs': { AdminOrderDetailsTabs: p => el('div', { 'data-stub': 'details' }, 'Details tabs · ' + p.statusLabel, p.techPack) },
  '../../data/superadminMock': superadminMock,
  '../../lib/techPackPdf': { downloadTechPackPdf: async () => {} }, '../../lib/techPackResolve': { resolveTechPackData: async () => ({ data: {} }) },
  '../../hooks/useSuperadminData': { useSuperadminData: () => ({ ...data, patchOrder: async () => true, refresh: async () => { refreshed++; } }) },
  '../../data/orderDelivery': { formatDeliveryLines: d => [d.address1, `${d.city} ${d.postcode}`, d.country] },
  '../../data/orderQuantities': { sumBreakdown: sum, formatOrderQuantitiesSummary: (plan, f) => [f({ kind: 'sample', total: sum(plan.sample.bySize), index: 0 }), ...plan.bulkRuns.map((r, i) => f({ kind: 'bulk', total: sum(r.bySize), index: i + 1 }))] },
  '../../data/products': { getProductById: () => undefined },
  '../../components/orders/ProductionQcGallery': { ProductionQcGallery: stub('QC gallery') },
  '../../components/quality/OrderQualityControl': { OrderQualityControl: p => el('div', null, 'Quality ' + p.view) },
  '../../lib/supabaseClient': { isSupabaseConfigured: true },
  '../../data/superadminOpsMock': { clearQcBrandFlag() {}, flagQcForBrand() {}, getProductionPulse: () => ({}) },
  '../../data/productionFloor': { PRODUCTION_STAGE_LABEL: {} },
  '../../components/ui/button': { Button: ({ asChild, children, ...p }) => asChild ? children : el('button', p, children) },
  '../../components/ConfirmDialog': { ConfirmDialog: () => null },
  '../../components/ui/dialog': { Dialog: ({ open, children }) => open ? children : null, DialogContent: ({ children }) => el('div', null, children), DialogDescription: ({ children }) => el('p', null, children), DialogHeader: ({ children }) => el('div', null, children), DialogTitle: ({ children }) => el('h2', null, children) },
  '../../components/ui/input': { Input: p => el('input', p) },
  '../../components/ui/label': { Label: ({ children, ...p }) => el('label', p, children) },
  '../../components/ui/utils': { cn: (...a) => a.filter(Boolean).join(' ') },
};
const page = await load('src/app/pages/superadmin/SuperAdminOrderDetail.tsx', n => imports[n]);
const render = (order, extra = {}) => { data = { orders: order ? [order] : [], loading: false, error: '', ...extra }; params = { id: order?.id ?? 'missing' }; return renderToStaticMarkup(el(page.SuperAdminOrderDetail)); };
const base = { id: '696d0dd7-0ebd-4f7c-9840-aec97210fab0', kind: 'custom_clothing', userId: 'u4', userName: 'User4', userEmail: 'user4@example.test', productName: 'hoodie', status: 'draft', createdAt: '2026-12-04T10:00:00Z', deliveryCity: 'Porto', deliveryCountry: 'Portugal' };

// Draft without a manufacturer (the order in the original screenshot).
let html = render(base);
assert.match(html, /class="sa-crumb od-crumb"><a href="\/superadmin\/orders">.*Orders<\/a>.*#696d0dd7/);
assert.match(html, /<h1>hoodie<\/h1>/); assert.match(html, /class="sa-pill">Draft<\/span><span>Custom clothing<\/span>/);
assert.match(html, /Created 4 Dec 2026/); assert.match(html, /aria-label="Copy order ID"[^>]*title="696d0dd7-0ebd-4f7c-9840-aec97210fab0"/);
assert.equal((html.match(/<li data-step-state=/g) || []).length, 8, 'Eight custom clothing stages');
assert.match(html, /data-step-state="current" aria-current="step">.*?Draft/); assert.match(html, /Stage 1 of 8/);
assert.match(html, /Start a draft and complete the order details before asking the customer to confirm\./);
assert.match(html, /Order value<\/span><strong>Not quoted<\/strong><small>Waiting for a manufacturer quote/);
assert.match(html, /Quantity<\/span><strong>Not set<\/strong><small>The customer has not set quantities/);
assert.match(html, /class="sa-panel od-fact"><span class="od-fact-label">Manufacturer<\/span><strong>Unassigned/, 'A draft without a manufacturer is not flagged yet');
assert.match(html, /Deliver to<\/span><strong>Porto, Portugal/);
assert.match(html, /<h2>Customer<\/h2>.*User4.*user4@example\.test.*href="\/superadmin\/users\/u4"/);
assert.match(html, /href="mailto:user4%40example\.test\?subject=/); assert.match(html, /aria-label="Email customer"/);
assert.match(html, /href="\/superadmin\/assignment\?order=696d0dd7[^"]*">Assign manufacturer<\/a>/);
assert.match(html, /<h2>Order record<\/h2>.*696d0dd7-0ebd-4f7c-9840-aec97210fab0/);
for (const id of ['quotation-review', 'order-specifications', 'customer-communication']) assert.match(html, new RegExp('<details id="' + id + '" class="od-section'), id);
assert.match(html, /No manufacturer quote yet/); assert.match(html, /No tech pack attached/, 'Tech pack slot is passed into the Files tab');
assert.match(html, /<details id="order-specifications" class="od-section od-details-section" open="">.*Order details.*Details tabs · Draft/, 'Order details are open by default');
assert.doesNotMatch(html, /<h2>Tracking<\/h2>/); assert.doesNotMatch(html, /text-white|bg-\[#111113\]/, 'No dark-theme classes on page-owned elements');
console.log('PASS order detail draft: breadcrumb, header, eight-stage progress, next action, key facts, customer, manufacturer, record and sections.');

// Quote waiting for review, with quantities and two tiers.
const plan = { mode: 'custom_clothing', sample: { bySize: { s: 2, m: 2, l: 2 } }, bulkRuns: [{ bySize: { s: 50, m: 100, l: 100 } }, { bySize: { s: 100, m: 200, l: 200 } }] };
const review = { ...base, status: 'pending_review', manufacturerId: 'f1', manufacturerName: 'Porto Knit', factoryQuoteStatus: 'quoted', assignedAt: '2026-12-05T09:00:00Z', manufacturerSubmittedAt: '2026-12-06T09:00:00Z', orderQuantities: plan, currency: 'EUR', notes: 'Embroidered logo on chest', delivery: { firstName: 'Ana', lastName: 'Silva', email: 'ana@example.test', phone: '+351 1', address1: 'Rua 1', city: 'Porto', postcode: '4000', country: 'Portugal', instructions: 'Ring twice' },
  quoteTiers: [{ id: 'sample', label: 'Sample', kind: 'sample', totalUnits: 6, manufacturerQuoteCents: 12000, currency: 'EUR' }, { id: 'bulk-1', label: 'Bulk 1', kind: 'bulk', totalUnits: 250, manufacturerQuoteCents: 300000, currency: 'EUR' }] };
html = render(review);
assert.match(html, /class="sa-pill od-pill-alert">Awaiting your review/);
assert.match(html, /<details id="quotation-review" class="od-section od-section-alert" open="">/); assert.match(html, /2 quote tiers ready to price/);
assert.match(html, /Quantity<\/span><strong>250 \/ 500<\/strong><small>Sample 6 units · 2 bulk options/);
assert.match(html, /Order value<\/span><strong>Not quoted<\/strong><small>2 tiers/);
assert.match(html, /Porto Knit<\/strong><span>Quote received/); assert.match(html, />Reassign<\/a>/);
assert.match(html, /Bulk 1<\/strong>/); assert.match(html, /EUR 3600\.00/, 'Calculated price includes the margin'); assert.match(html, /id="final-bulk-1"/);
assert.match(html, /Ceriga margin<\/dt><dd>20%/); assert.match(html, /Quote received<\/dt><dd>6 Dec 2026/); assert.match(html, /Customer currency<\/dt><dd>EUR/);
assert.match(html, /Ana Silva.*ana@example\.test.*Rua 1.*Ring twice/); assert.match(html, /Embroidered logo on chest/);
assert.doesNotMatch(html, /class="sa-btn sa-btn-primary"[^>]*><svg[^>]*><\/svg>Send/, 'Header submit waits for shipping approval');
console.log('PASS order detail review: alert status, open quotation with tiers and margin, quantities, manufacturer quote status, delivery and notes.');

// Overdue quotation and fulfilment.
html = render({ ...base, status: 'assigned', manufacturerId: 'f1', manufacturerName: 'Porto Knit', dueQuoteBy: '2026-01-02' });
assert.match(html, /od-fact od-fact-alert"><span class="od-fact-label">Manufacturer<\/span><strong>Porto Knit<\/strong><small>Quote overdue · Due 2 Jan 2026/);
html = render({ ...base, status: 'in_production', manufacturerId: 'f1', manufacturerName: 'Porto Knit', finalPriceCents: 450000, currency: 'EUR', trackingNumber: 'TRK123', paymentVerifiedAt: '2026-12-07T09:00:00Z' });
assert.equal((html.match(/data-step-state="done"/g) || []).length, 5); assert.match(html, /Stage 6 of 8/);
assert.match(html, /id="current-work"/); assert.match(html, /Production progress/); assert.match(html, /Quality quality/);
assert.match(html, /Order value<\/span><strong>EUR 4500\.00<\/strong><small>Approved price sent to the customer/); assert.match(html, /Tracking TRK123/);
assert.match(html, /<h2>Tracking<\/h2>/); assert.match(html, /value="TRK123"/); assert.match(html, /Payment verified<\/dt><dd>7 Dec 2026/);
console.log('PASS order detail fulfilment: overdue quote flag, completed stages, current work, approved value, tracking and payment date.');

// Tech pack order, missing order states.
html = render({ ...base, kind: 'techpack', status: 'completed', productName: 'Tee tech pack', exportFormat: 'pdf', finalPriceCents: 2900, currency: 'EUR' });
assert.match(html, /Tee tech pack/); assert.equal((html.match(/<li data-step-state=/g) || []).length, 3); assert.match(html, /Download ready/);
assert.match(html, /Billing<\/span><strong>EUR 29\.00/); assert.match(html, /<h2>Order record<\/h2>/);
assert.match(render(null, { loading: true }), /role="status"/);
html = render(null, { error: 'Orders could not be loaded.' }); assert.match(html, /role="alert"/); assert.match(html, />Try again</);
assert.match(render(null), /href="\/superadmin\/orders"/);
console.log('PASS order detail tech pack and missing-order states: three stages, billing, record, loading, error with retry and not found.');

// Order details tabs component. Hook order: 0 tab, 1 files state, 2 revision, 3 opening, 4 openError.
let tHook = 0, tOverrides = {}, tUpdates = [], tEffects = [], rpcResult = null, signCalls = [], signResult = {}, opened = [];
const tReact = { ...React, useState: initial => { const i = tHook++; return [i in tOverrides ? tOverrides[i] : typeof initial === 'function' ? initial() : initial, v => tUpdates.push([i, v])]; }, useEffect: f => tEffects.push(f), useRef: () => ({ current: null }) };
const tabsMod = await load('src/app/components/superadmin/AdminOrderDetailsTabs.tsx', n => ({ react: tReact, 'lucide-react': Icons, '../../data/builderSteps': { ORDER_SIZE_KEYS: ['xs', 's', 'm', 'l', 'xl', 'xxl'] },
  '../../lib/supabaseClient': { isSupabaseConfigured: true, getSupabase: () => ({ rpc: async (name, args) => { signCalls.push(['rpc', name, args]); if (rpcResult instanceof Error) throw rpcResult; return rpcResult; } }) },
  '../../lib/ordersDb': { createUploadSignedUrls: async paths => { signCalls.push(['sign', paths]); return Object.fromEntries(paths.filter(p => signResult[p]).map(p => [p, signResult[p]])); } },
  '../manufacturer/OrderSpecificationDetails': { OrderSpecificationDetails: p => el('p', { className: 'spec' }, 'Spec ' + p.section + ' ' + Object.keys(p.specs).join(',')) } })[n]);
const { AdminOrderDetailsTabs, fileRole, validFiles } = tabsMod;
assert.deepEqual(['u/o/1-submitted-mockup.png', 'u/o/1-submitted-mockup-back.png', 'u/o/garment-front.png', 'u/o/1-submitted-tech-pack.pdf', 'u/o/1-artwork-2.png', 'u/o/1-label-1.jpg', 'u/o/1-packaging-1.pdf', 'u/o/brief.docx'].map(fileRole), ['front', 'back', 'front', 'techpack', 'artwork', 'label', 'packaging', 'reference']);
assert.equal(validFiles({ documents: [] }), true); assert.equal(validFiles({ documents: [{ path: 1 }] }), false); assert.equal(validFiles(null), false);
const files = [{ path: 'u/o/1-submitted-mockup.png', name: 'Mockup', pinned: false, purpose: 'quotation' }, { path: 'u/o/2-artwork-1.png', name: 'Dice artwork', pinned: false, purpose: null }, { path: 'u/o/3-submitted-tech-pack.pdf', name: 'Tech pack', pinned: false, purpose: null }];
const detailOrder = { ...review, dueQuoteBy: '2026-11-28', specifications: { fit: 'relaxed', gsm: 236, fabricType: 'french-terry', techPackVersion: 1 } };
const tRender = (overrides, props = {}) => { tHook = 0; tEffects = []; tOverrides = overrides; return renderToStaticMarkup(el(AdminOrderDetailsTabs, { order: detailOrder, statusLabel: 'Quotation requested', techPack: el('p', null, 'Tech pack slot'), ...props })); };
html = tRender({ 1: { files, urls: { 'u/o/1-submitted-mockup.png': 'https://signed.example/front' }, loading: false, error: '' } });
assert.equal((html.match(/role="tab"/g) || []).length, 5); assert.match(html, /aria-selected="true"[^>]*>Overview<\/button>/);
for (const name of ['Measurements', 'Materials &amp; construction', 'Artwork, labels &amp; packaging', '>Files<']) assert.match(html, new RegExp(name), name);
assert.match(html, /<figcaption>Front<\/figcaption><div class="odt-image"><img src="https:\/\/signed\.example\/front" alt="Front view of the garment"/);
assert.match(html, /<figcaption>Back<\/figcaption>.*Back view not provided/);
assert.match(html, /Status<\/dt><dd>Quotation requested/); assert.match(html, /Due date<\/dt><dd>28 Nov 2026/); assert.match(html, /Order type<\/dt><dd>Sample \/ bulk options/); assert.match(html, /Quantity<\/dt><dd>Multiple quote options/);
assert.match(html, /Specification version 1/); assert.match(html, /Spec overview fit,gsm,fabricType,techPackVersion/); assert.match(html, /3 files attached by the customer/);
html = tRender({ 0: 'measurements', 1: { files, urls: {}, loading: false, error: '' } });
assert.match(html, /id="odt-panel-measurements"[^>]*><section/); assert.match(html, /<h4>Sample<\/h4>.*6 units/); assert.match(html, /<h4>Bulk 2<\/h4>.*500 units/); assert.match(html, /<td>200<\/td>/);
html = tRender({ 0: 'files', 1: { files, urls: {}, loading: false, error: '' } });
assert.match(html, /Tech pack slot/); assert.match(html, /Mockup<\/strong><small>Front mockup · Shared for quotation/); assert.match(html, /Dice artwork<\/strong><small>Artwork<\/small>/); assert.match(html, /Tech pack PDF/);
assert.equal((html.match(/>Open<\/button>/g) || []).length, 3); assert.match(html, /Links open for one hour/);
assert.match(tRender({ 1: { files: [], urls: {}, loading: true, error: '' } }), /<figcaption>Front<\/figcaption><div class="odt-image"><p role="status">/);
assert.match(tRender({ 0: 'files', 1: { files: [], urls: {}, loading: false, error: '' } }), /No files were attached to this order/);
html = tRender({ 1: { files: [], urls: {}, loading: false, error: 'denied' } }); assert.match(html, /role="alert"[^>]*>Order files could not be loaded\./); assert.match(html, />Try again</);
assert.match(tRender({ 1: { files: [], urls: {}, loading: false, error: '' } }, { order: { ...base, specifications: undefined } }), /Front view not provided/);
console.log('PASS order details tabs: five tabs, signed front mockup, missing back, summary, specification version, size runs, files with roles and sharing, loading, empty and error states.');
const flatten = n => !n || typeof n !== 'object' ? [] : [n, ...React.Children.toArray(n.props?.children).flatMap(flatten)];
const runEffect = async () => { tUpdates = []; tHook = 0; tEffects = []; tOverrides = {}; renderToStaticMarkup(el(AdminOrderDetailsTabs, { order: detailOrder, statusLabel: 'x' })); signCalls = []; tEffects[0](); await new Promise(r => setTimeout(r, 0)); return tUpdates.filter(([i]) => i === 1).map(([, v]) => typeof v === 'function' ? v({ files: [], urls: {}, loading: false, error: '' }) : v).at(-1); };
rpcResult = { data: { assigned: true, documents: files }, error: null }; signResult = { 'u/o/1-submitted-mockup.png': 'https://signed.example/front' };
let loaded = await runEffect();
assert.deepEqual(signCalls[0], ['rpc', 'admin_factory_order_share_options', { p_order: review.id }]); assert.deepEqual(signCalls[1], ['sign', ['u/o/1-submitted-mockup.png']], 'Only garment mockups are signed up front');
assert.equal(loaded.files.length, 3); assert.equal(loaded.urls['u/o/1-submitted-mockup.png'], 'https://signed.example/front'); assert.equal(loaded.loading, false);
rpcResult = { data: null, error: { message: 'Superadmin authorisation required' } }; loaded = await runEffect(); assert.equal(loaded.error, 'Superadmin authorisation required'); assert.equal(loaded.files.length, 0);
rpcResult = { data: { documents: 'x' }, error: null }; loaded = await runEffect(); assert.equal(loaded.error, 'Order files could not be loaded');
rpcResult = { data: { documents: [] }, error: null }; loaded = await runEffect(); assert.deepEqual(loaded.files, []); assert.equal(loaded.error, '');
globalThis.window = { open: (...a) => opened.push(a) };
tHook = 0; tEffects = []; tUpdates = []; tOverrides = { 0: 'files', 1: { files, urls: {}, loading: false, error: '' } };
const openButton = flatten(AdminOrderDetailsTabs({ order: detailOrder, statusLabel: 'x' })).find(n => n.type === 'button' && n.props.className === 'sa-btn sa-btn-outline');
signResult = { 'u/o/1-submitted-mockup.png': 'https://signed.example/file' }; await openButton.props.onClick(); await new Promise(r => setTimeout(r, 0));
assert.deepEqual(opened.at(-1), ['https://signed.example/file', '_blank', 'noopener,noreferrer']);
signResult = {}; await openButton.props.onClick(); await new Promise(r => setTimeout(r, 0));
assert.ok(tUpdates.some(([i, v]) => i === 4 && v === 'The file could not be opened. Try again.'), 'Unsigned files show an error instead of opening');
delete globalThis.window;
console.log('PASS order details files: RPC load, mockup-only signing, database error, invalid data, empty list, open in a new tab and open failure.');
