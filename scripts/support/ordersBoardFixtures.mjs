/** Order facts shaped exactly like admin_orders_board() and factory_orders_board() return them. */
const DAY = 86_400_000;
export const day = offset => { const date = new Date(Date.now() + offset * DAY); return date.toLocaleDateString('en-CA'); };
export const time = offset => new Date(Date.now() + offset * DAY).toISOString();
let sequence = 0;
const id = () => `${String(++sequence).padStart(8, '0')}-0000-4000-8000-000000000000`;

export const fact = (values = {}) => ({
  id: id(), kind: 'production', title: 'Black heavyweight tee', garment: 'tshirt', colour: 'Black', units: '300', run: 'bulk', status: 'submitted', factoryStatus: 'new', qcStatus: 'not_submitted',
  released: false, stage: null, progressAt: null, delayed: false, due: day(5), createdAt: time(-30), updatedAt: time(-1), completedAt: null, starred: false, viewedAt: null, mine: false, lastAction: null, lastActionAt: null, ...values,
});
const made = values => ({ status: 'processing', factoryStatus: 'in_production', released: true, progressAt: time(-1), ...values });
const admin = values => fact({ brand: 'Northline Studio', brandId: 'brand-1', brandEmail: 'brand@example.test', factory: 'Dhaka Works', factoryId: 'factory-1', paid: false, paymentVerified: false, valueCents: 480000, currency: 'GBP', quotesAsked: 0, quotesIn: 0, ...values });
const factory = values => fact({ ref: 'JB-2144', client: 'C-1042', returning: true, productRef: 'P-1', progressVersion: 2, expected: null, reason: null, quotedAt: null, drafting: false, priceCents: 21000, currency: 'GBP', comparison: false, ...values });

export const adminBoard = () => ({
  orders: [
    admin({ title: 'Black fleece hoodie', garment: 'hoodie', factoryStatus: 'quoted', quotesIn: 0, due: day(-2), starred: true, viewedAt: time(-.1), lastAction: 'assigned', lastActionAt: time(-3) }),
    admin({ title: 'Navy joggers', garment: 'joggers', colour: 'Navy', brand: 'Saltwater Club', brandId: 'brand-2', factoryStatus: 'quoted', due: day(0) }),
    admin(made({ title: 'Olive field jacket', garment: 'jacket', colour: 'Olive', run: 'sample', stage: 'cutting_sewing', progressAt: time(-9), due: day(-1), units: '6', mine: true })),
    admin({ title: 'Sand cargo shorts', garment: 'shorts', colour: 'Sand', status: 'paid', factoryStatus: 'quoted', paid: true, due: day(-1) }),
    admin(made({ title: 'White cotton tee', colour: 'White', run: 'bulk', stage: 'quality_control', qcStatus: 'pending_review', due: day(1) })),
    admin({ title: 'Lilac snapback cap', garment: 'cap', colour: 'Lilac', factory: null, factoryId: null, factoryStatus: null, due: null }),
    admin(made({ title: 'Forest hoodie', garment: 'hoodie', colour: 'Green', stage: 'finishing', due: day(20), lastAction: 'factory_reminded', lastActionAt: time(-40) })),
    admin({ title: 'Ecru heavyweight tee', colour: 'Ecru', status: 'priced', factoryStatus: 'quoted', due: day(6) }),
    admin({ title: 'Charcoal joggers', garment: 'joggers', colour: 'Charcoal', status: 'shipping', factoryStatus: 'in_production', released: true, qcStatus: 'approved', due: day(3) }),
    admin({ title: 'Red 5-panel cap', garment: 'cap', colour: 'Red', status: 'completed', factoryStatus: 'completed', released: true, completedAt: time(-4), due: null }),
    admin({ kind: 'tech-pack', title: 'Hoodie tech pack', garment: 'hoodie', run: 'unclassified', factory: null, factoryId: null, factoryStatus: null, status: 'paid', due: null, units: null }),
  ],
  total: 11, delivered30: 1, onTime: { 'factory-1': { measured: 4, onTime: 3 } }, view: { defaultView: null, canSwitch: true },
});

export const factoryBoard = () => ({
  orders: [
    factory({ title: 'Navy pullover hoodie', garment: 'hoodie', colour: 'Navy', run: 'options', ref: null, due: day(0), priceCents: null }),
    factory({ title: 'Oat fleece joggers', garment: 'joggers', colour: 'Oat', run: 'options', drafting: true, due: day(2) }),
    factory({ title: 'Black fleece hoodie', garment: 'hoodie', factoryStatus: 'clarifying', reason: '250+ tier above market', quotedAt: time(-2), due: day(3) }),
    factory({ title: 'White crew tee', colour: 'White', factoryStatus: 'quoted', quotedAt: time(-2), due: day(4) }),
    factory(made({ title: 'Olive field jacket', garment: 'jacket', colour: 'Olive', run: 'sample', stage: 'cutting_sewing', progressAt: time(-9), due: day(-1), units: '6' })),
    factory(made({ title: 'Forest hoodie', garment: 'hoodie', colour: 'Green', stage: 'finishing', progressAt: time(-8), due: day(12), expected: day(12), lastAction: 'update_order_production', lastActionAt: time(-8) })),
    factory(made({ title: 'White cotton tee', colour: 'White', stage: 'quality_control', due: day(2), starred: true, viewedAt: time(-.1) })),
    factory(made({ title: 'Black heavyweight tee', stage: 'quality_control', qcStatus: 'approved', due: day(1) })),
    factory({ title: 'Charcoal joggers', garment: 'joggers', colour: 'Charcoal', status: 'shipping', factoryStatus: 'in_production', released: true, qcStatus: 'approved', due: day(-3) }),
  ],
  total: 9, delivered30: 18, decided: { won: 3, lost: 1 }, performance: { capacity: 10000, bookedUnits: 8200, onTime: { measured: 10, onTime: 9 }, replyHours: 3.2 },
  setup: { onboarded: true, status: 'active', capacity: true }, view: { defaultView: null, canSwitch: true, setBy: null },
});
