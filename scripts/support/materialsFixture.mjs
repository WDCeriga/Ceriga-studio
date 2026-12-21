/** A factory's stock around Monday 21 December 2026, shaped as factory_stock() returns it. */
export const TODAY = '2026-12-21';
export const ORDER = n => `${n}0000000-0000-4000-8000-00000000000${n}`;
const fabric = (name, gsm, colour, hex = null) => ({ name, gsm, colour, hex });
const order = (n, name, units, more = {}) => ({ id: ORDER(n), key: 'k' + n, name, garment: 'Hoodie', state: 'confirmed', cuttable: true, holds: true, cut: false, at: `2026-12-0${n}T09:00:00Z`, dueOn: '2027-01-20', units, weighted: units, fabric: fabric('Brushed fleece', 380, 'Black'), lines: [], ...more });
export const stock = () => ({
  factoryId: 'f-1', today: TODAY, timezone: 'Europe/Lisbon', costs: true, currency: 'EUR', garments: ['Hoodie', 'T-shirt'], tracking: true, since: '2026-11-02T09:00:00Z', stocktakeAt: '2026-12-01T09:00:00Z', askedAt: null,
  suppliers: [{ id: 's-1', name: 'Tessimax', supplies: 'Fleece', leadDays: 12, minimum: '300 m' }, { id: 's-2', name: 'YKK', supplies: 'Zips', leadDays: 20, minimum: '' }],
  materials: [
    { id: 'm-fleece', name: 'Brushed fleece', kind: 'fabric', colour: 'Black', hex: '#111111', gsm: 380, unit: 'metres', quantity: 200, reorderAt: 150, supplierId: 's-1', supplier: 'Tessimax', certificate: 'OEKO-TEX', location: 'Rack A', notes: '', cost: 6.4, costCurrency: 'EUR',
      lots: [{ id: 'lot-1', lot: '24-118', rolls: 3, quantity: 140, on: '2026-11-20' }, { id: 'lot-2', lot: '24-131', rolls: 1, quantity: 60, on: '2026-12-10' }], estimates: [{ garment: 'Hoodie', perUnit: 1.2, waste: 10 }] },
    { id: 'm-zip', name: 'YKK zip 60 cm', kind: 'trim', colour: 'Black', hex: null, gsm: null, unit: 'units', quantity: 400, reorderAt: 0, supplierId: 's-2', supplier: 'YKK', certificate: '', location: '', notes: '', cost: 0.35, costCurrency: 'EUR', lots: [], estimates: [{ garment: 'Hoodie', perUnit: 1, waste: 0 }] },
    { id: 'm-rib', name: 'Rib 2x2', kind: 'fabric', colour: 'Grey', hex: '#9a9a9a', gsm: 300, unit: 'kg', quantity: 30, reorderAt: 0, supplierId: null, supplier: '', certificate: '', location: '', notes: '', cost: null, costCurrency: null, lots: [], estimates: [] },
  ],
  orders: [
    order(1, 'Rush Hoodies', 100, { lines: [{ materialId: 'm-zip', used: true, perUnit: null, lotId: null, ignored: false }] }),
    order(2, 'Club Hoodies', 120),
    order(3, 'Team Tees', 300, { garment: 'T-shirt', state: 'quote', holds: false, cuttable: false, fabric: fabric('Cotton jersey', 180, 'White') }),
  ],
  supplies: [{ id: 'sup-1', number: 1, source: 'supplier', supplierId: 's-1', supplier: 'Tessimax', materialId: 'm-fleece', name: '', quantity: 60, orderId: null, forOrder: false, orderName: null, orderedOn: '2026-12-15', on: '2026-12-29', firstOn: '2026-12-24', confirmed: true, received: 0, receivedOn: null, revision: 2 }],
  logs: [{ orderId: ORDER(8), name: 'Winter Hoodies', garment: 'Hoodie', pieces: 80, weighted: 80, at: '2026-12-05T15:00:00Z', photos: [], usage: [
    { materialId: 'm-fleece', name: 'Brushed fleece · Black', kind: 'fabric', unit: 'metres', lot: '24-118', estimate: 105.6, used: 110, waste: { marker: 8, faults: 3 }, cost: 6.4, currency: 'EUR' },
    { materialId: 'm-zip', name: 'YKK zip 60 cm · Black', kind: 'trim', unit: 'units', lot: '', estimate: 80, used: 80, waste: null, cost: 0.35, currency: 'EUR' }] }],
});
export const history = () => [
  { id: 'h1', at: '2026-12-10T09:00:00Z', kind: 'received', change: 60, lot: '24-131', details: { rolls: 1, number: 1 }, orderId: null, who: 'Ana K.' },
  { id: 'h2', at: '2026-12-05T15:00:00Z', kind: 'cutting', change: -110, lot: '24-118', details: { estimate: 105.6, used: 110 }, orderId: ORDER(8), who: 'Marta' },
  { id: 'h3', at: '2026-11-02T09:00:00Z', kind: 'opening', change: 250, lot: '24-118', details: { source: 'sheet' }, orderId: null, who: 'Marta' },
];
