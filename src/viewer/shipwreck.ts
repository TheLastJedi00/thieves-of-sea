import { Box3, Ray, Vector3, type PerspectiveCamera } from 'three';
import type { Prompt } from '../controls/operator';
import { harborFor, isArmed, isRescued, revived } from '../damage/homecoming';
import { STAGES } from '../damage/sinking';
import { inTruce } from '../damage/truce';
import type { Item } from '../items/items';
import { abandon, type Sea } from '../player/abandon';
import type { ShipPlace } from '../sea/ship-motion';
import { HARBORS } from '../world/harbors';
import { hullOf } from '../ships/damage-model';
import type { Freight } from './freight';
import { muster } from './muster';
import type { Seafarer } from './seafarer';
import type { SoloBench } from './solo-bench';
import type { SoloDamage } from './solo-damage';
import { freshState, placeOf, sinksAt, type Vessel } from './vessel';

/** Até onde se reconhece, na mira, um navio em trégua, em metros. */
const TRUCE_SIGHT = 400;
/** Até onde o navio pode estar do porto para se dizer que já chegou, em metros. */
const ARRIVED = 30;
/** Quanto se espera pela rota nova, em segundos. */
const NEWS_TIME = 2;
const TRUCE: Prompt = { title: 'Em trégua' };

/** O que o naufrágio pede ao jogo. */
export interface WreckPort extends Sea {
  readonly player: Seafarer;
  readonly deckhand: { readonly grip: { readonly item: Item | null }; letGo(): void; lose(): void };
  /** Sozinho, quem muda o dano e o navio. Em rede é o responsável, dentro da sessão. */
  readonly alone: { readonly wounds: Pick<SoloDamage, 'renew' | 'endTruce'>; readonly bench: Pick<SoloBench, 'renew'> } | null;
  readonly freight: () => Pick<Freight, 'spill' | 'letGo'> | null;
  /** Quantos da tripulação estão antes deste jogador: cada um volta no seu lugar. */
  rank(): number;
  /** O jogador vai para longe: o que voava e as ilhas dali ficam para trás. */
  moved(): void;
  announce(text: string, seconds: number): void;
}

/** O naufrágio para este jogador: larga o posto, sai dos cômodos, nada e volta com o navio. Baixa-se com o dano. */
export class Shipwreck {
  /** O naufrágio que já se anunciou, pelo instante. */
  private mourned: number | null = null;
  /** Onde o navio do jogador naufragou, e o porto a que ele está voltando. */
  private wreck: ShipPlace | null = null;
  private harbor: ReturnType<typeof harborFor> | null = null;
  private truce = false;
  /** O último quadro em que ele estava no fundo. */
  private backAt = 0;

  constructor(private readonly port: WreckPort) {}

  /**
   * A volta dos navios de quem está sozinho, 30 s depois do porão cheio. Chamar antes de levar o dano aos navios. A rota
   * nova só chega no quadro seguinte, e o dano espera por ela: até lá, o navio segue no fundo.
   */
  bringBack(own: Vessel, ships: readonly Vessel[], t: number): void {
    const { wounds, bench } = this.port.alone!;
    for (const ship of ships) {
      if (t < sinksAt(ship) + STAGES.back) continue;
      // Os navios de mentira voltam onde estavam.
      if (ship !== own) wounds.renew(ship, t);
      else if (!this.harbor) {
        const others = ships.filter((it) => it !== own && t < sinksAt(it)).map((it) => placeOf(it, t));
        this.harbor = harborFor(placeOf(own, t), others);
        bench.renew(freshState(own.config, { lamps: own.controls.lamps, guns: own.gear.cannons }, this.harbor.place, t), own.config.stores);
      } else {
        const { x, z } = placeOf(own, t);
        const { place } = this.harbor;
        if (Math.hypot(x - place.x, z - place.z) < ARRIVED) wounds.renew(own, t);
      }
    }
  }

  /** Chamar antes de mover o corpo, com os navios já na água de `t`. */
  update(own: Vessel, ships: readonly Vessel[], t: number): void {
    const { player, deckhand, alone } = this.port;
    const sunk = sinksAt(own);
    if (t >= sunk) [this.wreck, this.backAt] = [placeOf(own, t), t];
    else if (this.wreck && this.hasLeft(own, t)) this.welcome(own, t);
    if (t >= sunk && this.mourned !== sunk) {
      this.mourned = sunk;
      deckhand.letGo();
      if (player.deck === own) deckhand.lose();
      this.port.announce('Abandonar o navio! Ele volta num porto', 5);
    }
    if (alone) for (const ship of ships) if (inTruce(ship.damage, t) && isArmed(ship.gear.cannons, ship === own ? [deckhand.grip.item] : [])) alone.wounds.endTruce(ship, t);
    const truce = inTruce(own.damage, t);
    if (this.truce && !truce && t < sunk) this.port.announce('Fim da trégua', 3);
    this.truce = truce;
    for (const each of ships) if (t >= sinksAt(each)) this.port.freight()?.spill(each, t);
    const ship = ships.find((it) => it === player.deck);
    if (!ship || t < sinksAt(ship)) return;
    const { data, frame } = ship;
    const body = abandon(player.body, { frame, nav: data.nav, roomAt: data.roomAt, sinksAt: sinksAt(ship) }, this.port, t);
    if (body !== player.body) player.place(body, ships, t);
  }

  /** O que dizer a quem mira num navio em trégua, do convés de outro. */
  sighted(camera: PerspectiveCamera, ships: readonly Vessel[], t: number): Prompt | null {
    const eye = camera.position;
    const look = camera.getWorldDirection(new Vector3());
    const aimed = ships.some((ship) => {
      if (ship === this.port.player.deck || !inTruce(ship.damage, t)) return false;
      const { beam, length } = ship.data;
      const hull = new Box3(new Vector3(-beam / 2, -1, -length / 2), new Vector3(beam / 2, hullOf(ship.config).top, length / 2));
      return eye.distanceTo(ship.object.position) < TRUCE_SIGHT && new Ray(eye.clone(), look.clone()).applyMatrix4(ship.object.matrixWorld.clone().invert()).intersectsBox(hull);
    });
    return aimed ? TRUCE : null;
  }

  /** Se a rota nova já chegou: em rede, ela e o dano são dois nós. */
  private hasLeft(own: Vessel, t: number): boolean {
    const { x, z } = placeOf(own, t);
    return Math.hypot(x - this.wreck!.x, z - this.wreck!.z) > 1 || t > this.backAt + NEWS_TIME;
  }

  /** O navio voltou: quem estava nele ou na água por perto aparece no convés. */
  private welcome(own: Vessel, t: number): void {
    const { player, freight, groundAt, moved, announce, rank } = this.port;
    const { survival } = player;
    if (!survival.dead && isRescued(player.body, own.frame.id, this.wreck!, groundAt)) {
      // A carga não volta com ninguém.
      freight()?.letGo(t);
      moved();
      survival.vitals = revived(survival.vitals, t);
      muster(player, own, rank(), t);
    } else if (survival.dead) moved();
    const { x, z } = placeOf(own, t);
    const harbor = HARBORS.find(({ place }) => Math.hypot(place.x - x, place.z - z) < ARRIVED);
    announce(`O navio voltou inteiro${harbor ? `: ${harbor.name}` : ''} · trégua de 1 minuto`, 6);
    this.wreck = this.harbor = null;
  }
}
