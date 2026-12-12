import { useEffect, useState } from 'react';
import { PortalLiveChat } from './PortalLiveChat';

type AppDataRouter = typeof import('../routes').router;

/** Full-page chat already covers this route — avoid stacking two UIs. */
const HIDE_ON = new Set(['/support']);

/**
 * Renders the support footer and chat sheet on every app route.
 * Lives beside RouterProvider and subscribes to the data router for path changes.
 */
export function GlobalLiveChatHost({ router }: { router: AppDataRouter }) {
  const [pathname, setPathname] = useState(() => router.state.location.pathname);

  useEffect(() => {
    return router.subscribe((state) => {
      setPathname(state.location.pathname);
    });
  }, [router]);

  if (HIDE_ON.has(pathname)) return null;
  // The customer app has its own chat in the sidebar; the factory and admin portals keep their footer chat.
  const portal = ['/manufacturer', '/superadmin'].some(
    root => pathname === root || pathname.startsWith(`${root}/`),
  );
  return portal ? <PortalLiveChat light /> : null;
}
