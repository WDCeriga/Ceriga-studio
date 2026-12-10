/**
 * PostCSS Configuration
 *
 * Tailwind CSS v4 (via @tailwindcss/vite) sets up its own PostCSS plugins; only extra plugins go here.
 *
 * ui-scale (10 Dec 2026): the Builder used to shrink itself with CSS `zoom`, which put the text cursor, touch
 * handles and the Windows cursor indicator in the wrong place in every text box. Instead:
 *   1. every px and rem length is written as `calc(<length> * var(--ui-k, 1))`;
 *   2. custom properties declared on the page root (:root, html, body, theme classes) are declared again on
 *      `.ceriga-builder-shell` with zero added specificity, so design tokens resolve with the Builder's --ui-k.
 * --ui-k is unset (1) everywhere except inside the Builder shell, where it carries the Builder size (95% on a
 * laptop, larger on big monitors, plus Smaller/Larger). The Builder is laid out natively at that size; every other
 * page renders exactly as before.
 * Left alone: 0, 1px and sub-pixel hairlines, media/container query conditions, url(), and quoted strings.
 */
const LENGTH = /(-?(?:\d+\.?\d*|\.\d+))(px|rem)\b/g;
const SHELL = '.ceriga-builder-shell';
const ROOT_SELECTOR = /^(?::root|:host|html|body)(?:[.[:][^\s>+~]*)?$/;

function scaleValue(value) {
  if (value.includes('--ui-k') || !/\d(?:px|rem)\b/.test(value)) return value;
  // Mask url(...) and quoted strings so data URIs and content text are never touched.
  const saved = [];
  const masked = value.replace(/url\([^)]*\)|"[^"]*"|'[^']*'/g, (part) => { saved.push(part); return `\u0000${saved.length - 1}\u0000`; });
  const scaled = masked.replace(LENGTH, (whole, number, unit) => {
    const size = Math.abs(Number(number));
    if (size === 0 || (unit === 'px' && size <= 1)) return whole;
    return `calc(${number}${unit} * var(--ui-k, 1))`;
  });
  return scaled.replace(/\u0000(\d+)\u0000/g, (_, index) => saved[Number(index)]);
}

const uiScale = () => ({
  postcssPlugin: 'ceriga-ui-scale',
  Declaration(declaration) {
    if (declaration.prop === '--ui-k') return;
    const next = scaleValue(declaration.value);
    if (next !== declaration.value) declaration.value = next;
  },
  OnceExit(root) {
    root.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
      const selectors = rule.selectors ?? [];
      if (!selectors.length || !selectors.every(selector => ROOT_SELECTOR.test(selector.trim()))) return;
      const tokens = rule.nodes.filter(node => node.type === 'decl' && node.prop.startsWith('--') && node.prop !== '--ui-k');
      if (!tokens.length || rule.selector.includes(SHELL)) return;
      const copy = rule.clone({ nodes: [] });
      copy.selectors = selectors.map(selector => `:where(${selector.trim()}) ${SHELL}`);
      tokens.forEach(token => copy.append(token.clone()));
      rule.after(copy);
    });
  },
});
uiScale.postcss = true;

export default { plugins: [uiScale()] };
