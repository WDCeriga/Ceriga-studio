import type { UserOrder } from '../data/userOrders';

type Specs = NonNullable<UserOrder['specifications']>;
type Data = Record<string, unknown>;
const data = (value: unknown): Data => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};

/** The same specification in another main colour: every part that was in the old colour changes, contrast parts stay. */
export function recolouredSpecs(specs: Specs, colour: { hex: string; name: string }): Specs {
  const state = data(specs.builderState), before = String(specs.colours?.[0]?.hex ?? specs.color ?? '').toLowerCase();
  const parts = Object.entries(data(state.partColors)), changed = parts.filter(([, hex]) => before && String(hex).toLowerCase() === before).map(([id]) => id);
  // A colour code written for the old colour would send the factory to the wrong dye.
  const uncoded = (value: unknown) => value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key]) => !changed.some(id => key === 'colour:' + id))) : value;
  const main = { hex: colour.hex, pantone: '', name: colour.name };
  return {
    ...specs, color: colour.hex, colorName: colour.name, colours: [main, ...(specs.colours ?? []).slice(1)],
    ...(specs.materialSpecs ? { materialSpecs: uncoded(specs.materialSpecs) } : {}),
    ...(specs.builderState ? { builderState: { ...state,
      ...(Array.isArray(state.colors) ? { colors: [main, ...state.colors.slice(1)] } : {}),
      ...(state.materialSpecs ? { materialSpecs: uncoded(state.materialSpecs) } : {}),
      ...(parts.length ? { partColors: Object.fromEntries(parts.map(([id, hex]) => [id, changed.includes(id) ? colour.hex : hex])) } : {}) } } : {}),
  };
}
