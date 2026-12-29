import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

// The support assistant quotes the same plans, packs and AI prices as Credits & usage, and none when they cannot be loaded.
let fail = false, loads = 0;
const products = [
  { code: 'creator', kind: 'plan', name: 'Creator', amountCents: 2200, currency: 'eur', credits: 350, carryMonths: 0, validMonths: 1 },
  { code: 'studio', kind: 'plan', name: 'Studio', amountCents: 5900, currency: 'eur', credits: 1000, carryMonths: 1, validMonths: 1 },
  { code: 'topup_100', kind: 'topup', name: '100 credits', amountCents: 700, currency: 'eur', credits: 100, carryMonths: 0, validMonths: 12 },
];
const prices = [{ kind: 'real_view', credits: 15 }, { kind: 'support_chat', credits: 0 }, { kind: 'assistant', credits: null }];
const mod = { exports: {} };
new Function('require', 'module', 'exports', (await transformWithEsbuild(await readFile('src/app/lib/supportPricing.ts', 'utf8'), 'supportPricing.ts', { format: 'cjs' })).code)(name => name === './billing'
  ? { formatPrice: (cents, currency) => new Intl.NumberFormat('en-GB', { style: 'currency', currency, minimumFractionDigits: 0 }).format(cents / 100), loadBillingPlan: async () => { loads++; if (fail) throw Error('offline'); return { products }; } }
  : { loadAiBilling: async () => ({ mode: 'preview', prices }) }, mod, mod.exports);
const { loadPricingKnowledge, PRICING_UNKNOWN, pricingKnowledge } = mod.exports;
fail = true; assert.equal(await loadPricingKnowledge(), PRICING_UNKNOWN); assert.match(PRICING_UNKNOWN, /Do not state any plan or credit price/); fail = false;
const text = await loadPricingKnowledge();
for (const line of ['Creator plan: €22 a month, 350 credits a month, unused credits do not carry over', 'Studio plan: €59 a month, 1000 credits a month, unused credits carry over 1 month.', 'Credit pack: 100 credits for €7, valid 12 months', 'Real view (a side): 15 credits', 'Support chat: free', 'AI is free while we test it']) assert.ok(text.includes(line), line);
assert.ok(!text.includes('Ceriga AI request'), 'an unset price is left out');
await loadPricingKnowledge(); assert.equal(loads, 2, 'a loaded price list is reused');
assert.ok(!pricingKnowledge({ products }, { mode: 'enforced', prices }).includes('free while'));
const chat = await readFile('src/app/lib/openrouterChat.ts', 'utf8');
assert.doesNotMatch(chat, /€19|€49|€99|AI messages/, 'the retired chat plans are gone'); assert.match(chat, /\[SYSTEM_PROMPT, await pricing, contextBlock\]/);
console.log('PASS support pricing: the assistant uses the customer price list, says nothing when it cannot load, and the retired chat plans are gone.');
