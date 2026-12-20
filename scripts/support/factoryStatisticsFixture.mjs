/** A factory with a year of work, as returned by factory_statistics_v2(30). "Now" is 18 December 2026, 12:00 UTC. */
const now = Date.parse('2026-12-18T12:00:00Z'), DAY = 864e5;
export const ago = d => new Date(now - d * DAY).toISOString();
let n = 0;
export const order = o => {
  const id = String(++n).padStart(8, '0') + '-0000-4000-8000-000000000000';
  const released = o.released ?? null, lead = o.lead ?? 20;
  return { id, name: 'Order ' + n, garment: 'hoodie', kind: 'bulk', client: 'C-1042', created: ago((released ?? 1) + 3), status: o.sent != null ? 'completed' : 'processing',
    confirmedAt: released == null ? null : ago(released), releasedAt: released == null ? null : ago(released), startedAt: released == null ? null : ago(released - 1),
    dueAt: released == null ? null : ago(released - lead), dispatchedAt: o.sent == null ? null : ago(o.sent), units: 200, tracked: o.sent != null, qcStatus: o.sent != null ? 'approved' : 'not_submitted',
    resample: false, fabric: 'Fleece', decorations: ['DTG'], delays: [], updates: [], updatedThisWeek: false, currency: 'EUR', value: 100000, cost: null,
    ...Object.fromEntries(Object.entries(o).filter(([k]) => !['released', 'sent', 'lead'].includes(k))) };
};
export const orders = [
  order({ released: 40, sent: 25, cost: 60000, updates: [{ at: ago(33), ok: true }, { at: ago(26), ok: true }] }), // 1: on time
  order({ released: 35, sent: 10, value: 200000, cost: 160000, decorations: ['Screen print'], delays: ['materials'], updates: [{ at: ago(28), ok: true }, { at: ago(21), ok: false }, { at: ago(14), ok: true }] }), // 2: 5 days late
  order({ released: 10, garment: 'tshirt', client: 'C-2001', units: 500, value: 300000, updates: [{ at: ago(3), ok: true }], updatedThisWeek: true }), // 3: in production, due in 10 days
  order({ released: 18, client: 'C-2001', kind: 'sample', units: 2, value: 5000, lead: 14, updates: [{ at: ago(11), ok: true }, { at: ago(4), ok: false }], delays: ['staff'] }), // 4: overdue by 4 days
  order({ released: 5, garment: 'tshirt', client: 'C-3000', units: 600, value: 120000, currency: 'GBP', startedAt: null, lead: 40 }), // 5: confirmed, not started, due in January
  order({ released: 45, sent: 38, kind: 'sample', units: 1, value: 4000, lead: 10 }), // 6: previous period, on time
  order({ released: 28, sent: 15, kind: 'sample', units: 1, value: 4000, lead: 14, resample: true, created: ago(29) }), // 7: re-sample, on time
  order({ released: null, client: 'C-4000', value: null, currency: null, units: null, status: 'submitted' }), // 8: still quoting
  order({ released: 400, sent: 385, value: 50000 }), // 9: last year
];
const [a, b, , , , f, g] = orders;
export const report = {
  days: 30, generatedAt: new Date(now).toISOString(), since: ago(30), previousSince: ago(60), financial: true, factory: { name: 'Fixture', capacity: 1000, moq: 250 }, orders,
  reports: [
    { order: f.id, version: 1, submitted: ago(40), reviewed: ago(39), status: 'approved', issues: false, reason: null, fixedD: null },
    { order: a.id, version: 1, submitted: ago(27), reviewed: ago(26), status: 'approved', issues: false, reason: null, fixedD: null },
    { order: g.id, version: 1, submitted: ago(17), reviewed: ago(16), status: 'approved', issues: false, reason: null, fixedD: null },
    { order: b.id, version: 1, submitted: ago(14), reviewed: ago(13), status: 'changes_required', issues: true, reason: 'Loose stitching on the cuffs', fixedD: 1.5 },
    { order: b.id, version: 2, submitted: ago(11.5), reviewed: ago(11), status: 'approved', issues: false, reason: null, fixedD: null },
  ],
  stages: [{ order: a.id, stage: 'preparation', at: ago(28), planned: 3, actual: 3 }, { order: b.id, stage: 'preparation', at: ago(25), planned: 3, actual: 7 }, { order: b.id, stage: 'cutting_sewing', at: ago(15), planned: 12, actual: 11 }],
  problems: [{ order: b.id, at: ago(6), resolved: false }, { order: a.id, at: ago(20), resolved: true }],
  replies: [{ at: ago(5), min: 180, by: 'owner' }, { at: ago(9), min: 240, by: 'owner' }, { at: ago(45), min: 600, by: 'owner' }],
  payouts: [
    { order: b.id, currency: 'EUR', cents: 200000, status: 'pending', expectedOn: '2026-12-22', receivedAt: null },
    { order: g.id, currency: 'EUR', cents: 4000, status: 'pending', expectedOn: '2026-12-10', receivedAt: null },
    { order: a.id, currency: 'EUR', cents: 100000, status: 'received', expectedOn: '2026-12-01', receivedAt: ago(17) },
  ],
  team: [{ id: 'owner', name: 'Ana R.', role: 'owner', roleName: null, orders: [orders[2].id, orders[3].id], updates: 6 }, { id: 'staff', name: 'Ben T.', role: 'staff', roleName: 'Cutting lead', orders: [a.id], updates: 0 }],
};
export const emptyReport = { ...report, factory: { name: 'New', capacity: null, moq: null }, orders: [], reports: [], stages: [], problems: [], replies: [], payouts: [], team: [] };
