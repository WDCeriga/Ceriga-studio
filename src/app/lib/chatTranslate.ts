import { useEffect, useState } from 'react';

/** On-device message translation through the browser's built-in Translator (no outside service, nothing leaves the computer).
 *  Browsers without it show messages exactly as written. */
type TranslatorApi = {
  availability?: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
  create: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<{ translate: (text: string) => Promise<string> }>;
};
const api = (): TranslatorApi | null => {
  const candidate = (globalThis as { Translator?: TranslatorApi }).Translator;
  return candidate && typeof candidate.create === 'function' ? candidate : null;
};
/** "zh-CN" → "zh", "pt-BR" → "pt". */
export const baseLanguage = (code?: string | null) => (code || 'en').toLowerCase().split(/[-_]/)[0] || 'en';
export const translationAvailable = () => api() !== null;
export function languageName(code: string | null | undefined, inLocale: string) {
  try { return new Intl.DisplayNames([inLocale], { type: 'language' }).of(baseLanguage(code)) || baseLanguage(code).toUpperCase(); }
  catch { return baseLanguage(code).toUpperCase(); }
}

const translators = new Map<string, Promise<{ translate: (text: string) => Promise<string> } | null>>();
const results = new Map<string, Promise<string | null>>();
function translator(from: string, to: string) {
  const key = from + '>' + to;
  if (!translators.has(key)) translators.set(key, (async () => {
    const T = api(); if (!T) return null;
    try {
      const state = T.availability ? await T.availability({ sourceLanguage: from, targetLanguage: to }) : 'available';
      if (state === 'unavailable' || state === 'no') return null;
      return await T.create({ sourceLanguage: from, targetLanguage: to });
    } catch { return null; }
  })());
  return translators.get(key)!;
}
export async function translateText(text: string, from?: string | null, to?: string | null): Promise<string | null> {
  const source = baseLanguage(from), target = baseLanguage(to);
  if (!text.trim() || source === target) return null;
  const key = source + '>' + target + ':' + text;
  if (!results.has(key)) results.set(key, (async () => {
    const t = await translator(source, target); if (!t) return null;
    try { const out = await t.translate(text); return out && out.trim() !== text.trim() ? out : null; } catch { return null; }
  })());
  return results.get(key)!;
}
/** The text to show for a message: translated into the reader's language when possible. */
export function useTranslated(text: string, from: string | null | undefined, to: string, enabled: boolean) {
  const [translated, setTranslated] = useState<string | null>(null);
  useEffect(() => {
    let live = true; setTranslated(null);
    if (enabled && text.trim() && baseLanguage(from) !== baseLanguage(to)) void translateText(text, from, to).then(value => { if (live) setTranslated(value); });
    return () => { live = false; };
  }, [text, from, to, enabled]);
  return translated;
}
