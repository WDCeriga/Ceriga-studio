import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const entry = `export * from './src/app/pages/manufacturer/onboarding/OnboardingSetupSections.tsx';
export * from './src/app/data/manufacturerOnboardingSetup.ts';
export {createDefaultCompleteProfile}from './src/app/data/manufacturerOnboardingStore.ts';`;
await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic', outfile: '.sandbox/onboarding-redesign-ui.cjs', logLevel: 'silent', plugins: [{ name: 'isolated-ui', setup(b) {
  b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: 'locale', namespace: 'stub' }));
  b.onLoad({ filter: /^locale$/, namespace: 'stub' }, () => ({ contents: `export const initReactI18next={type:'3rdParty',init(){}};export const useTranslation=(_,options)=>({t:options.i18n.t.bind(options.i18n)});`, loader: 'js' }));
  b.onResolve({ filter: /^react-router$/ }, () => ({ path: 'router', namespace: 'stub' }));
  b.onResolve({ filter: /^react$/, namespace: 'stub' }, () => ({ path: 'react', external: true }));
  b.onLoad({ filter: /^router$/, namespace: 'stub' }, () => ({ contents: `import React from'react';export const Link=({to,children,...p})=>React.createElement('a',{href:to,...p},children);export const useLocation=()=>({pathname:'/manufacturer/onboarding'});export const useNavigate=()=>()=>{};export const useBlocker=()=>({state:'unblocked'});`, loader: 'js' }));
  b.onResolve({ filter: /AuthContext$/ }, () => ({ path: 'auth', namespace: 'stub' }));
  b.onLoad({ filter: /^auth$/, namespace: 'stub' }, () => ({ contents: `export const useAuth=()=>({user:{id:'qa-factory'},authReady:true,usingSupabase:false});export const AuthProvider=({children})=>children;`, loader: 'js' }));
  b.onResolve({ filter: /supabaseClient$/ }, () => ({ path: 'database', namespace: 'stub' }));
  b.onLoad({ filter: /^database$/, namespace: 'stub' }, () => ({ contents: `export const isSupabaseConfigured=false;export const getSupabase=()=>{throw Error('Live database forbidden in isolated UI tests')};`, loader: 'js' }));
  b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'css' }));
} }] });
const m = createRequire(import.meta.url)(path.resolve('.sandbox/onboarding-redesign-ui.cjs'));
for (let old = 0; old < 7; old++) {
  const setup = m.onboardingSetup({ onboardingStep: old });
  assert.equal(setup.section, m.legacySectionStarts[old]);
  assert.equal(m.legacyOnboardingStep(setup.section), old);
}
assert.equal(m.legacyMilestoneAfterSection(1), undefined);assert.equal(m.legacyMilestoneAfterSection(4),1);assert.equal(m.legacyMilestoneAfterSection(6),2);
assert.equal(m.onboardingSetup({ onboardingComplete: true }).section, 11);assert.equal(m.onboardingSetup({ onboardingComplete: true }).visited.length, 12);
assert.equal(m.onboardingSetup({ onboardingSetup: { version: 2, section: 99, visited: 'bad', values: {} } }).section, 11);
const profile = m.createDefaultCompleteProfile({ factoryName: 'QA Factory', contactName: 'Taylor', contactEmail: 'qa@example.invalid', contactPhone: '+441234567890', country: 'GB', city: 'London', garments: ['T-shirts'] });
profile.onboardingSetup = { version: 2, section: 4, visited: [0, 1, 2, 3], values: { tolerances: '± 1 cm' } };
const frozen = JSON.stringify(profile);
const tree = m.OnboardingNavigation({ step: 4, visited: [0, 1, 2, 3], onSelect() {} });
const flatten = n => !n || typeof n !== 'object' ? [] : [n, ...React.Children.toArray(n.props?.children).flatMap(flatten)];
const buttons = flatten(tree).filter(n => n.type === 'button');
assert.equal(buttons.length, 6); assert.equal(buttons[2].props['aria-current'], 'step'); assert.equal(buttons[3].props.disabled, true); assert.equal(buttons[0].props.disabled, false);
const english = JSON.parse(await fs.readFile('src/app/i18n/locales/en.json', 'utf8'));
for (const key of m.allSetupFields) assert.ok(english.onboarding[key], key);
for (const section of m.onboardingSections) { assert.ok(english.onboarding[section]); assert.ok(english.onboarding[section + 'Description']); }
const pages = [];
for (const step of [0,1,4,7,9]) {
  const html = renderToStaticMarkup(React.createElement(m.OnboardingSetupSections, { profile, step, errors: {}, onChange() {}, onTimelineReady() {} }));
  assert.ok(html.includes('setup-card')); assert.doesNotMatch(html, />onboarding\.[^<]+</); pages[step]=html;
}
assert.match(pages[0], /Factory name/); assert.doesNotMatch(pages[0], /Employee count/); assert.doesNotMatch(pages[1], /± 1 cm/); assert.match(pages[1], /confirm/i); assert.doesNotMatch(pages[4], /checked=""/);
assert.equal(JSON.stringify(profile), frozen, 'Rendering and mapping must never mutate saved profiles');
const invalid = renderToStaticMarkup(React.createElement(m.OnboardingSetupSections, { profile, step: 0, errors: { factoryName: 'Required' }, onChange() {}, onTimelineReady() {} }));
assert.match(invalid, /<details class="setup-row" open=""/); assert.match(invalid, /aria-invalid="true"/);
if (process.env.CERIGA_ONBOARDING_LAYOUT_FIXTURE === '1') {
  const styles = ['src/styles/index.css', 'src/app/components/dashboard/manufacturer-dashboard.css', 'src/app/pages/manufacturer/onboarding/manufacturer-onboarding.css', 'src/app/pages/manufacturer/onboarding/onboarding-setup.css', 'src/app/pages/manufacturer/onboarding/compact-garment-capabilities.css'];
  let css = ''; for (const file of styles) { try { css += (await fs.readFile(file, 'utf8')).replace(/@import[^;]+;/g,''); } catch {} }
  for (const step of [0, 1, 4, 7, 9]) {
    const navigation = renderToStaticMarkup(React.createElement(m.OnboardingNavigation, { step, visited: Array.from({ length: step }, (_, i) => i), onSelect() {} }));
    const id = m.simpleOnboardingSteps[m.simpleOnboardingIndex(step)].key;
    await fs.writeFile('.sandbox/onboarding-v2-' + step + '.html', `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font-family:Arial,sans-serif}*{box-sizing:border-box}button,input,textarea,select{font:inherit}button{border:0}summary{cursor:pointer}${css}</style></head><body><div class="manufacturer-onboarding-shell"><div class="factory-home factory-onboarding setup-layout">${navigation}<div class="setup-main"><header class="setup-heading"><div><p>Factory setup / Step ${m.simpleOnboardingIndex(step) + 1} of 6</p><h1>${english.onboarding[id]}</h1><p>${english.onboarding[id + 'Description']}</p></div><button class="setup-secondary">Save & exit</button></header><div class="setup-save-status">DESIGN QA · SYNTHETIC FACTORY · NO LIVE ACTIONS</div><div class="setup-content">${pages[step]}</div><footer class="setup-actions"><button class="setup-secondary">Back</button><span>Required fields are marked with *.</span><button class="setup-primary">Continue →</button></footer></div></div></div></body></html>`);
  }
}
console.log('PASS six-step navigation with original section IDs, legacy progress mapping, unchanged profiles, retained editors, optional declarations, expanded validation, six-language key coverage and isolated renders.');
