import { explainAiLimit, isAiLimitMessage } from './aiLimits';

/**
 * Turn a thrown error into words a customer can act on.
 * Messages Ceriga wrote for people pass through; technical ones (stack names, codes, network
 * internals) are replaced by the fallback, and the original goes to the console for developers.
 * See docs/ux-writing/GUIDE.md, "Errors".
 */
const TECHNICAL = /\b(TypeError|ReferenceError|SyntaxError|RangeError|undefined|null|NaN|JSON|stack|Unexpected token|ECONN\w*|CORS|Cannot read|is not a function|is not defined|status code|HTTP|Internal Server|ERR_\w+|Worker|canvas context|WebGL|abort(ed)?|timeout of \d+|violates|constraint|duplicate key|relation|row-level|schema cache|JWT|Postgres\w*|OpenAI|Potrace|raster\w*|fidelity|IoU|exited \d+)\b|[{}<>=]|\w+\(\)|\b\d{3}\b/i;
/** Code constants such as PGRST_ERROR. Case matters here: ignoring it hid every message with an ordinary word in it. */
const CONSTANT = /\b[A-Z]+_[A-Z_]+\b/;
const STALE = /dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk [\w-]+ failed/i;
const OFFLINE = /failed to fetch|networkerror|load failed|network request failed|offline/i;

export function friendlyError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : typeof error === 'string' ? error.trim() : '';
  if (message && message !== fallback) console.warn('[Ceriga]', fallback, error);
  if (!message) return fallback;
  // A new version was deployed while this tab was open: its old files are gone. Not a connection problem.
  if (STALE.test(message)) return 'Ceriga has just been updated. Reload the page and try again.';
  if (OFFLINE.test(message)) return 'Ceriga couldn’t connect. Check your internet connection and try again.';
  if (/auth session missing|jwt expired|refresh token/i.test(message)) return 'You’ve been signed out. Sign in again to carry on.';
  // The account's daily allowance for one AI tool is used up: say so, not that the picture was unreadable.
  if (/daily limit reached/i.test(message)) return 'You’ve used today’s allowance for this Ceriga AI tool. It resets tomorrow.';
  if (isAiLimitMessage(message)) return explainAiLimit(message);
  // Ceriga's own check turned the drawing down: that is never the picture's fault.
  if (/failed source fidelity review|fidelity review (did not|returned)/i.test(message)) return 'Ceriga AI’s drawing didn’t come out right. Nothing is wrong with your picture. Try again.';
  // The AI provider refused or failed the request before it looked at the picture: never blame the picture for that.
  const provider = message.match(/failed \([^)]*HTTP (\d{3})\)/i)?.[1];
  if (provider === '401' || provider === '403') return 'Ceriga AI isn’t connected right now, so it couldn’t start. Nothing is wrong with your picture. Please tell Ceriga.';
  if (provider === '429' || provider?.startsWith('5')) return 'Ceriga AI is busy right now. Nothing is wrong with your picture. Try again in a few minutes.';
  if (message.length > 180 || TECHNICAL.test(message) || CONSTANT.test(message)) return fallback;
  return message;
}
