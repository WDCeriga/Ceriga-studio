import { activeMesh, COLOUR_FIELD_PRESETS, type ColourField } from '../components/builder/artwork-engine/geometry/colourField';

/** A colour field kept in an effect's settings, so text, drawings and pictures can wear one too. */
export function parseField(value: unknown): ColourField {
  try {
    const field = typeof value === 'string' ? JSON.parse(value) as ColourField : undefined, ink = /^#[0-9a-f]{6}$/i;
    if (field && ink.test(field.base) && Array.isArray(field.points) && field.points.length && field.points.length <= 12 && field.points.every(point => ink.test(point.colour) && [point.x, point.y, point.size, point.softness, point.opacity].every(Number.isFinite)) && (field.as !== 'mesh' || activeMesh(field))) return field;
  } catch { /* An unreadable field shows the first look. */ }
  return COLOUR_FIELD_PRESETS[2].field;
}
