/**
 * The production planner shared by the factory Schedule, the superadmin Schedule and the calendar feed.
 * Pure: it turns database facts into stage dates and line loads. No imports, no clock, no text for people to read.
 *
 * Each order runs through its stages one after another. Sewing, cutting and decoration use up the capacity of a line;
 * earlier orders are booked first and later ones take what is left. Dates are estimates built from the factory's own numbers.
 */
export type Area = 'sewing' | 'cutting' | 'printing' | 'embroidery' | 'washes';
export type StageKey = 'materials' | 'cutting' | 'sewing' | 'printing' | 'embroidery' | 'washes' | 'finishing' | 'qc' | 'pack';
export type Rules = { method: 'monthly' | 'lines'; shiftHours: number; efficiency: number; bufferDays: number; overtime: number; warnOver: number; pencilQuotes: boolean; confirmedAt: string | null; askedAt: string | null };
export type Line = { id: string; area: Area; name: string; garments: string[]; machines: number | null; people: number | null; shifts: number; lead: string; dailyUnits: number | null; partnerId: string | null };
export type Minutes = { garment: string; sewing: number; finishing: number | null; lineId: string | null };
export type Partner = { id: string; name: string; service: string; days: number };
export type Closure = { id: string; start: string; end: string; reason: string; revision: number };
export type ScheduleEvent = { id: string; kind: 'delivery' | 'visit' | 'maintenance' | 'overtime' | 'pencil'; on: string; until: string | null; title: string; note: string; orderId: string | null; lineId: string | null; halfDay: boolean; details: Record<string, unknown> };
export type LogEntry = { id: string; at: string; orderId: string | null; order: string | null; kind: 'move' | 'finish' | 'delivery'; before: string | null; after: string | null; days: number | null; missesDue: boolean; reason: string; who: string };
type RawStage = { id: string; duration: number; unit: string };
export type OrderFact = {
  id: string | null; key: string; name: string | null; garment: string; units: number | null; state: 'active' | 'waiting' | 'quote'; createdOn: string; releasedOn: string | null; dueOn: string | null;
  stage: string; rework: boolean; stageOn: string | null; history: { stage: string; on: string }[]; expectedOn: string | null; stages: RawStage[] | null; problem: string | null; decoration: string[];
  lineId: string | null; startOn: string | null; finishOn: string | null; revision: number; progress: { stage: string; on: string; done: number }[];
};
export type Capacity = { rules: Rules; lines: Line[]; minutes: Minutes[]; partners: Partner[]; monthly: number; garments: string[]; workdays: number[] | null; timezone: string; revision: number };
export type FactoryFacts = Capacity & { id: string; name: string; city: string; country: string; today: string; orders: OrderFact[]; closures: Closure[]; events: ScheduleEvent[]; log: LogEntry[] };

export type PlannedStage = { key: StageKey; start: string; end: string; done: boolean; lineId: string | null; partnerId: string | null; units: number | null };
export type PlannedOrder = {
  key: string; id: string | null; fact: OrderFact; tentative: boolean; stages: PlannedStage[]; lineId: string | null; start: string | null; finish: string | null; due: string | null;
  /** Days after the due date (positive) or to spare (negative or zero). Null without a due date. */
  late: number | null; risk: 'late' | 'tight' | 'blocked' | null; estimate: boolean;
  /** The first stage that can still be moved, and when it starts now. */
  movable: { stage: StageKey; start: string } | null;
};
export type Resource = { id: string; area: Area; line: Line | null; unit: 'minutes' | 'pieces' };
export type Plan = {
  orders: PlannedOrder[]; resources: Resource[];
  /** Available and booked work for a resource between two dates. */
  load: (resource: string, from: string, to: string) => { available: number; booked: number; units: number };
  /** Pieces planned for one order on one day. */
  target: (key: string, stage: StageKey, day: string) => number;
};
export type Change = { startOn?: string | null; lineId?: string | null };
export type PlanOptions = { changes?: Record<string, Change>; overtime?: string[]; extra?: OrderFact[]; horizon?: number };

// ---------------------------------------------------------------- Dates
const DAY = 864e5;
export const toDay = (date: string) => Math.round(Date.parse(date.slice(0, 10) + 'T00:00:00Z') / DAY);
export const fromDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
export const addDays = (date: string, days: number) => fromDay(toDay(date) + days);
export const daysBetween = (from: string, to: string) => toDay(to) - toDay(from);
export const isoWeekday = (day: number) => ((day + 3) % 7 + 7) % 7 + 1;
export const weekStart = (date: string) => fromDay(toDay(date) - isoWeekday(toDay(date)) + 1);

// ---------------------------------------------------------------- Garments and decoration
export function garmentKey(value: string): string {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const same: Record<string, string> = { tshirts: 'tshirt', tees: 'tshirt', tee: 'tshirt', hoodies: 'hoodie', polos: 'polo', poloshirts: 'polo', poloshirt: 'polo', zipups: 'zipuphoodie', zipuphoodies: 'zipuphoodie', ziphoodie: 'zipuphoodie', ziphoodies: 'zipuphoodie', dress: 'dress', dresses: 'dress', scarves: 'scarf', sweatshirts: 'sweatshirt', totebags: 'totebag', totebag: 'totebag' };
  return same[key] ?? key.replace(/s$/, '');
}
/** Usual sewing minutes for one piece. Only a starting point: a factory replaces them with its own times. */
const TYPICAL: Record<string, number> = {
  tshirt: 9, longsleeve: 10, tanktop: 8, hoodie: 22, zipuphoodie: 28, sweatshirt: 18, polo: 15, shirt: 24, overshirt: 32, jogger: 18, short: 14, trouser: 26, cargopant: 32, jean: 30, skirt: 16, legging: 12,
  jacket: 45, bomber: 45, coachjacket: 45, varsityjacket: 55, workwearjacket: 50, puffer: 70, parka: 80, windbreaker: 45, fleecejacket: 38, coat: 85, gilet: 40, rainjacket: 60, outerwear: 55,
  jumper: 30, cardigan: 32, knitpolo: 30, beanie: 8, tracksuit: 40, coordset: 38, dress: 28, jumpsuit: 40, sportsbra: 14, swimshort: 14, baselayer: 12, activewear: 14, loungewear: 18, underwear: 6,
  cap: 14, buckethat: 12, headwear: 13, totebag: 7, backpack: 45, sock: 4, scarf: 6, accessorie: 8, kidswear: 10, uniform: 28,
};
export const typicalMinutes = (garment: string) => TYPICAL[garmentKey(garment)] ?? 20;
export function minutesFor(capacity: Pick<Capacity, 'minutes'>, garment: string): Minutes | undefined {
  const key = garmentKey(garment);
  return capacity.minutes.find(item => garmentKey(item.garment) === key);
}
export function decorationAreas(methods: string[]): Area[] {
  const text = methods.join(' ').toLowerCase(), areas: Area[] = [];
  if (/print|dtg|dtf|sublimat|transfer|vinyl|foil/.test(text)) areas.push('printing');
  if (/embroid|chenille|appliqu/.test(text)) areas.push('embroidery');
  if (/wash|dye|bleach|fad(e|ing)|distress/.test(text)) areas.push('washes');
  return areas;
}

// ---------------------------------------------------------------- Capacity
export const workingWeek = (facts: Pick<Capacity, 'workdays'>) => facts.workdays?.length ? facts.workdays : [1, 2, 3, 4, 5];
/** Sewing minutes a line has on a normal working day. */
export function lineMinutes(line: Pick<Line, 'machines' | 'people' | 'shifts'>, rules: Pick<Rules, 'shiftHours' | 'efficiency'>): number {
  const perShift = line.people ? line.people / line.shifts : Infinity, seats = Math.min(line.machines ?? Infinity, perShift);
  return Number.isFinite(seats) ? seats * line.shifts * rules.shiftHours * 60 * rules.efficiency / 100 : 0;
}
const daysPerMonth = (facts: Pick<Capacity, 'workdays'>) => workingWeek(facts).length * 52 / 12;
/** Pieces a month a line makes of its own garments. */
export function lineMonthly(line: Line, capacity: Capacity): number {
  const perDay = lineMinutes(line, capacity.rules), made = line.garments.length ? line.garments : capacity.garments;
  const times = made.map(name => minutesFor(capacity, name)?.sewing ?? typicalMinutes(name)), average = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 20;
  return Math.round(perDay * daysPerMonth(capacity) / average);
}

const FACTORY = 'factory';
const mapped: Record<string, StageKey[]> = { preparation: ['materials'], cutting_sewing: ['cutting', 'sewing', 'printing', 'embroidery', 'washes'], finishing: ['finishing'], quality_control: ['qc'], pack: ['pack'] };
const FLOW: StageKey[] = ['materials', 'cutting', 'sewing', 'printing', 'embroidery', 'washes', 'finishing', 'qc', 'pack'];

export function planFactory(facts: FactoryFacts, options: PlanOptions = {}): Plan {
  const today = toDay(facts.today), horizon = options.horizon ?? 540, week = workingWeek(facts), linesMode = facts.rules.method === 'lines';
  const sewing = linesMode ? facts.lines.filter(line => line.area === 'sewing' && lineMinutes(line, facts.rules) > 0) : [];
  const areaLine = (area: Area) => facts.lines.find(line => line.area === area);
  const resources: Resource[] = [
    ...(sewing.length ? sewing.map(line => ({ id: line.id, area: 'sewing' as const, line, unit: 'minutes' as const })) : [{ id: FACTORY, area: 'sewing' as const, line: null, unit: 'pieces' as const }]),
    ...facts.lines.filter(line => line.area !== 'sewing').map(line => ({ id: line.id, area: line.area, line, unit: 'pieces' as const })),
  ];
  const closures = facts.closures.map(item => [toDay(item.start), toDay(item.end)] as const);
  const overtime = new Set([...facts.events.filter(item => item.kind === 'overtime').map(item => item.on), ...(options.overtime ?? [])].map(toDay));
  const maintenance = facts.events.filter(item => item.kind === 'maintenance').map(item => ({ from: toDay(item.on), to: toDay(item.until ?? item.on), lineId: item.lineId, half: item.halfDay }));
  const closed = (day: number) => closures.some(([from, to]) => day >= from && day <= to);
  const open = (day: number) => !closed(day) && (week.includes(isoWeekday(day)) || overtime.has(day));
  const perDay = new Map(resources.map(item => [item.id, item.unit === 'minutes' ? lineMinutes(item.line!, facts.rules) : item.id === FACTORY ? facts.monthly / daysPerMonth(facts) : item.line!.dailyUnits ?? 0]));
  const available = (resource: string, day: number) => {
    if (!open(day)) return 0;
    let share = 1;
    for (const item of maintenance) if (day >= item.from && day <= item.to && (!item.lineId || item.lineId === resource)) share = Math.min(share, item.half ? 0.5 : 0);
    return (perDay.get(resource) ?? 0) * share;
  };
  type Slot = { booked: number; units: number; tentative: number };
  const used = new Map<string, Slot>(), daily = new Map<string, number>();
  const slot = (resource: string, day: number) => { const id = resource + ':' + day; let value = used.get(id); if (!value) used.set(id, value = { booked: 0, units: 0, tentative: 0 }); return value; };
  const mark = (key: string, stage: StageKey, day: number, units: number) => { const id = key + '|' + stage + '|' + day; daily.set(id, (daily.get(id) ?? 0) + units); };

  /** Work days from `start`, whichever length; returns the last day. */
  const spend = (start: number, days: number) => { let left = Math.max(1, Math.ceil(days)), day = start; for (let n = 0; n < horizon * 2; n++, day++) if (open(day) && --left <= 0) return day; return null; };
  const firstOpen = (start: number) => { for (let day = start; day < start + horizon; day++) if (open(day)) return day; return start; };
  /** Uses up free capacity from `start` onwards. With `dry` nothing is booked, so lines can be compared. */
  const book = (resource: string, start: number, amount: number, tentative: boolean, units: number, key: string, stage: StageKey, dry = false): { start: number; end: number } | null => {
    let left = amount, first: number | null = null;
    for (let day = start; day < Math.max(start, today) + horizon; day++) {
      const taken = used.get(resource + ':' + day), free = available(resource, day) - (taken ? taken.booked + taken.tentative : 0);
      if (free <= 1e-6) continue;
      const take = Math.min(free, left);
      first ??= day;
      if (!dry) { const item = slot(resource, day); if (tentative) item.tentative += take; else { item.booked += take; item.units += units * take / amount; } mark(key, stage, day, units * take / amount); }
      left -= take;
      if (left <= 1e-6) return { start: first, end: day };
    }
    return null;
  };

  const stageDays = (order: OrderFact, id: string, fallback: number) => {
    const found = (order.stages ?? []).filter(stage => stage.id === id || (id === 'cutting_sewing' && ['cutting', 'sewing'].includes(stage.id)));
    if (!found.length) return fallback;
    return found.reduce((total, stage) => total + (/hours/.test(stage.unit) ? Number(stage.duration) / 8 : stage.unit === 'calendar_days' ? Number(stage.duration) * week.length / 7 : Number(stage.duration)), 0) || fallback;
  };
  /** Pieces through a stage. A piece counted at a later stage has passed the earlier ones too. */
  const doneSoFar = (order: OrderFact, stage: StageKey) => {
    const totals = new Map<string, number>();
    for (const item of order.progress) if (FLOW.indexOf(item.stage as StageKey) >= FLOW.indexOf(stage)) totals.set(item.stage, (totals.get(item.stage) ?? 0) + item.done);
    return Math.max(0, ...totals.values());
  };

  const planOrder = (order: OrderFact): PlannedOrder => {
    const change = options.changes?.[order.key], startOn = change && 'startOn' in change ? change.startOn : order.startOn, wanted = (change && 'lineId' in change ? change.lineId : order.lineId) ?? null;
    const tentative = order.state === 'quote', active = order.state === 'active', units = order.units, areas = decorationAreas(order.decoration);
    const current: StageKey[] = active ? mapped[order.stage] ?? ['materials'] : ['materials'], currentIndex = FLOW.indexOf(current[0]);
    const pieces = units ?? 0, time = minutesFor(facts, order.garment), minutes = time?.sewing ?? typicalMinutes(order.garment);
    const stages: PlannedStage[] = [];
    const ratio = Math.max(1, stageDays(order, 'cutting_sewing', 6));
    let cursor = 0, lineId: string | null = null, failed = false, pinned = false, movable: PlannedOrder['movable'] = null;
    const groupEnd = [...current].reverse().find(stage => !['printing', 'embroidery', 'washes'].includes(stage) || areas.includes(stage as Area));
    const add = (key: StageKey, start: number, end: number, extra: Partial<PlannedStage> = {}) => { stages.push({ key, start: fromDay(start), end: fromDay(Math.max(start, end)), done: false, lineId: null, partnerId: null, units, ...extra }); cursor = Math.max(start, end) + 1; };

    // What is already behind us, from the factory's own production updates.
    if (active) {
      const steps = ['preparation', 'cutting_sewing', 'finishing', 'quality_control'], from = toDay(order.releasedOn ?? order.createdOn), at = (id: string) => order.history.find(item => item.stage === id)?.on;
      let begins = from;
      for (const id of steps.slice(0, Math.max(0, order.stage === 'pack' ? 4 : steps.indexOf(order.stage)))) {
        const after = steps.slice(steps.indexOf(id) + 1).map(at).find(Boolean) ?? order.stageOn ?? facts.today, ends = Math.max(begins, toDay(after) - 1);
        stages.push({ key: id === 'cutting_sewing' ? 'sewing' : mapped[id][0], start: fromDay(begins), end: fromDay(ends), done: true, lineId: null, partnerId: null, units });
        begins = ends + 1;
      }
    }
    cursor = active ? Math.min(today, toDay(order.stageOn ?? order.releasedOn ?? facts.today)) : today;
    const delivery = facts.events.filter(item => item.kind === 'delivery' && item.orderId && item.orderId === order.id).map(item => toDay(item.on)).sort((a, b) => b - a)[0];

    for (const stage of FLOW.slice(currentIndex)) {
      if (failed) break;
      if (['printing', 'embroidery', 'washes'].includes(stage) && !areas.includes(stage as Area)) continue;
      const ongoing = active && current.includes(stage), counted = active ? doneSoFar(order, stage) : 0, remaining = Math.max(0, pieces - counted);
      if (ongoing && pieces && !remaining) {
        const last = Math.max(...order.progress.map(item => toDay(item.on))), end = Math.min(today, Math.max(cursor, last));
        stages.push({ key: stage, start: fromDay(cursor), end: fromDay(end), done: true, lineId: null, partnerId: null, units }); cursor = end + 1; continue;
      }
      let start = cursor;
      // Steps in one stage overlap: pieces already counted here mean this step started, even while the step before it goes on.
      const began = ongoing && counted > 0 ? Math.min(cursor, ...order.progress.filter(item => FLOW.indexOf(item.stage as StageKey) >= FLOW.indexOf(stage)).map(item => toDay(item.on))) : null;
      const before = cursor - 1;
      let early = false;
      // The factory can move everything after the step it is working on now.
      if (!pinned && (!active || stage !== current[0])) { 
        pinned = true; movable = { stage, start: '' };
        const asked = startOn ? toDay(startOn) : null, previous = stages[stages.length - 1];
        if (asked !== null && active && asked >= today && asked < start) {
          // The factory brings the next step forward. Materials then have to be ready by that day; any other step carries on alongside.
          start = asked; early = true;
          if (previous?.key === 'materials' && !previous.done) { previous.end = fromDay(Math.max(toDay(previous.start), asked - 1)); early = false; }
        } else if (asked !== null) start = Math.max(start, asked);
      }
      // Once pieces are counted, only what is left is planned, from today onwards.
      if (began !== null) start = today;
      if (!ongoing || stage !== current[0]) start = firstOpen(start);
      const fix = (end: number | null, extra: Partial<PlannedStage> = {}) => {
        if (end === null) { failed = true; return; }
        // The step an order is in now cannot have ended in the past.
        if (early) end = Math.max(end, before);
        add(stage, began ?? start, began !== null ? Math.max(end, before, stage === groupEnd ? today : end) : ongoing && stage === groupEnd ? Math.max(end, today) : end, extra);
        if (movable?.stage === stage) movable.start = stages[stages.length - 1].start;
      };
      if (stage === 'materials') { const end = spend(start, stageDays(order, 'preparation', 2)); fix(end === null ? null : Math.max(end, delivery ?? end)); }
      else if (stage === 'cutting') {
        const line = areaLine('cutting');
        if (line?.dailyUnits && remaining) { const done = book(line.id, start, remaining, tentative, remaining, order.key, stage); if (done && (!ongoing || stage !== current[0])) start = done.start; fix(done?.end ?? null, { lineId: line.id }); }
        else fix(spend(start, ratio * 0.25));
      } else if (stage === 'sewing') {
        if (!remaining || (!sewing.length && !perDay.get(FACTORY))) { fix(spend(start, ratio * 0.75)); continue; }
        const key = garmentKey(order.garment), able = sewing.filter(line => !line.garments.length || line.garments.some(name => garmentKey(name) === key));
        const chosen = sewing.find(line => line.id === wanted) ?? sewing.find(line => line.id === time?.lineId);
        const choices = !sewing.length ? [FACTORY] : (chosen ? [chosen] : able.length ? able : sewing).map(line => line.id), amount = sewing.length ? remaining * minutes : remaining;
        const best = choices.map(id => ({ id, end: book(id, start, amount, tentative, remaining, order.key, stage, true)?.end ?? Infinity })).sort((a, b) => a.end - b.end)[0];
        const done = best.end === Infinity ? null : book(best.id, start, amount, tentative, remaining, order.key, stage);
        lineId = best.id === FACTORY ? null : best.id;
        if (done && (!ongoing || stage !== current[0])) start = done.start;
        fix(done?.end ?? null, { lineId });
      } else if (stage === 'printing' || stage === 'embroidery' || stage === 'washes') {
        const line = areaLine(stage), partner = facts.partners.find(item => item.id === line?.partnerId) ?? (line ? undefined : facts.partners.find(item => item.service === stage));
        if (partner) fix(firstOpen(start + partner.days) - 1, { partnerId: partner.id, lineId: line?.id ?? null });
        else if (line?.dailyUnits && remaining) { const done = book(line.id, start, remaining, tentative, remaining, order.key, stage); if (done) start = done.start; fix(done?.end ?? null, { lineId: line.id }); }
        else fix(spend(start, Math.max(1, Math.ceil(pieces / 600))));
      } else if (stage === 'finishing') {
        const line = sewing.find(item => item.id === lineId), perDayMinutes = line ? lineMinutes(line, facts.rules) : 0;
        fix(spend(start, time?.finishing && perDayMinutes ? pieces * time.finishing / perDayMinutes : stageDays(order, 'finishing', 2)));
      } else if (stage === 'qc') fix(spend(start, Math.max(1, Math.ceil(pieces / 400))));
      else fix(spend(start, 1));
      const last = stages[stages.length - 1];
      if (stage === 'finishing' && order.expectedOn && last && toDay(order.expectedOn) > toDay(last.end)) { last.end = order.expectedOn; cursor = toDay(order.expectedOn) + 1; }
    }
    const last = stages[stages.length - 1];
    if (!failed && last && order.finishOn && toDay(order.finishOn) > toDay(last.end)) last.end = order.finishOn;
    const finish = failed || !last ? null : last.end, late = finish && order.dueOn ? daysBetween(order.dueOn, finish) : null;
    // Days to spare suit the length of the job: a two-week sample cannot keep as many free as a two-month run.
    const spare = order.dueOn ? Math.min(facts.rules.bufferDays, Math.max(1, Math.floor((toDay(order.dueOn) - toDay(order.releasedOn ?? order.createdOn)) * .15))) : 0;
    const risk = order.state !== 'active' ? null : late !== null && late > 0 ? 'late' : order.problem || order.rework || failed ? 'blocked' : late !== null && -late < spare ? 'tight' : null;
    return { key: order.key, id: order.id, fact: order, tentative, stages, lineId, start: stages[0]?.start ?? null, finish, due: order.dueOn, late, risk, estimate: !linesMode || !sewing.length || units === null, movable: failed || !movable?.start ? null : movable };
  };

  const pencils: OrderFact[] = facts.events.filter(item => item.kind === 'pencil').map(item => virtualOrder({
    key: 'pencil:' + item.id, name: item.title, garment: String(item.details.garment ?? ''), units: Number(item.details.units) || null, startOn: item.on, lineId: item.lineId,
    decoration: Array.isArray(item.details.decoration) ? item.details.decoration.map(String) : [], today: facts.today, state: 'quote',
  }));
  const shown = [...facts.orders, ...(options.extra ?? []), ...pencils].filter(order => order.state !== 'quote' || facts.rules.pencilQuotes);
  const rank = (order: OrderFact) => {
    const change = options.changes?.[order.key], pin = change && 'startOn' in change ? change.startOn : order.startOn;
    const running = order.state === 'active' && !['preparation', ''].includes(order.stage);
    return [order.state === 'quote' ? 3 : options.extra?.includes(order) ? 2 : running ? 0 : 1, toDay(pin ?? order.releasedOn ?? order.createdOn)] as const;
  };
  const planned = [...shown].sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || a.key.localeCompare(b.key); }).map(planOrder);
  return {
    orders: planned, resources,
    load: (resource, from, to) => {
      const total = { available: 0, booked: 0, units: 0 };
      for (let day = toDay(from); day <= toDay(to); day++) { total.available += available(resource, day); const item = used.get(resource + ':' + day); if (item) { total.booked += item.booked; total.units += item.units; } }
      return total;
    },
    target: (key, stage, day) => Math.round(daily.get(key + '|' + stage + '|' + toDay(day)) ?? 0),
  };
}

/** An order that does not exist yet: "Can I fit an order?", "Find room" and pencilled work. */
export function virtualOrder(input: { key?: string; name?: string; garment: string; units: number | null; decoration?: string[]; startOn?: string | null; lineId?: string | null; dueOn?: string | null; today: string; state?: OrderFact['state'] }): OrderFact {
  return {
    id: null, key: input.key ?? 'new', name: input.name ?? null, garment: input.garment, units: input.units, state: input.state ?? 'waiting', createdOn: input.today, releasedOn: null, dueOn: input.dueOn ?? null, stage: 'preparation', rework: false,
    stageOn: null, history: [], expectedOn: null, stages: null, problem: null, decoration: input.decoration ?? [], lineId: input.lineId ?? null, startOn: input.startOn ?? null, finishOn: null, revision: 0, progress: [],
  };
}

/** Booked share of a resource for one week, or null when it is closed all week. */
export function weekLoad(plan: Plan, resource: string, monday: string): number | null {
  const { available, booked } = plan.load(resource, monday, addDays(monday, 6));
  return available > 0 ? Math.round(booked / available * 100) : null;
}
/** All sewing together: how full the factory is. */
export function factoryLoad(plan: Plan, from: string, to: string): number | null {
  const all = plan.resources.filter(item => item.area === 'sewing').map(item => plan.load(item.id, from, to)), available = all.reduce((n, item) => n + item.available, 0);
  return available > 0 ? Math.round(all.reduce((n, item) => n + item.booked, 0) / available * 100) : null;
}
/** Pieces already booked and what the factory could make, for a period. Per-line capacity is counted in the average garment it makes. */
export function unitsBetween(facts: FactoryFacts, plan: Plan, from: string, to: string) {
  let booked = 0, possible = 0;
  for (const item of plan.resources.filter(resource => resource.area === 'sewing')) {
    const load = plan.load(item.id, from, to); booked += load.units;
    if (item.unit === 'pieces') possible += load.available;
    else { const made = item.line!.garments.length ? item.line!.garments : facts.garments, times = made.map(name => minutesFor(facts, name)?.sewing ?? typicalMinutes(name)); possible += load.available / (times.length ? times.reduce((a, b) => a + b, 0) / times.length : 20); }
  }
  return { booked: Math.round(booked), possible: Math.round(possible) };
}

export type Fix = { kind: 'overtime'; day: string; finish: string; saves: number } | { kind: 'move'; order: string; startOn: string; days: number; finish: string; saves: number };
/** Real ways to win time for a late order. Each one is checked by planning the whole factory again. */
export function fixesFor(facts: FactoryFacts, plan: Plan, key: string): Fix[] {
  const late = plan.orders.find(item => item.key === key), fixes: Fix[] = [];
  if (!late?.finish || !late.late || late.late <= 0) return fixes;
  const finishWith = (next: Plan) => next.orders.find(item => item.key === key)?.finish ?? null, week = workingWeek(facts);
  for (let day = toDay(facts.today) + 1, tried = 0; day < toDay(late.finish) && tried < 3; day++) {
    const date = fromDay(day);
    if (isoWeekday(day) !== 6 || week.includes(6) || facts.closures.some(item => date >= item.start && date <= item.end) || facts.events.some(item => item.kind === 'overtime' && item.on === date)) continue;
    if (facts.events.filter(item => item.kind === 'overtime' && item.on.slice(0, 7) === date.slice(0, 7)).length >= facts.rules.overtime) continue;
    tried++;
    const finish = finishWith(planFactory(facts, { overtime: [date] }));
    if (finish && finish < late.finish) { fixes.push({ kind: 'overtime', day: date, finish, saves: daysBetween(finish, late.finish) }); break; }
  }
  const others = plan.orders.filter(item => item.id && item.key !== key && !item.tentative && item.late !== null && item.late < 0 && item.movable && !['cutting_sewing', 'finishing', 'quality_control', 'pack'].includes(item.fact.stage)).slice(0, 6);
  for (const other of others) {
    const days = Math.min(-other.late!, late.late + 3), startOn = addDays(other.movable!.start > facts.today ? other.movable!.start : facts.today, days);
    const next = planFactory(facts, { changes: { [other.key]: { startOn } } }), finish = finishWith(next), moved = next.orders.find(item => item.key === other.key);
    if (finish && finish < late.finish && moved && (moved.late ?? 1) <= 0) { fixes.push({ kind: 'move', order: other.key, startOn, days, finish, saves: daysBetween(finish, late.finish) }); break; }
  }
  return fixes;
}

/** Ship dates, deliveries, visits and closures as calendar entries. `end` is the last day. */
export function calendarEntries(facts: FactoryFacts, plan = planFactory(facts)) {
  const label = (order: PlannedOrder) => order.fact.name || 'Order';
  return [
    ...plan.orders.filter(order => !order.tentative && order.finish).map(order => ({ uid: 'ship-' + order.key, start: order.finish!, end: order.finish!, title: 'Ships: ' + label(order), note: order.due ? 'Due ' + order.due : '' })),
    ...facts.events.filter(item => item.kind !== 'pencil').map(item => ({ uid: 'event-' + item.id, start: item.on, end: item.until ?? item.on, title: (item.kind === 'delivery' ? 'Delivery: ' : item.kind === 'visit' ? 'Visit: ' : item.kind === 'overtime' ? 'Overtime: ' : 'Maintenance: ') + item.title, note: item.note })),
    ...facts.closures.map(item => ({ uid: 'closed-' + item.id, start: item.start, end: item.end, title: 'Closed' + (item.reason ? ': ' + item.reason : ''), note: '' })),
  ].sort((a, b) => a.start.localeCompare(b.start));
}
export function toIcs(name: string, entries: ReturnType<typeof calendarEntries>, stamp: string): string {
  const clean = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, match => '\\' + match), compact = (date: string) => date.replaceAll('-', '');
  // Calendar files wrap at 75 bytes; 24 characters is under that in every script.
  const fold = (line: string) => { const chars = [...line], parts: string[] = []; for (let i = 0; i < chars.length; i += 24) parts.push(chars.slice(i, i + 24).join('')); return parts.join('\r\n '); };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ceriga//Factory schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + clean(name), 'REFRESH-INTERVAL;VALUE=DURATION:PT4H',
    ...entries.flatMap(item => ['BEGIN:VEVENT', 'UID:' + item.uid + '@ceriga.co', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + compact(item.start), 'DTEND;VALUE=DATE:' + compact(addDays(item.end, 1)), 'SUMMARY:' + clean(item.title), ...(item.note ? ['DESCRIPTION:' + clean(item.note)] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT']),
    'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
