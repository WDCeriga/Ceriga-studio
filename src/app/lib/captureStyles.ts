/**
 * Copying a piece of the page into a picture writes out every style of every node, which is most of its cost.
 * Left out here: styles that cannot show in a still picture, and the writing-direction twins of ones already copied
 * (margin-inline-start is margin-left again). The first capture on the page decides the list for all of them.
 */
const UNSEEN = /^(-webkit-)?(animation|transition|scroll|overscroll|view-transition|timeline|view-timeline|caret|cursor|user-|touch-action|pointer-events|resize|orphans|widows|break-|page|speak|will-change|interactivity|app-region|tap-highlight|user-drag|user-modify|anchor|position-anchor|position-area|position-try|position-visibility|contain-intrinsic|field-sizing|zoom-animation|math-|ruby-|hyphenate-|initial-letter|reading-flow|dynamic-range|interpolate-size)/;
const TWIN = /^((min-|max-)?(block|inline)-size$|(margin|padding|inset|border)-(block|inline)|border-(start|end)-|overflow-(block|inline)$)/;
let list: string[] | undefined;
export function captureStyles(): string[] {
  return list ??= Array.from(getComputedStyle(document.documentElement)).filter(name => !UNSEEN.test(name) && !TWIN.test(name));
}
/** Words under a finished effect are invisible; their box is already written into the layout around them. */
export const shownInCapture = (node: Node) => !(node instanceof Element) || !node.matches('[data-editor-chrome],[data-text-effects-source][aria-hidden="true"]');
