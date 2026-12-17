import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';

const i18n = original => specifier => { if (/\/i18n\/i18n$/.test(specifier)) { let actual; try { actual = original(specifier); } catch {} if (!actual) return localeMocks['../../i18n/i18n']; for (const [key, value] of Object.entries(localeMocks['../../i18n/i18n'])) if (!(key in actual)) actual[key] = value; return actual; } return original(specifier); };
const stub = new Proxy({}, { get: (_, key) => key === '__esModule' ? false : () => null });
const load = async (file, resolve) => { const mod = { exports: {} }; new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(file, 'utf8'), file.split('/').pop(), { format: 'cjs' })).code)(React, i18n(n => n.endsWith('.css') ? {} : /i18n\/i18n$/.test(n) ? undefined : resolve(n) ?? stub), mod, mod.exports); return mod.exports; };
const flat = n => !n || typeof n !== 'object' ? [] : [n, ...React.Children.toArray(n.props?.children).flatMap(flat)];
const link = { Link: ({ to, children, ...p }) => React.createElement('a', { ...p, href: to }, children), Navigate: ({ to }) => React.createElement('p', null, 'redirect ' + to) };

// Notifications: relative times (Figma shows "12 min ago", "2 hr ago", "Yesterday").
const notifications = await load('src/app/pages/superadmin/SuperAdminNotificationsPage.tsx', n => ({ react: React, 'react-router': link, 'lucide-react': Icons })[n]);
const now = new Date('2026-12-08T15:00:00');
assert.match(notifications.relativeTime('2026-12-08T14:48:00', now), /12 min/);
assert.match(notifications.relativeTime('2026-12-08T14:59:40', now), /^(Now|This minute|0 min)/i);
assert.match(notifications.relativeTime('2026-12-08T13:00:00', now), /2 hr/);
assert.equal(notifications.relativeTime('2026-12-07T09:00:00', now), 'Yesterday');
assert.match(notifications.relativeTime('2026-12-01T09:00:00', now), /1 Dec/);
assert.match(notifications.relativeTime('2025-11-20T09:00:00', now), /2025/, 'Older years include the year');
console.log('PASS notifications relative time: minutes, hours, yesterday, dates and older years.');

// Review submissions page.
let reloadSeen = [], hook = 0, overrides = {}, updates = [];
const state = initial => { const i = hook++; return [i in overrides ? overrides[i] : typeof initial === 'function' ? initial() : initial, v => updates.push([i, v])]; };
const submissions = await load('src/app/pages/superadmin/SuperAdminFactorySubmissions.tsx', n => ({ react: { ...React, useState: state }, 'react-router': link, './FactoryReviewQueue': { FactoryReviewQueue: p => { reloadSeen.push(p.reload); return React.createElement('p', null, 'Queue ' + p.reload); } } })[n]);
hook = 0; let html = renderToStaticMarkup(React.createElement(submissions.SuperAdminFactorySubmissions));
assert.match(html, /href="\/superadmin\/manufacturers">← Manufacturers<\/a>/); assert.match(html, /Review submissions/); assert.match(html, /Queue 0/);
hook = 0; updates = []; flat(submissions.SuperAdminFactorySubmissions()).find(n => n.type === 'button').props.onClick(); assert.equal(updates.at(-1)[1](0), 1, 'Refresh bumps the queue reload counter');
console.log('PASS review submissions page: back link, heading, queue and refresh.');

// Factory profile tabs. Hook order: 0 accessError, 1 hydrated, 2 status, 3 notes, 4 garmentTypes, 5 specialties, 6 specialtyDraft,
// 7 certifications, 8 certDraft, 9 savedAccess, 10 config, 11 pendingPlanId, 12 confirm, 13 saving, 14 verifyOpen, 15 accessOpen, 16 editing, 17 savedMatching.
const seed = { userId: 'f1', name: 'Porto Knit', email: 'ops@porto.example', location: 'Porto', country: 'Portugal', status: 'active', onboardingComplete: true, internalNotes: 'Reliable', garmentTypes: ['Hoodies', 'T-shirts', 'Shorts'], specialties: ['Embroidery'], certifications: [], capacityUnitsPerMonth: 5000, moq: 100, leadTimeDays: 21, joinedAt: '2026-01-01', assignedOrders: 2 };
const orders = [{ id: 'order-aaaaaaaa', manufacturerId: 'f1', status: 'in_production', productName: 'Hoodie run', createdAt: '2026-12-01', finalPriceCents: 10000, currency: 'EUR' }, { id: 'order-bbbbbbbb', manufacturerId: 'f1', status: 'completed', productName: 'Tee run', createdAt: '2026-11-01', finalPriceCents: 5000, currency: 'EUR' }];
const config = { userId: 'f1', manufacturerPlanId: 'standard', enabledPages: ['orders'] };
let params = new URLSearchParams(), setParams = [], hydratedState = { 1: true, 2: 'active', 3: 'Reliable', 4: seed.garmentTypes, 5: seed.specialties, 7: [], 9: config, 10: config, 17: { garmentTypes: seed.garmentTypes, specialties: seed.specialties, certifications: [] } };
globalThis.window = { location: { hash: '' } };
const detail = await load('src/app/pages/superadmin/SuperAdminManufacturerDetail.tsx', n => ({
  react: { ...React, useState: state, useEffect: () => {}, useMemo: f => f(), useRef: () => ({ current: false }) },
  'react-router': { ...link, useParams: () => ({ id: 'f1' }), useSearchParams: () => [params, next => setParams.push(next)] },
  'lucide-react': Icons, sonner: { toast: { success() {}, error() {} } },
  '../../hooks/useSuperadminData': { useSuperadminData: () => ({ manufacturerList: [seed], orders, loading: false, refresh: async () => {} }) },
  '../../data/manufacturersMock': { ALL_GARMENT_CATEGORIES: ['Hoodies', 'T-shirts', 'Shorts', 'Jackets'], COMMON_CERTIFICATIONS: ['GOTS', 'OEKO-TEX'] },
  '../../data/crmAccessMock': { MANUFACTURER_PLANS: [{ id: 'standard', name: 'Standard', monthlyFee: 0, commission: 10 }, { id: 'pro', name: 'Pro', monthlyFee: 99, commission: 6 }], PAGE_ACCESS: { manufacturers: [{ id: 'orders', label: 'Orders', description: 'Order list' }, { id: 'messages', label: 'Messages', description: 'Inbox' }] }, getProfileAccess: () => config, upsertProfileAccess: () => {} },
  '../../data/superadminPricingMock': { resolveMarginForPlan: () => 12 },
  '../../data/superadminMock': { STATUS_LABELS: { in_production: 'In production', completed: 'Completed' }, formatMoney: (c, cur) => cur + ' ' + (c / 100).toFixed(2) },
  '../../lib/accountCurrency': { displayMoney: (c, cur) => cur + ' ' + (c / 100).toFixed(2), useCurrency: () => {}, sumConvertedMinor: rows => rows.reduce((s, r) => s + r.cents, 0), formatAccountTotal: n => 'EUR ' + (n / 100).toFixed(2) },
  '../../components/ConfirmDialog': { ConfirmDialog: () => null },
  '../../components/PageLoadingFallback': { PageLoadingFallback: () => React.createElement('p', { role: 'status' }, 'Loading profile') },
  '../../components/ui/switch': { Switch: p => React.createElement('input', { type: 'checkbox', role: 'switch', checked: !!p.checked, readOnly: true, 'aria-label': p['aria-label'] }) },
  '../../components/superadmin/AdminRecordControls': { AdminRecordControls: () => React.createElement('span', null, 'record-controls') },
  '../../components/superadmin/AdminFactoryTeam': { AdminFactoryTeam: () => React.createElement('p', null, 'Factory team') },
  './FactoryOnboardingChecklist': { FactoryOnboardingChecklist: () => React.createElement('p', null, 'Onboarding checklist') },
  '../../components/manufacturer/FactoryVerificationPanel': { FactoryVerificationPanel: () => React.createElement('p', null, 'Verification panel') },
})[n]);
const page = extra => { hook = 0; overrides = { ...hydratedState, ...extra }; return renderToStaticMarkup(React.createElement(detail.SuperAdminManufacturerDetail)); };
html = page();
assert.match(html, /Porto Knit/); assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*>Overview/); assert.match(html, />Capabilities</); assert.match(html, />Commercial &amp; access</);
assert.match(html, /Factory &amp; verification/); assert.match(html, /ops@porto\.example/); assert.match(html, /View verification/); assert.doesNotMatch(html, /Verification panel/, 'Verification stays collapsed until opened');
assert.match(html, /1 active · 1 completed · 2 in total/); assert.match(html, /href="\/superadmin\/orders\?q=Porto%20Knit"|href="\/superadmin\/orders\?q=Porto Knit"/); assert.match(html, /href="\/superadmin\/orders\?view=everything&amp;factory=f1"/);
assert.match(page({ 14: true }), /Verification panel/);
params = new URLSearchParams('tab=capabilities'); html = page();
assert.match(html, /aria-selected="true"[^>]*>Capabilities/); assert.match(html, /Hoodies/); assert.match(html, /Embroidery/); assert.match(html, /No certifications recorded/); assert.match(html, /5,000 units \/ month · MOQ 100/);
assert.match(page({ 16: 'garments' }), /Jackets/, 'Editing product matching lists all garment categories');
params = new URLSearchParams('tab=commercial'); html = page();
assert.match(html, /Standard/); assert.match(html, /Pro/); assert.match(html, /Manage access/); assert.doesNotMatch(html, /Factory team/, 'Access details stay collapsed until opened'); assert.match(html, /Reliable/);
assert.match(page({ 15: true }), /Factory team/);
params = new URLSearchParams(); assert.match(page({ 1: false }), /Loading profile/);
assert.match(page({ 0: 'Settings unavailable' }), /role="alert"/);
assert.match(page({ 3: 'Changed notes' }), /md-unsaved|You have unsaved changes/);
hook = 0; overrides = hydratedState; setParams = []; flat(detail.SuperAdminManufacturerDetail()).find(n => n.props?.role === 'tab' && flat(n).some(c => c === 'Commercial & access' || c?.props?.children === 'Commercial & access') || n.props?.role === 'tab' && String(n.props.children).includes('Commercial')).props.onClick();
assert.ok(setParams.length === 1, 'Switching tabs updates the URL');
delete globalThis.window;
console.log('PASS factory profile: Overview/Capabilities/Commercial tabs from the URL, collapsed verification and access, pipeline summary and links, garment editor, loading, error and unsaved states.');
