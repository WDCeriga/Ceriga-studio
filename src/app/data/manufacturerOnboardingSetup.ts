import type { CompleteManufacturerProfile } from './manufacturerOnboardingTypes';

/** Additional declarations supplement canonical matching fields; they never replace them. */
export type OnboardingSetup = {
  version: 2;
  section: number;
  visited: number[];
  values: Record<string, string>;
  evidence?: { path: string; name: string; section: number }[];
};
export const onboardingSections = [
  'factory', 'intake', 'fit', 'materials', 'construction', 'artwork',
  'packaging', 'capacity', 'timeline', 'dispatch', 'preferences', 'review',
] as const;
export type SetupSection = typeof onboardingSections[number];
export const setupFields: Partial<Record<SetupSection, string[][]>> = {
  intake: [['sourcing', 'development'], ['intakePolicy', 'acceptedFiles', 'missingInformation']],
  fit: [['shoulders', 'bodyLength'], ['sizeCoverage', 'gradeRules', 'sizeTables'], ['measurementPoints', 'customMeasurements', 'tolerances']],
  materials: [['blends', 'substitutions'], ['partMaterials', 'colourMatching', 'colourways'], ['materialLimits']],
  construction: [['neckCollar', 'sleeves', 'hemsCuffs', 'trims'], ['seams', 'stitching', 'washLimits'], ['methodExceptions']],
  artwork: [['placements'], ['artworkTypes', 'patterns', 'textures'], ['artworkLimits', 'proofing']],
  packaging: [['labelTypes', 'labelInputs', 'labelPlacement'], ['packagingTypes', 'packagingDesign', 'packagingMaterials', 'packOut']],
  capacity: [['splitOrders', 'pricingTerms', 'quantityOptions']],
  timeline: [['workingCalendar', 'closures'], ['timingFactors']],
  dispatch: [['qcResponsibility', 'qcEvidence', 'qcCorrections'], ['dispatchOrigin', 'handover']],
  preferences: [['responsibilities'], ['notifications', 'communication']],
};
export const allSetupFields = [...new Set(Object.values(setupFields).flat(2))];
// Old checklist consumers still expect the seven canonical milestone numbers.
export const legacySectionStarts = [0, 1, 4, 7, 8, 9, 11] as const;
/** Record a legacy milestone only after its complete validation has passed. */
export function legacyMilestoneAfterSection(section: number): number | undefined {
  return ({ 0: 0, 4: 1, 6: 2, 7: 3, 8: 4, 9: 5 } as Record<number, number>)[section];
}
export function legacyOnboardingStep(section: number) {
  let milestone = 0;
  for (let index = 0; index < legacySectionStarts.length; index++) if (legacySectionStarts[index] <= section) milestone = index;
  return milestone;
}
export function onboardingSetup(profile: Partial<CompleteManufacturerProfile>): OnboardingSetup {
  const saved = profile.onboardingSetup;
  if (saved?.version === 2) return {
    version: 2,
    section: Math.max(0, Math.min(11, Number.isInteger(saved.section) ? saved.section : 0)),
    visited: [...new Set((Array.isArray(saved.visited) ? saved.visited : []).filter(n => Number.isInteger(n) && n >= 0 && n < 12))],
    values: Object.fromEntries(Object.entries(saved.values && typeof saved.values === 'object' ? saved.values : {}).filter(([key, value]) => allSetupFields.includes(key) && typeof value === 'string')),
    ...(Array.isArray(saved.evidence) ? { evidence: saved.evidence.filter(file => file && typeof file.path === 'string' && typeof file.name === 'string' && Number.isInteger(file.section)) } : {}),
  };
  const section = profile.onboardingComplete ? 11 : legacySectionStarts[Math.max(0, Math.min(6, profile.onboardingStep ?? 0))];
  return { version: 2, section, visited: Array.from({ length: profile.onboardingComplete ? 12 : section }, (_, n) => n), values: {} };
}

/** Display flow only: retain all original section IDs in persisted drafts and links. */
export const simpleOnboardingSteps = [
  { section: 0, key: 'simpleFactory', includes: [0] },
  { section: 1, key: 'simpleProducts', includes: [1, 2, 3] },
  { section: 4, key: 'simpleCapabilities', includes: [4, 5, 6] },
  { section: 7, key: 'simpleCapacity', includes: [7, 8] },
  { section: 9, key: 'simpleShipping', includes: [9, 10] },
  { section: 11, key: 'review', includes: [11] },
] as const;
export function simpleOnboardingIndex(section: number) {
  return Math.max(0, simpleOnboardingSteps.findIndex(step => (step.includes as readonly number[]).includes(section)));
}
export function simpleOnboardingSection(section: number) {
  return simpleOnboardingSteps[simpleOnboardingIndex(section)].section;
}
export function simpleCompletedMilestones(section: number): number[] {
  return ({0:[0],1:[1],4:[2],7:[3,4],9:[5]} as Record<number,number[]>)[section] ?? [];
}
