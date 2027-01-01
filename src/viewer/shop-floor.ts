import type { Session } from '../net/session';
import { Teller, type Bank } from '../net/teller';
import { ShopPanel } from './shop-panel';
import { Shops, type ShopsPort } from './shops';
import type { SoloBench } from './solo-bench';
import type { Vessel } from './vessel';

/** O que as lojas precisam do resto do jogo. */
export interface ShopFloor extends Pick<ShopsPort, 'vendors' | 'announce' | 'mapTaken'> {
  /** Onde entra o painel, e onde ficam a vida e a linha da entrega. */
  readonly container: HTMLElement;
  readonly bars: HTMLElement;
  /** O navio do jogador. */
  own(): Vessel | null;
}

/** Abre os balcões desta viagem. `trade`: a conta de quem joga em rede, ou o banco de quem está sozinho. */
export function openShops(floor: ShopFloor, session: ShopsPort['session'] & Partial<Pick<Session, 'map'>>, trade: Bank | SoloBench): Shops {
  const { container, bars, vendors, announce, mapTaken, own } = floor;
  const line = document.createElement('div');
  line.className = 'contract-note';
  line.hidden = true;
  bars.append(line);
  const online = 'profile' in trade;
  return new Shops({
    vendors, session, announce, mapTaken,
    teller: online ? new Teller(trade, session.map!) : null,
    give: (item, count) => {
      const ship = own();
      if (ship && !online) trade.give(ship.config.stores, ship.gear.stock.fresh[item], item, count);
    },
    panel: (events) => new ShopPanel(container, events),
    note: (text) => {
      line.hidden = text === null;
      if (text !== null && line.textContent !== text) line.textContent = text;
    },
  });
}
