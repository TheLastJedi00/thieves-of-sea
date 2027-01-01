import type { Airborne } from '../combat/projectiles';
import { toShip, type World } from '../combat/flight';
import { sailAngle } from '../controls/sailing';
import type { ShipSlot } from '../net/position';
import type { ShipState } from '../net/session';
import type { SeaState } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { strikeRig } from '../ships/rig-targets';
import { groundHit } from '../world/ground-hit';
import type { Strangers } from './strangers';
import { floatVessel, placeOf, poseVessel, type Vessel } from './vessel';

const STATE = ['controls', 'voyage', 'gear', 'chart', 'posts', 'livery'] as const satisfies readonly (keyof ShipState)[];

/** Passa ao navio o que há de novo no estado dele. */
export function assign(ship: Vessel, state: ShipState, before?: ShipState): void {
  for (const key of STATE) if (state[key] !== before?.[key]) Object.assign(ship, { [key === 'posts' ? 'manned' : key]: state[key] });
}

/** Os navios do mapa: o da tripulação do jogador e até três de outras. */
export class Fleet {
  /** O da tripulação do jogador, `null` antes de ele escolher um. */
  own: Vessel | null = null;
  /** Os das outras tripulações. Baixam-se à parte (`Company`): até lá, não há nenhum. */
  strangers: Strangers | null = null;

  /** `sea` diz o mar que vale agora. */
  constructor(private readonly sea: () => SeaState) {}

  /** De outras tripulações. */
  get others(): readonly Vessel[] {
    return this.strangers?.ships ?? [];
  }

  /** Todos, com o do jogador na frente. */
  get ships(): readonly Vessel[] {
    return this.own ? [this.own, ...this.others] : this.others;
  }

  /** Os que a água reconhece: o do jogador e os que estão à vista. */
  get afloat(): readonly Vessel[] {
    const seen = this.strangers?.seen ?? [];
    return this.own ? [this.own, ...seen] : seen;
  }

  at(slot: ShipSlot): Vessel | null {
    return this.own?.slot === slot ? this.own : (this.others.find((ship) => ship.slot === slot) ?? null);
  }

  /**
   * Leva a frota ao que a sessão diz: cria e tira navios e troca o que mudou neles desde a última vez. O que o jogo
   * mexe entre uma mudança e outra, como um pavio que chega ao fim, fica. O navio do jogador só se troca em `own`.
   */
  sync(states: readonly ShipState[]): void {
    const mine = states.find(({ own }) => own);
    if (this.own && mine?.slot === this.own.slot) assign(this.own, mine);
    this.strangers?.sync(states.filter(({ own }) => !own));
  }

  /** Põe os navios dos outros na água de `t`, com as peças no lugar. */
  float(t: number): void {
    for (const ship of this.others) {
      floatVessel(ship, t);
      poseVessel(ship, t);
    }
  }

  /** O que um projétil encontra: a água de verdade, os cascos e a terra. */
  worldOf = ({ from: origin, thrown }: Pick<Airborne, 'from' | 'thrown'>): World => ({
    waterAt: (x, z, t) => waterHeight(this.sea(), x, z, t),
    strikeAt: (from, to, t, since) => {
      for (const ship of this.ships) {
        const { data, frame, controls } = ship;
        const own = frame.id === origin;
        if (own && !thrown) continue;
        const { x, z } = placeOf(ship, t);
        if (Math.hypot(to.x - x, to.z - z) > data.length) continue;
        const point = toShip(frame.poseAt(t), to);
        // Cada ponta com a pose do seu instante: os trechos se emendam no espaço do navio, e nada passa entre eles.
        const start = toShip(frame.poseAt(since), from);
        const struck = { ship: frame.id, point, toward: point.x < start.x ? (-1 as const) : (1 as const) };
        if (own ? data.touch(point) : data.hit(point)) return { ...struck, part: 'hull', index: 0 };
        const rig = own ? null : strikeRig(data.rig, { angle: (mast) => sailAngle(controls, data.masts, mast, t), isDown: (mast) => Boolean(ship.damage?.masts[mast].fell) }, start, point);
        if (rig) return { ...struck, part: rig.part, index: rig.index };
      }
      return null;
    },
    groundAt: groundHit,
  });
}
