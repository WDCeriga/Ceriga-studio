const shim = new URL('./classic-jsx-vite.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier === 'vite' && context.parentURL && /\/scripts\/test-[^/]+\.mjs/.test(context.parentURL)) return { url: shim, shortCircuit: true };
  return next(specifier, context);
}
