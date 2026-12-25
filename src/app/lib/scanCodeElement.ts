import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { fitPenPath } from './artworkPathOperations';
import { codePath, eanDigits, QR_MOST, type ScanCode } from './scanCodes';

/** Smallest sizes phones and shop scanners read reliably, in millimetres. */
export const CODE_LEAST = { qr: 15, barcode: 30 } as const;
export function codeProblem(code: ScanCode): string | null {
  const value = code.value.trim();
  if (!value) return code.kind === 'qr' ? 'Add a link or some words.' : 'Add the product number.';
  if (code.kind === 'barcode') return eanDigits(value) ? null : 'Use the 12 or 13 numbers from your product code.';
  return new TextEncoder().encode(value).length > QR_MOST ? 'That is too long. Use a shorter link.' : null;
}
/** The shape for a code, filling the given frame. */
function drawn(code: ScanCode, width: number, height: number): Partial<DesignElement> {
  const path = codePath({ ...code, value: code.value.trim() }), size = (nodes: typeof path.nodes) => nodes.map(node => ({ ...node, x: node.x / 100 * width, y: node.y / 100 * height }));
  return { shapePath: fitPenPath({ ...path, nodes: size(path.nodes), subpaths: path.subpaths?.map(part => ({ ...part, nodes: size(part.nodes) })) }).shapePath };
}
export function changeCode(element: DesignElement, code: ScanCode): Partial<DesignElement> { return { scanCode: { ...code, value: code.value.trim() }, ...drawn(code, element.width, element.height) }; }
export function newCode(code: ScanCode, area: { width: number; height: number }, unitsPerCm: number, side: 'front' | 'back'): DesignElement {
  const ratio = code.kind === 'qr' ? 1 : .6, width = Math.min((code.kind === 'qr' ? 3 : 3.8) * unitsPerCm, area.width * .8, area.height * .8 / ratio), height = width * ratio;
  return { id: crypto.randomUUID(), type: 'shape', content: 'custom-path', x: area.width / 2, y: area.height / 2, width, height, rotation: 0, side, layerName: code.kind === 'qr' ? 'QR code' : 'Barcode', color: '#111111', shapeGeometry: 'bounds', shapeFilled: true, shapeFillColor: '#111111', borderWidth: 0, aspectLocked: true, scanCode: { ...code, value: code.value.trim() }, ...drawn(code, width, height) };
}
