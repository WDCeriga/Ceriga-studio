import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import './back-button.css';

type Props = Omit<HTMLAttributes<HTMLElement>, 'children'> & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled'> & {
  /** Where it goes. Leave out and pass onClick to step back inside a page. */
  to?: string; state?: unknown; replace?: boolean; draggable?: boolean;
  children: ReactNode;
  /** Only the arrow, for tight toolbars. The words are still read out. */
  iconOnly?: boolean;
  size?: 'sm' | 'md';
};

/** The one back button, used on every page. */
export function BackButton({ to, state, replace, children, iconOnly, size = 'md', className, disabled, ...rest }: Props) {
  const shared = { ...rest, className: className ? `ceriga-back ${className}` : 'ceriga-back', 'data-size': size, 'data-icon-only': iconOnly || undefined,
    ...(iconOnly && typeof children === 'string' ? { 'aria-label': rest['aria-label'] ?? children } : {}) };
  const inside = <><i aria-hidden="true"><ArrowLeft /></i>{!iconOnly && <span>{children}</span>}</>;
  return to != null ? <Link to={to} state={state} replace={replace} {...shared}>{inside}</Link> : <button type="button" disabled={disabled} {...shared}>{inside}</button>;
}
