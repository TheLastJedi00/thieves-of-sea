import { abandon, type Sea } from '../player/abandon';
import type { Seafarer } from './seafarer';
import { sinksAt, type Vessel } from './vessel';

/** O que o naufrágio pede ao jogo. */
export interface WreckPort extends Sea {
  readonly player: Seafarer;
  readonly deckhand: { letGo(): void };
  announce(text: string, seconds: number): void;
}

/** O que o naufrágio faz a este jogador: larga o posto, sai dos cômodos e nada. Baixa-se com o dano. */
export class Shipwreck {
  /** O naufrágio que já se anunciou, pelo instante. */
  private mourned: number | null = null;

  constructor(private readonly port: WreckPort) {}

  /** Chamar antes de mover o corpo, com os navios já na água de `t`. */
  update(own: Vessel, ships: readonly Vessel[], t: number): void {
    const { player, deckhand } = this.port;
    const sunk = sinksAt(own);
    if (t >= sunk && this.mourned !== sunk) {
      this.mourned = sunk;
      deckhand.letGo();
      this.port.announce('Abandonar o navio! Ele volta num porto', 5);
    }
    const ship = ships.find((it) => it === player.deck);
    if (!ship || t < sinksAt(ship)) return;
    const { data, frame } = ship;
    const body = abandon(player.body, { frame, nav: data.nav, roomAt: data.roomAt, sinksAt: sinksAt(ship) }, this.port, t);
    if (body !== player.body) player.place(body, ships, t);
  }
}
