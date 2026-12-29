import { garmentType } from '../../lib/ordersBoard';
import { orderName, type PlannedOrder } from '../../lib/schedule';
import { GarmentArt } from '../orders/board/parts';

/** The garment of a planned order: its real front picture when there is one, otherwise a drawing of that kind of garment. */
export const PlanArt = ({ order }: { order: PlannedOrder }) => <GarmentArt order={{ id: order.id ?? undefined, garmentType: garmentType({ garment: order.fact.garment, title: orderName(order) }), tint: null }} />;
export const KindArt = ({ garment }: { garment: string }) => <GarmentArt order={{ garmentType: garmentType({ garment, title: garment }), tint: null }} />;
