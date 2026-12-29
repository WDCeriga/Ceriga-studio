import { detailedStudio, plainStudio } from './studioSpecifications.mjs';
// A small fake of the database calls the factory's order page makes. It remembers drafts, quotes, ticks and check-ins, so the page can be clicked through.
const DAY = 86_400_000, at = offset => new Date(Date.now() + offset * DAY).toISOString();
const sizes = total => ({ s: Math.round(total * .2), m: Math.round(total * .3), l: Math.round(total * .3), xl: total - Math.round(total * .2) - 2 * Math.round(total * .3) });
const run = (id, total) => ({ id, kind: id === 'sample' ? 'sample' : 'bulk', targetTotal: total, bySize: sizes(total) });
const shipping = { priceCents: 9000, currency: 'GBP', provider: 'Factory freight', method: 'Air freight', origin: 'Portugal', destination: 'GB' };
const tier = (id, units, cents) => ({ id, kind: id === 'sample' ? 'sample' : 'bulk', label: id === 'sample' ? 'Samples' : 'Bulk · ' + units + ' units', totalUnits: units, unitPriceCents: cents, manufacturerQuoteCents: cents * units, currency: 'GBP', leadTimeDays: 24, shipping });
/** Most samples use the older short form; hoodies carry a full Studio design, as real orders do. */
const specsFor = fact => /black fleece hoodie|navy pullover/i.test(fact.title) ? plainStudio : /forest hoodie/i.test(fact.title) ? detailedStudio : specifications;
const specifications = { fit: 'relaxed', fabricType: 'cotton-jersey', gsm: 240, colours: [{ name: 'Navy', hex: '#22345e' }], decoration: [{ printMethod: 'Embroidery', placement: 'Chest' }], packagingType: 'Polybag', extraDetails: { fabric: 'Pre-shrunk, please.' }, measurements: { chest: { s: 52, m: 55, l: 58, xl: 61 } }, measurementUnit: 'cm' };
const STAGES = ['preparation', 'cutting_sewing', 'finishing'], KEYS = { preparation: ['approved', 'quantities', 'materials'], cutting_sewing: ['construction', 'decoration'], finishing: ['finish', 'ready'] };

/** `admin` adds what only Ceriga may call and shows every order from its side. */
export function orderPageFakes(facts, admin = false) {
  const rows = new Map(), drafts = new Map(), terms = new Map(), checks = new Map();
  const of = id => facts.find(fact => fact.id === id);
  const row = id => {
    const fact = of(id);
    if (!fact || fact.missing) return null;
    if (!rows.has(id)) {
      const bulk = fact.run === 'sample' ? 300 : Number(fact.units) || 300, quantities = { mode: 'custom_clothing', sample: run('sample', 6), bulkRuns: [run('bulk-1', bulk), run('bulk-2', bulk + 200)] };
      const quoted = Boolean(fact.quotedAt) || fact.released || (admin && fact.factoryStatus === 'quoted');
      rows.set(id, { id, user_id: 'brand-1', kind: fact.kind, product_name: fact.title, garment_type: fact.garment, status: fact.status, price_options: admin && ['priced', 'paid', 'processing', 'shipping', 'completed'].includes(fact.status) && fact.kind !== 'techpack' ? [['sample', 267.9], ['bulk-1', 3313.5], ['bulk-2', 5170]].map(([id, price]) => ({ id, label: id, priceCents: Math.round(price * 100), currency: 'GBP' })) : null, factory_status: fact.factoryStatus, factory_reject_reason: fact.reason, qc_status: fact.qcStatus,
        created_at: fact.createdAt, updated_at: fact.updatedAt, completed_at: fact.completedAt, assigned_manufacturer_id: admin ? fact.factoryId : 'factory-1', manufacturer_submitted_at: quoted ? at(-21) : null, payment_verified_at: fact.paymentVerified ? at(-13) : null, routing_version: 2, quoted_at: fact.quotedAt ?? (fact.released ? at(-20) : null), due_quote_by: fact.released ? null : fact.due,
        production_released_at: fact.released ? at(-12) : null, order_quantities: quantities, specifications: specsFor(fact), quote_request: { quantity: '', timeline: 'Mid January' }, delivery_address: { city: 'London', country: 'GB', firstName: 'A', lastName: 'Client', address1: '1 Test Street', postcode: 'E1' },
        selected_price_option_id: fact.released ? fact.run === 'sample' ? 'sample' : 'bulk-1' : null, manufacturer_quote: quoted ? [tier('sample', 6, 3800), tier('bulk-1', bulk, 940), tier('bulk-2', bulk + 200, 880)] : null });
    }
    return rows.get(id);
  };
  const stageOf = id => of(id).stage ?? (of(id).released ? 'quality_control' : 'preparation');
  const checklist = id => {
    const stage = stageOf(id), current = stage === 'quality_control' ? 3 : STAGES.indexOf(stage);
    if (!checks.has(id)) checks.set(id, STAGES.flatMap((name, index) => KEYS[name].map((key, order) => ({ id: id + name + key, stage: name, key, details: key === 'materials' ? { fabric: 'Cotton jersey', gsm: 240 } : {}, confirmedAt: index < current || (index === current && order === 0) ? at(-9 + index * 4) : null, confirmedBy: 'me', revision: 1 }))));
    return { id: 'list-' + id, stage, version: 1, editable: Boolean(of(id).released) && current < 3, items: checks.get(id), history: [] };
  };
  const history = id => of(id).released ? [{ id: 'h2', kind: 'manual', explanation: 'Production moved to the next stage', created_at: at(-6), details: {} }, { id: 'h1', kind: 'started', explanation: 'Production started', created_at: at(-11), details: {} }] : [];
  // Superadmin: steps that happened outside the website, and the payments card they feed.
  const direct = new Map(), stageOptions = id => {
    const order = row(id), priced = (order.price_options ?? []).filter(option => !order.production_released_at || option.id === order.selected_price_option_id);
    return { orderId: id, status: order.status, qcStatus: order.qc_status ?? null, released: Boolean(order.production_released_at), selected: order.selected_price_option_id, quoteExpired: false,
      steps: [order.status === 'customer_confirmation' && 'confirm', priced.length > 0 && !order.payment_verified_at && ['priced', 'paid', 'processing', 'shipping', 'completed'].includes(order.status) && 'payment',
        order.status === 'priced' && 'release', order.status === 'processing' && order.production_released_at && order.qc_status !== 'approved' && 'quality'].filter(Boolean),
      options: priced.map(option => ({ id: option.id, label: option.label, units: 1, cents: option.priceCents, currency: option.currency })) };
  };
  const adminRpc = {
    admin_order_stage_options: ({ p_order }) => stageOptions(p_order),
    admin_skip_order_stage: ({ p_order, p_step, p_data }) => {
      const order = row(p_order), fact = of(p_order), now = at(0);
      if (p_step === 'quality') { order.qc_status = fact.qcStatus = 'approved'; return stageOptions(p_order); }
      if (!order.production_released_at) { Object.assign(order, { status: 'processing', factory_status: 'in_production', production_released_at: now, selected_price_option_id: p_data.option }); Object.assign(fact, { status: 'processing', factoryStatus: 'in_production', released: true }); }
      if (p_step === 'payment') { Object.assign(order, { paid_amount_cents: p_data.cents, payment_verified_at: now }); fact.paymentVerified = true; direct.set(p_order, { cents: p_data.cents, currency: p_data.currency, paidAt: p_data.paidOn, method: p_data.method, reference: p_data.reference }); }
      return stageOptions(p_order);
    },
    admin_order_payments: ({ p_order }) => { const order = row(p_order), option = (order.price_options ?? []).find(item => item.id === order.selected_price_option_id), paid = direct.get(p_order);
      return { orderId: p_order, balanceDueOn: null, priceCents: option?.priceCents ?? null, priceCurrency: option?.currency ?? null, paidCents: paid?.cents ?? 0, paidCurrency: option?.currency ?? null, payments: paid ? [paid] : [], adjustments: [] }; },
  };
  const rpc = {
    ...(admin && adminRpc),
    factory_comparison_requests: ({ p_order }) => of(p_order)?.comparison ? [row(p_order)] : [],
    factory_quote_workspace: ({ p_order } = {}) => ({ today: at(0).slice(0, 10), terms: [...terms.values()].filter(term => !p_order || term.orderId === p_order), drafts: [...drafts].filter(([id]) => !p_order || id === p_order).map(([orderId, draft]) => ({ orderId, revision: draft.revision })) }),
    factory_quote_draft: ({ p_order, p_action, p_data, p_base }) => {
      if (p_action === 'save') drafts.set(p_order, { payload: p_data, base_revision: p_base, revision: (drafts.get(p_order)?.revision ?? 0) + 1, updated_at: at(0) });
      return drafts.get(p_order) ?? null;
    },
    submit_factory_quote_workspace: ({ p_order, p_tiers, p_terms }) => {
      const now = at(0), order = row(p_order);
      Object.assign(order, { manufacturer_quote: p_tiers, factory_status: 'quoted', factory_reject_reason: null, quoted_at: now });
      Object.assign(of(p_order), { factoryStatus: 'quoted', quotedAt: now, reason: null, drafting: false });
      terms.set(p_order, { orderId: p_order, factoryId: 'factory-1', at: now, validUntil: p_terms.validUntil, notes: p_terms.notes, includes: p_terms.includes });
      drafts.delete(p_order);
      return p_order;
    },
    reject_order_quotation: ({ p_order_id, p_reason }) => { Object.assign(row(p_order_id), { factory_status: 'rejected', factory_reject_reason: p_reason }); Object.assign(of(p_order_id), { factoryStatus: 'rejected' }); return 'rejected'; },
    factory_order_history_detail: ({ p_order }) => ({ order: { order_id: p_order, title: of(p_order).title, customer_code: of(p_order).client, product_reference: 'P-1', run_type: of(p_order).run, order_group: 'quotation', units: of(p_order).units, is_returning: true, prior_count: 2, last_order: at(-60), nickname: null, created_at: at(-30) }, specification: specsFor(of(p_order)), version: 1, capturedAt: at(-20), versions: [], artworkComparison: null, previousSpecification: null, previousVersion: null, timeline: [], productionNotes: [], quality: [] }),
    factory_order_detail_assets: () => [{ id: 'f1', type: 'application/pdf', role: 'techpack', extension: 'pdf' }, { id: 'f2', type: 'image/png', role: 'artwork', extension: 'png' }],
    factory_fulfilment_board: ({ p_search }) => ({ total: 1, counts: {}, orders: of(p_search) ? [{ id: p_search, stage: stageOf(p_search), tracking: null, needs_review: null, history: history(p_search) }] : [] }),
    order_communication_history: ({ p_order }) => of(p_order).client === 'C-1042' ? [{ id: 'm1', createdAt: at(-1), category: 'general', version: 1, status: 'awaiting_customer', decision: null, paid: false, canEdit: false, events: [{ id: 'e1', action: 'submit', body: 'Can the zip be black?', at: at(-2), proposal: null, files: [] }, { id: 'e2', action: 'share_reply', body: 'Yes, black zips are fine for this client.', at: at(-1), proposal: null, files: [] }] }] : [],
    production_checklist: ({ p_order, p_item, p_confirm }) => { const list = checklist(p_order), item = list.items.find(entry => entry.id === p_item); if (item) { item.confirmedAt = p_confirm ? at(0) : null; item.revision++; } return structuredClone(checklist(p_order)); },
    production_board: ({ p_order }) => { const fact = of(p_order), index = STAGES.indexOf(stageOf(p_order)); return { templateRevision: 1, orders: [{ id: p_order, name: fact.title, garment: fact.garment, quantity: 300, qcStatus: fact.qcStatus, stage: stageOf(p_order), productionStartedAt: at(-12), version: fact.progressVersion, history: history(p_order), updates: [],
      plan: { config: { timezone: 'Europe/London', startEvent: 'release', factors: [], stages: STAGES.map(id => ({ id, duration: 4, unit: 'working_days', automatic: false, starts: 'release' })) }, revision: 1, template_revision: 1, automation_paused: false, blocks: [], stage_delays: fact.delayed ? [{ id: 'd', stage: stageOf(p_order), stageStartedAt: at(-6).slice(0, 10), days: 2, reason: 'Late trims' }] : [], facts: {}, needs_review: null, legacy_delay: null, stage_started_at: at(-6).slice(0, 10), original_completion: at(6), expected_completion: fact.expected ?? at(8),
        schedule: index < 0 ? [] : STAGES.slice(index).map((id, step) => ({ stage: id, start: at(step * 4 - 4), end: at(step * 4 + 1), automatic: false, blocked: false, reason: null, ready: false })) } }] }; },
    production_action: ({ p_order, p_action }) => { if (p_action === 'advance') { const index = STAGES.indexOf(stageOf(p_order)); of(p_order).stage = STAGES[index + 1] ?? 'quality_control'; of(p_order).progressVersion++; } return { id: 'event', undoAvailable: false }; },
    update_order_production: ({ p_order, p_expected, p_delay_reason }) => { Object.assign(of(p_order), { progressAt: at(0), expected: p_expected, due: p_expected ?? of(p_order).due, delayed: Boolean(p_delay_reason), progressVersion: of(p_order).progressVersion + 1 }); return 'update'; },
    qc_report_context: ({ p_order }) => ({ ordered_lines: [{ id: 'bulk-1', label: 'Bulk', ordered: 300 }], snapshot: 'snapshot', status: of(p_order).qcStatus, manufacturer_name: 'Dhaka Works', can_submit: true, stage_available: true }),
    is_superadmin: () => admin,
    ...(admin && {
      factory_quote_workspace: ({ p_order }) => ({ today: at(0).slice(0, 10), drafts: [], terms: row(p_order)?.manufacturer_quote ? [{ orderId: p_order, factoryId: 'factory-1', factoryName: 'Dhaka Works', validUntil: at(20).slice(0, 10), notes: 'Fabric needs two weeks to arrive.', includes: ['fabric', 'labels'], at: at(-2) }] : [] }),
      admin_factory_order_share_options: () => ({ assigned: true, documents: [{ path: 'u/o/1-submitted-tech-pack.pdf', name: 'Tech pack.pdf', index: 0, pinned: false, purpose: 'quotation' }, { path: 'u/o/2-artwork-1.png', name: 'Chest logo.png', index: 1, pinned: false, purpose: null }] }),
      internal_order_work: () => [],
      order_communication_history: () => [{ id: 'm1', createdAt: at(-2), category: 'general', version: 1, status: 'pending_review', decision: null, paid: false, canEdit: false, events: [{ id: 'e1', action: 'submit', body: 'Can the zip be black?', at: at(-2), proposal: null, files: [] }] }],
    }),
  };
  const tables = {
    order_production_updates: id => of(id)?.released ? [{ id: 'u2', version: 2, stage: stageOf(id), note: 'Fabric is cut, sewing has started.', expected_completion: of(id).due, delay_reason: of(id).delayed ? 'Late trims' : '', created_at: at(-1) }, { id: 'u1', version: 1, stage: 'preparation', note: 'Materials received.', expected_completion: of(id).due, delay_reason: '', created_at: at(-8) }] : [],
    order_routing_events: id => id ? [{ id: 'r1', event_type: 'assigned', created_at: at(-25), details: {} }] : [],
    qc_inspections: id => of(id)?.qcStatus === 'pending_review' ? [{ id: 'q1', workflow_version: 2, report_version: 1, qc_status: 'pending_review', order_snapshot: 'snapshot', manufacturer_id: 'factory-1', submitted_at: at(-1), photo_ids: [], supporting_ids: [], production_summary: 'All pieces sewn and pressed.', produced_lines: [{ id: 'bulk-1', label: 'Bulk', ordered: 300, produced: 300 }], has_issues: false, manufacturer_confirmed: true }] : [],
  };
  const patch = (id, change) => {
    if (change.approvedPrices) { Object.assign(row(id), { status: 'priced', price_options: change.approvedPrices.map(price => ({ id: price.id, label: price.id, priceCents: price.cents, currency: 'GBP' })) }); Object.assign(of(id), { status: 'priced', due: at(14) }); }
    if ('tracking' in change) row(id).tracking = change.tracking;
  };
  return { row, rpc, tables, patch };
}
