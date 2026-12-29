import type { CSSProperties } from 'react';
/** The colour of a stage on every factory page. */
export const stageColour = (column: string | null) => ({ '--stage': `var(--st-${column})` }) as CSSProperties;
