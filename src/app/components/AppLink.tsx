import type { AnchorHTMLAttributes } from 'react';
import { Link, useInRouterContext } from 'react-router';

/**
 * A link for anything App.tsx mounts beside the router (chats, the AI price window). A router link there crashes the whole site.
 * keepPage opens a new tab when there is no router, so unsaved work on the page behind survives.
 */
export function AppLink({ to, keepPage, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: string; keepPage?: boolean }) {
  return useInRouterContext() ? <Link to={to} {...rest} /> : <a href={to} {...(keepPage ? { target: '_blank', rel: 'noopener' } : {})} {...rest} />;
}
