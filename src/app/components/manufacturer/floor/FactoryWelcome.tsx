import type { ReactNode } from 'react';
import { garmentType } from '../../../lib/ordersBoard';
import { GarmentArt } from '../../orders/board/parts';
import { floorText } from './floorText';
import '@fontsource/barlow-condensed/800.css';
import '../factory-colours.css';
import './factory-welcome.css';

/** Sign-in and sign-up for factories: a rail of garments beside the form. */
export function FactoryWelcome({ children }: { children: ReactNode }) {
  return <div className="fw"><aside aria-hidden><strong>CERIGA<i>.</i></strong><ul>{['hoodie', 't-shirt', 'jacket', 'joggers'].map(name => <li key={name}><GarmentArt order={{ garmentType: garmentType({ garment: name, title: name }), tint: null }} /></li>)}</ul><p>{floorText('welcome')}</p></aside><main>{children}</main></div>;
}
