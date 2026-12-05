import type { ProjectListItem } from './projectsDb';

/** The Builder's seven sections, as its header shows them ("Step 1 of 7"). */
export const SECTIONS = ['Fit & Measurements', 'Materials & Colour', 'Construction', 'Artwork & Graphics', 'Labels & Branding', 'Packaging', 'Order & quantities'] as const;

/** Saved step ids (see builderSteps) grouped into those sections. */
const SECTION_OF_STEP: Record<number, number> = { 1: 0, 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 7: 2, 8: 2, 14: 2, 9: 3, 10: 4, 11: 5, 12: 6, 13: 6 };

/** Where a project is in the Builder: its section and number, from its saved step. */
export function builderSection(project: Pick<ProjectListItem, 'current_step'> & { flow_type?: ProjectListItem['flow_type']; product_id?: string }) {
  if (project.flow_type === 'packaging' || project.product_id === 'labels') return null;
  const i = SECTION_OF_STEP[project.current_step];
  return i == null ? null : { title: SECTIONS[i]!, n: i + 1 };
}

/** The project's main colour, when its saved state has one. */
export function projectColour(project: Pick<ProjectListItem, 'state'>): string | null {
  const colors = (project.state as { colors?: Array<{ hex?: string }> } | null)?.colors;
  return colors?.[0]?.hex ?? null;
}
