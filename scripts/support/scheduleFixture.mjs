/** A factory's schedule facts around Monday 21 December 2026, shaped as factory_schedule() returns them. */
export const TODAY = '2026-12-21';
const rules = { method: 'lines', shiftHours: 8, efficiency: 75, bufferDays: 3, overtime: 2, warnOver: 90, pencilQuotes: true, confirmedAt: '2026-12-10T09:00:00Z', askedAt: null };
const order = (n, name, garment, units, dueOn, more = {}) => ({ id: `${n}0000000-0000-4000-8000-000000000000`, key: `${n}0000000-0000-4000-8000-000000000000`, name, garment, units, state: 'active', createdOn: '2026-11-20', releasedOn: '2026-12-10', dueOn, stage: 'materials', rework: false, stageOn: '2026-12-14', history: [{ stage: 'materials', on: '2026-12-14' }], expectedOn: null, stages: null, problem: null, decoration: [], lineId: null, startOn: null, finishOn: null, revision: 0, progress: [], ...more });
export const ORDER = n => `${n}0000000-0000-4000-8000-000000000000`;
export const factory = () => ({
  id: 'f-1', name: 'Porto Knit Co', city: 'Porto', country: 'Portugal', today: TODAY, rules: { ...rules }, monthly: 9000, garments: ['Hoodies', 'T-shirts', 'Polo shirts'], workdays: [1, 2, 3, 4, 5], timezone: 'Europe/Lisbon', revision: 1,
  lines: [
    { id: 'l-a', area: 'sewing', name: 'Line A', garments: ['Hoodies'], machines: 14, people: 12, shifts: 1, lead: 'Marta', dailyUnits: null, partnerId: null },
    { id: 'l-b', area: 'sewing', name: 'Line B', garments: ['T-shirts', 'Polo shirts'], machines: 10, people: 9, shifts: 1, lead: '', dailyUnits: null, partnerId: null },
    { id: 'l-c', area: 'cutting', name: 'Cutting', garments: [], machines: null, people: null, shifts: 1, lead: '', dailyUnits: 900, partnerId: null },
    { id: 'l-p', area: 'printing', name: 'Print room', garments: [], machines: 2, people: 3, shifts: 1, lead: '', dailyUnits: 600, partnerId: null },
  ],
  minutes: [{ garment: 'Hoodies', sewing: 22, finishing: 4, lineId: 'l-a' }], partners: [{ id: 'p-1', name: 'WashCo', service: 'washes', days: 6 }],
  orders: [
    order(1, 'Spring Drop Hoodies', 'Hoodies', 1200, '2027-01-29', { stage: 'cutting_sewing', stageOn: '2026-12-15', decoration: ['Screen print'], history: [{ stage: 'materials', on: '2026-12-10' }, { stage: 'cutting_sewing', on: '2026-12-15' }] }),
    order(2, 'Club Tee', 'T-shirts', 2400, '2027-02-26'),
    order(3, 'Rush Hoodies', 'Hoodies', 900, '2026-12-30'),
    order(4, 'Golf Polo', 'Polo shirts', 600, null, { state: 'waiting', releasedOn: null }),
    order(5, 'Winter Hoodie quote', 'Hoodies', 500, '2027-03-19', { state: 'quote', releasedOn: null }),
  ],
  closures: [{ id: 'c-1', start: '2026-12-24', end: '2026-12-27', reason: 'Christmas', revision: 1 }],
  events: [{ id: 'e-1', kind: 'delivery', on: '2026-12-22', until: null, title: 'Fleece 320 gsm', note: '', orderId: ORDER(3), lineId: null, halfDay: false, details: {} }, { id: 'e-2', kind: 'visit', on: '2026-12-23', until: null, title: 'Northline', note: '', orderId: null, lineId: null, halfDay: false, details: {} }],
  log: [{ id: 'g-1', at: '2026-12-18T10:00:00Z', orderId: ORDER(3), order: 'Rush Hoodies', kind: 'move', before: null, after: null, days: 3, missesDue: true, reason: 'Fabric late', who: 'Marta' }],
});
export const network = () => {
  const one = { ...factory(), capabilities: ['Screen print'], regions: ['EU', 'UK'], setup: ['how', 'labels', 'calendar', 'quality'], verified: true, record: { orders: 10, onTime: 9 } };
  const two = { ...factory(), id: 'f-2', name: 'Izmir Denim', city: 'Izmir', country: 'Turkey', rules: { ...rules, method: 'monthly', confirmedAt: null }, lines: [], minutes: [], partners: [], monthly: 6000, garments: ['Hoodies', 'Jeans'], orders: [], closures: [], events: [], log: [], capabilities: [], regions: null, setup: [], verified: false, record: { orders: 0, onTime: 0 } };
  const three = { ...two, id: 'f-3', name: 'Lima Tops', city: '', country: 'Peru', monthly: 0, garments: ['T-shirts'], rules: { ...two.rules, askedAt: '2026-12-21T08:00:00Z' } };
  return { staleDays: 30, factories: [one, two, three], openOrders: [{ id: 'o-9', name: 'New Hoodie Run', garment: 'Hoodies', units: 300, country: 'Ireland', decoration: [] }] };
};
