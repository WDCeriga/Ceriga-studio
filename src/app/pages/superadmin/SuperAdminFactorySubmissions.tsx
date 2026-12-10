import { translateInterface as cerigaTranslate, useCerigaTranslation } from '../../i18n/i18n';
import { useState } from 'react';
import { Link } from 'react-router';
import { FactoryReviewQueue } from './FactoryReviewQueue';
import './superadmin-manufacturers.css';

/** Figma Manufacturer-6: "Review submissions" as its own page under Manufacturers. */
export function SuperAdminFactorySubmissions() {
  useCerigaTranslation();
  const [reload, setReload] = useState(0);
  return <div className="sa-page admin-manufacturers">
    <p className="sa-crumb"><Link to="/superadmin/manufacturers">← {cerigaTranslate('nav.manufacturers')}</Link><span aria-hidden="true"> / </span>{cerigaTranslate('adminFactories.onboarding')}</p>
    <header className="sa-page-head">
      <div><h1>{cerigaTranslate('interface.text_b3d295665a9e9275')}</h1></div>
      <div className="sa-page-actions"><button type="button" className="sa-btn sa-btn-outline" onClick={() => setReload(value => value + 1)}>{cerigaTranslate('adminFactories.refresh')}</button></div>
    </header>
    <FactoryReviewQueue reload={reload} />
  </div>;
}
