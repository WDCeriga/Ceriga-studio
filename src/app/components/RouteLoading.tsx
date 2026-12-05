import { useLocation, useNavigation } from 'react-router';
import { CerigaLoader, isFlowPath, loadingLabelFor } from './CerigaLoader';

/**
 * Shows the Ceriga loader while the router fetches the next page.
 * Going into an editor or flow covers the whole screen with what is opening; other pages only cover the content.
 */
export function RouteLoading({ scope = 'content' }: { scope?: 'content' | 'screen' }) {
  const navigation = useNavigation();
  const location = useLocation();
  const target = navigation.location;
  if (navigation.state !== 'loading' || !target || target.pathname === location.pathname) return null;
  const label = loadingLabelFor(target.pathname, target.search);
  const full = scope === 'screen' || isFlowPath(target.pathname) || Boolean(label);
  return <CerigaLoader variant="overlay" className={full ? undefined : 'cl-route'} label={label} delay={full ? 0.12 : 0.25} />;
}
