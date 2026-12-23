/** Remembers the result of a pure SVG string step (parse, rewrite, serialise) so switching Builder pages or
 * re-mounting the garment does not parse the same drawings again. Keyed by the source markup first (its hash
 * is cached by the engine), then by the other arguments. Results are strings or plain values the callers never
 * mutate. Least recently used entries drop past the limit. */
export function cacheSvgResult<A extends [string, ...unknown[]], R>(fn: (...args: A) => R, limit = 96): (...args: A) => R {
  const cache = new Map<string, R>();
  return (...args: A) => {
    const key = args.length === 1 ? args[0] : args[0] + '\u0000' + JSON.stringify(args.slice(1));
    const hit = cache.get(key);
    if (hit !== undefined || cache.has(key)) { cache.delete(key); cache.set(key, hit as R); return hit as R; }
    const value = fn(...args);
    cache.set(key, value);
    if (cache.size > limit) cache.delete(cache.keys().next().value as string);
    return value;
  };
}
