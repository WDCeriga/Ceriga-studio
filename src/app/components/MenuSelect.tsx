import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import '../../styles/menu-select.css';

export type MenuOption = { value: string; label: string };

/**
 * A styled replacement for a native <select> in filter bars: the open list is ours, so it matches the app
 * (the browser draws a native select's list itself, and CSS can't reach it). Keyboard: arrows, Enter, Esc, type-ahead.
 */
export function MenuSelect({ label, value, options, onChange, className, active, align = 'start' }: {
  /** Accessible name, e.g. "Status". */
  label: string;
  value: string;
  options: MenuOption[];
  onChange: (value: string) => void;
  /** Trigger class, so each page keeps its own button style. */
  className?: string;
  /** Marks the trigger as filtering (pages style data-on). */
  active?: boolean;
  align?: 'start' | 'end';
}) {
  const current = options.find(option => option.value === value) ?? options[0];
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={['ms-trigger', className].filter(Boolean).join(' ')} data-on={active ? true : undefined} aria-label={`${label}: ${current?.label ?? ''}`}>
        {current?.label}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="ms-menu" align={align} sideOffset={6} collisionPadding={8} loop>
          <Menu.RadioGroup value={value} onValueChange={onChange}>
            {options.map(option => (
              <Menu.RadioItem key={option.value} value={option.value} className="ms-item">
                <span>{option.label}</span>
                <Menu.ItemIndicator className="ms-check"><Check size={14} strokeWidth={2} /></Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
