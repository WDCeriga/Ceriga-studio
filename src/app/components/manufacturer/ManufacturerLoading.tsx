import { useCerigaTranslation } from '../../i18n/i18n';
import './manufacturer-loading.css';

/** Initial reads only: background refreshes keep the current workspace visible. */
export function ManufacturerLoading() {
  const { t } = useCerigaTranslation();
  return <section className="manufacturer-loading" role="status" aria-live="polite" aria-busy="true">
    <span className="manufacturer-loading-mark" aria-hidden="true" />
    <span className="manufacturer-loading-brand">{t('manufacturerLoading.brand')} <span>{t('manufacturerLoading.workspace')}</span></span>
    <span className="manufacturer-loading-label">{t('common.loading')}</span>
  </section>;
}
