import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { RouteLoading } from './RouteLoading';
import '../../styles/orders.css';
import '../../styles/auth.css';

/** Light frame shared by log in, sign up and onboarding: wordmark, one narrow column, optional corner action. */
export function AuthFrame({ children, corner, wide = false }: { children: ReactNode; corner?: ReactNode; wide?: boolean }) {
  return (
    <div className="cx au">
      <header className="au-top">
        <Link to="/" className="cx-wordmark" aria-label="Ceriga home">CERIGA<i>.</i></Link>
        {corner}
      </header>
      <main className={wide ? 'au-main au-main-wide' : 'au-main'}>{children}</main>
      <RouteLoading scope="screen" />
    </div>
  );
}
