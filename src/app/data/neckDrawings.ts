const drawings = import.meta.glob('../../assets/tshirt-necks/*.svg', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

/** The drawing itself, as text: the garment is built from its paths, so an address is not enough. Each one is its own file. */
export function readNeckDrawing(name: string): Promise<string> {
  const load = drawings[`../../assets/tshirt-necks/${name}.svg`];
  return load ? load() : Promise.reject(new Error(`Neck drawing "${name}" is missing.`));
}
