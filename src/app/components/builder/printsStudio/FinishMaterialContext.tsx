import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { DesignElement } from '../PrintStudioEditor';
import type { TextEffect } from '../../../lib/textEffects';

/** The print method's material for the artwork drawn below. Whoever draws it clears it, so it is never applied twice. */
export const FinishMaterialContext = createContext<TextEffect | null>(null);
export function useFinishedElement(element: DesignElement): DesignElement | null {
  const material = useContext(FinishMaterialContext);
  return useMemo(() => material ? { ...element, ...(element.type === 'text' ? { textEffects: [...(element.textEffects ?? []), material] } : { shapeEffects: [...(element.shapeEffects ?? []), material] }) } : null, [element, material]);
}
export const FinishApplied = ({ children }: { children: ReactNode }) => <FinishMaterialContext.Provider value={null}>{children}</FinishMaterialContext.Provider>;
