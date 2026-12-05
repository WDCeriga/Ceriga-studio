import { useInRouterContext, useLocation } from 'react-router';
import { CerigaLoader, loadingLabelFor } from './CerigaLoader';

function RoutedLoader({ className, label }: { className?: string; label?: string }) {
  const { pathname, search } = useLocation();
  return <CerigaLoader variant="page" className={className} label={label ?? loadingLabelFor(pathname, search)} />;
}

/** Full-page loader for lazy routes, first hydration and editor start-up. */
export function PageLoadingFallback({ className, label }: { className?: string; label?: string }) {
  if (useInRouterContext()) return <RoutedLoader className={className} label={label} />;
  return <CerigaLoader variant="page" className={className} label={label ?? loadingLabelFor(window.location.pathname, window.location.search)} />;
}
