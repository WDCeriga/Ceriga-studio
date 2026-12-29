import { translateInterface, type TranslationKey } from '../../../i18n/i18n';
/** Wording of the factory's visual pages. Keys live in the `floor` section of every language file. */
export const floorText = (key: string, values?: Record<string, unknown>) => translateInterface(('floor.' + key) as TranslationKey, values);
