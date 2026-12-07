/**
 * Turn a thrown error into words a customer can act on.
 * Messages Ceriga wrote for people pass through; technical ones (stack names, codes, network
 * internals) are replaced by the fallback, and the original goes to the console for developers.
 * See docs/ux-writing/GUIDE.md, "Errors".
 */
const TECHNICAL = /\b(TypeError|ReferenceError|SyntaxError|RangeError|undefined|null|NaN|JSON|stack|Unexpected token|ECONN\w*|CORS|Cannot read|is not a function|is not defined|status code|HTTP|Internal Server|ERR_\w+|Worker|canvas context|WebGL|abort(ed)?|timeout of \d+)\b|[{}<>=]|\w+\(\)|\b[A-Z_]{5,}\b|\b\d{3}\b/i;
const OFFLINE = /failed to fetch|networkerror|load failed|network request failed|offline/i;

export function friendlyError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : typeof error === 'string' ? error.trim() : '';
  if (message && message !== fallback) console.warn('[Ceriga]', fallback, error);
  if (!message) return fallback;
  if (OFFLINE.test(message)) return 'Ceriga couldn’t connect. Check your internet connection and try again.';
  if (message.length > 180 || TECHNICAL.test(message)) return fallback;
  return message;
}
