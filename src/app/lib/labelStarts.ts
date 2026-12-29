import { createGarmentLabel, labelBlocks, normalizeLabel, type GarmentLabel, type LabelCategory } from '../data/garmentLabels';
import { applyLabelDesign } from './surfaceDesigns';

/** The small folded label that only carries the size. */
export const asSizeLabel = (label: GarmentLabel): GarmentLabel => normalizeLabel({ ...label, name: 'Size label', widthMm: 15, heightMm: 15, fold: 'centre', blocks: labelBlocks(label).map(block => ({ ...block, enabled: block.key === 'size', fontSizeMm: 4 })) });

/** Plain, ready-to-edit look of every kind of label. */
export const firstDesign = (category: LabelCategory, sizeOnly = false) => sizeOnly ? 'size-plain' : category === 'hand' ? 'hang-classic' : category === 'tag' ? 'tag-plain' : category === 'care' ? 'care-plain' : 'classic';

const STARTS: { name: string; category: LabelCategory; sizeOnly?: boolean; design: string }[] = [
  { name: 'Main label', category: 'neck', design: 'tipped' },
  { name: 'Size label', category: 'neck', sizeOnly: true, design: 'size-dark' },
  { name: 'Sleeve / hem tag', category: 'tag', design: 'tag-stripe' },
  { name: 'Hangtag', category: 'hand', design: 'hang-arch' },
  { name: 'Care label', category: 'care', design: 'care-header' },
];
/** Finished examples to start from. What is picked is exactly what is added, and all of it stays editable. */
export const labelStarts = () => STARTS.map(start => {
  const blank = createGarmentLabel(start.category);
  return { name: start.name, label: applyLabelDesign(start.sizeOnly ? asSizeLabel(blank) : blank, start.design, false) };
});
