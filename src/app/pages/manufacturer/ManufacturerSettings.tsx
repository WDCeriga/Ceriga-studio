import { Navigate, useLocation, useParams } from 'react-router';
import { FactorySettingsSection } from '../../components/manufacturer/FactorySettingsSection';
import { MatchingSettings } from '../../components/manufacturer/MatchingSettings';
import { AccountSettings, AlertSettings, BillingSettings } from '../../components/manufacturer/WorkspacePreferences';
import { factoryPageAllowed, useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { useCerigaTranslation } from '../../i18n/i18n';
import '../../components/dashboard/manufacturer-dashboard.css';
import '../../components/manufacturer/manufacturer-settings.css';

const sections = ['identity', 'setup', 'payouts', 'notifications', 'preferences', 'security'] as const;

export function ManufacturerSettings() {
  useCerigaTranslation();
  const { section } = useParams();
  const { hash } = useLocation();
  const { access } = useFactoryAccess();
  const permissions = access?.permissions ?? [];
  const requested = section ?? (hash.slice(1) || 'identity');
  const active = sections.find(id => id === requested && factoryPageAllowed('/manufacturer/settings/' + id, permissions));
  if (!active) {
    const home = permissions.includes('settings') ? 'identity' : 'preferences';
    return <Navigate to={'/manufacturer/settings/' + home} replace />;
  }

  return (
    <div className="factory-home settings-workspace">
      {active === 'identity' && <FactorySettingsSection section="identity" key={access?.factoryId} />}
      {active === 'setup' && <MatchingSettings />}
      {active === 'payouts' && <BillingSettings />}
      {active === 'notifications' && <AlertSettings />}
      {(active === 'preferences' || active === 'security') && <AccountSettings />}
    </div>
  );
}
