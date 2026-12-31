/**
 * How the open design reaches the model. The state at the start of a request is sent once, ahead of the conversation, where the
 * AI service can reuse it between steps at a fraction of the price. Each step then only adds what changed since.
 */
type Json = Record<string, unknown>;
const record = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const rows = (value: unknown): value is (Json & { id: string })[] => Array.isArray(value) && value.length > 0 && value.every(item => record(item) && typeof item.id === 'string') && new Set(value.map(item => item.id)).size === value.length;
/** Long lists of what exists, sent only for the page in view. Leaving them out later does not mean they stopped being available. */
const CATALOGUES = new Set(['shapes', 'patterns', 'image_filters', 'library']);
/** Short facts first, so a very large design can never push them past the limit. */
const FIRST = ['page', 'selected', 'attachments_available', 'brand_kit', 'idea_memory'];

/** The AI service accepts a tool result as up to three parts of this size. */
const PART = 30_000;
function firstThingsFirst(value: unknown): Json {
  const state = record(value) ? value : {};
  return Object.fromEntries([...FIRST.filter(key => key in state), ...Object.keys(state).filter(key => !FIRST.includes(key))].map(key => [key, state[key]]));
}

/** What is different now, in the same shape as the state. Undefined when nothing is. */
export function stateChanges(before: unknown, now: unknown): unknown {
  if (same(before, now)) return undefined;
  if (record(before) && record(now)) {
    const changed: Json = {}, gone = Object.keys(before).filter(key => before[key] !== undefined && now[key] === undefined && !CATALOGUES.has(key));
    for (const key of Object.keys(now)) { const change = stateChanges(before[key], now[key]); if (change !== undefined) changed[key] = change; }
    if (gone.length) changed.no_longer_set = gone;
    return Object.keys(changed).length ? changed : undefined;
  }
  if (rows(before) && rows(now)) {
    const old = new Map(before.map(item => [item.id, item])), left = new Set(now.map(item => item.id));
    const edited = now.filter(item => !same(old.get(item.id), item)), removed = before.filter(item => !left.has(item.id)).map(item => item.id);
    const kept = before.filter(item => left.has(item.id)).map(item => item.id), order = now.map(item => item.id);
    return { new_or_edited: edited, ...(removed.length ? { removed_ids: removed } : {}), ...(same(kept, order.slice(0, kept.length)) ? {} : { order_now: order }) };
  }
  return now === undefined ? undefined : now;
}

/**
 * One step of a request. The starting state goes in as a finished get_design_state call: it is information about the design, not
 * something the customer said. It is identical in every step of the request, which is what makes it reusable.
 */
export function liveState(started: unknown) {
  const text = JSON.stringify(firstThingsFirst(started)), cut = text.length > PART * 3 - 200, parts: string[] = [];
  for (let at = 0; at < Math.min(text.length, PART * 3 - 200); at += PART) parts.push(text.slice(at, Math.min(at + PART, PART * 3 - 200)));
  if (cut) parts[parts.length - 1] += '\n[The rest did not fit. Read it with get_design_state.]';
  const opening = [
    { type: 'function_call', call_id: 'state_at_start', name: 'get_design_state', arguments: '{"detail":"summary"}' },
    { type: 'function_call_output', call_id: 'state_at_start', output: parts.map(part => ({ type: 'input_text', text: part })) },
  ];
  return (now: unknown, conversation: unknown[]) => {
    const changes = stateChanges(started, now);
    return {
      input: [...opening, ...conversation],
      context: changes === undefined ? { note: 'Exactly as in the first get_design_state result above.' } : {
        note: 'The first get_design_state result above, except for these changes, which win. In a list, new_or_edited replaces or adds the items with those ids and removed_ids are gone. Everything not mentioned is unchanged.',
        changes: firstThingsFirst(changes),
      },
    };
  };
}
