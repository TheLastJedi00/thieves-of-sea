import type { ShipSlot, Posture, Sample } from '../net/position';
import { CREW_SIZE, type ShipId } from '../net/names';
import type { Hand, Post } from '../net/schema';
import type { MateState, ShipState } from '../net/session';
import { freshItem, type Item } from '../items/items';
import type { ShipPlace } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { shipModel } from '../ships/ship-model';
import type { ShipConfig } from '../ships/types';
import { freshState } from './vessel';

/**
 * Navios e pessoas de mentira, no formato que a sessão dará: servem para olhar e medir sem rede. Só para o painel de
 * desenvolvimento.
 */

export const CASTS = ['none', 'crew', 'near', 'far', 'full'] as const;
/** Ninguém; a tripulação do jogador nos postos; uma pessoa em cada postura, a 5 e a 30 m; e o mapa cheio, com quatro navios e 12 pessoas. */
export type Cast = (typeof CASTS)[number];

const NAMES = ['Anselmo', 'Brites', 'Custódio', 'Domingas', 'Estêvão', 'Filipa', 'Gaspar', 'Helena', 'Inácio', 'Joana', 'Lourenço', 'Mécia', 'Nuno', 'Olaia', 'Paio', 'Quitéria'];
/** Os outros navios do mapa cheio: um inteiro e dois de porte médio, que é o pior caso. */
const FLEET: readonly { slot: ShipSlot; ship: ShipId; ahead: number; right: number; turn: number }[] = [
  { slot: 1, ship: 'galleon', ahead: 55, right: 14, turn: 1.4 },
  { slot: 2, ship: 'galleon', ahead: 170, right: -60, turn: -1.1 },
  { slot: 3, ship: 'galleon', ahead: 300, right: 90, turn: 2.2 },
];
const MOST_PEOPLE = 11;

const configOf = (id: ShipId): ShipConfig => SHIPS.find((config) => config.id === id)!;

/** Um navio parado em `place`, de outra tripulação, como a sessão o daria. */
export function strangerAt(slot: ShipSlot, ship: ShipId, place: ShipPlace, t: number): ShipState {
  const config = configOf(ship);
  const { manned, ...state } = freshState(config, shipModel(config).layout, place, t);
  return { slot, ship, own: false, ...state, posts: manned, damage: null, lease: null };
}

/** O que alguém faz: um posto, mãos numa corda ou uma volta pelo convés. */
type Duty = { readonly post: Post } | { readonly hands: Hand } | { readonly pace: 1 | -1; readonly speed: number; readonly item?: Item };

/** O que há a fazer num navio, do mais vistoso ao menos. */
function dutiesOf(config: ShipConfig): Duty[] {
  const { layout } = shipModel(config);
  return [
    { post: 'helm' },
    { post: 'gun0' },
    { hands: { post: 'sail', index: layout.halyards[0].mast, dir: 1 } },
    { pace: 1, speed: 3, item: freshItem('bomb') },
    { hands: { post: 'brace', index: 0, dir: 1 } },
    { hands: { post: 'capstan', index: 0, dir: -1 } },
    { pace: -1, speed: 5 },
    { post: 'table' },
  ];
}

const mate = (seat: number, ship: ShipSlot, own: ShipSlot, place: Sample, hands: Hand | null, item: Item | null): MateState => ({
  seat,
  nickname: NAMES[seat],
  ship,
  crewmate: ship === own,
  present: true,
  place,
  hands,
  item,
  vitals: null,
});

/** Meio comprimento da volta pelo convés. */
const PACE = 3.2;

function onDuty(duty: Duty, seat: number, ship: ShipSlot, own: ShipSlot, config: ShipConfig, t: number): MateState {
  const { shape, layout } = shipModel(config);
  const at = (x: number, y: number, z: number, more: Partial<Sample> = {}): Sample => ({ t, ship, posture: 'walk', x, y, z, yaw: 0.5 * Math.sin(t * 0.4 + seat), pitch: 0.15 * Math.sin(t * 0.7 + seat), vx: 0, vy: 0, vz: 0, ...more });
  if ('pace' in duty) {
    const { pace, speed, item = null } = duty;
    // Vai e volta ao longo da borda, no convés do meio.
    const turn = (4 * PACE) / speed;
    const phase = (((t + seat) % turn) + turn) % turn;
    const ahead = phase < turn / 2;
    const z = shape.z(0.5) + (ahead ? PACE - speed * phase : -PACE + speed * (phase - turn / 2));
    const s = shape.sAtZ(z);
    return mate(seat, ship, own, at(pace * (shape.halfWidthAt(s, shape.mainDeckY(s)) - 0.9), shape.mainDeckY(s), z, { posture: speed > 4 ? 'run' : 'walk', yaw: ahead ? 0 : Math.PI, vz: ahead ? -speed : speed }), null, item);
  }
  if ('hands' in duty) {
    const { hands } = duty;
    const [spot, out] =
      hands.post === 'sail'
        ? [layout.halyards.find(({ mast }) => mast === hands.index)!.position, layout.halyards.find(({ mast }) => mast === hands.index)!.dir]
        : hands.post === 'brace'
          ? [layout.braces[hands.index].position, { x: -layout.braces[hands.index].side, z: 0 }]
          : [layout.capstan.position, { x: 1, z: 0 }];
    const [x, z] = [spot.x + 0.9 * out.x, spot.z + 0.9 * out.z];
    return mate(seat, ship, own, at(x, layout.deckAt(shape.sAtZ(z)), z), hands, null);
  }
  const { post } = duty;
  if (post === 'helm') return mate(seat, ship, own, at(0, shape.deckY(config.helm.s), shape.z(config.helm.s) + 0.7), { post: 'helm', index: 0, dir: 1 }, null);
  if (post === 'table') {
    const { x, y, z } = layout.cabinProps.find(({ kind }) => kind === 'mapTable')!.position;
    return mate(seat, ship, own, at(x, y, z - 0.9), null, null);
  }
  const gun = layout.guns[Number(post.slice(3))];
  return mate(seat, ship, own, at(gun.post.x, gun.post.y, gun.post.z, { yaw: gun.side > 0 ? -Math.PI / 2 : Math.PI / 2 }), null, null);
}

/** Uma pessoa de cada jeito, em leque diante do timão. */
const PARADE: readonly { posture: Posture; ahead?: number; up?: number; pitch?: number; item?: Item; lift?: number }[] = [
  { posture: 'walk' },
  { posture: 'walk', item: { kind: 'pork', cooked: 0 } },
  { posture: 'walk', ahead: 3 },
  { posture: 'run', ahead: 5 },
  { posture: 'air', up: 3, lift: 0.5 },
  { posture: 'air', up: -9, lift: 0.8 },
  { posture: 'swim', ahead: 2 },
  { posture: 'dive', ahead: 1.5, pitch: -0.5 },
  { posture: 'ladder', up: 1.5 },
  { posture: 'down' },
];

export class Rehearsal {
  cast: Cast = 'none';
  ships: readonly ShipState[] = [];
  private from = 0;

  /** Monta o elenco em volta do navio do jogador, que está em `place`. */
  stage(cast: Cast, { x, z, heading }: ShipPlace, t: number): void {
    this.cast = cast;
    this.from = t;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    this.ships =
      cast === 'full'
        ? FLEET.map(({ slot, ship, ahead, right, turn }) => {
            const state = strangerAt(slot, ship, { x: x + sin * ahead + cos * right, z: z - cos * ahead + sin * right, heading: heading + turn }, t);
            const posts = Object.fromEntries(dutiesOf(configOf(ship)).slice(0, CREW_SIZE[ship]).flatMap((duty, k) => ('post' in duty ? [[duty.post, slot * 4 + k]] : [])));
            return { ...state, posts };
          })
        : [];
  }

  /** Quem assumiu os postos do navio do jogador. */
  mannedOn(config: ShipConfig): ShipState['posts'] {
    if (this.cast !== 'crew' && this.cast !== 'full') return {};
    return Object.fromEntries(this.crewOf(config).flatMap((duty, k) => ('post' in duty ? [[duty.post, k + 1]] : [])));
  }

  /** Todos, no instante `t`. `config` é o navio do jogador, de lugar `own`. */
  matesAt(t: number, config: ShipConfig, own: ShipSlot): MateState[] {
    const { cast } = this;
    if (cast === 'none') return [];
    if (cast === 'near' || cast === 'far') return this.parade(t, config, own, cast === 'near' ? 5 : 30);
    const crew = this.crewOf(config).map((duty, k) => onDuty(duty, k + 1, own, own, config, t));
    const others = this.ships.flatMap(({ slot, ship }) => dutiesOf(configOf(ship)).slice(0, CREW_SIZE[ship]).map((duty, k) => onDuty(duty, slot * 4 + k, slot, own, configOf(ship), t)));
    return [...crew, ...others].slice(0, cast === 'full' ? MOST_PEOPLE : crew.length);
  }

  /** A tripulação do jogador, sem o timão, que é dele. */
  private crewOf(config: ShipConfig): Duty[] {
    return dutiesOf(config).slice(1, this.cast === 'full' ? CREW_SIZE[config.id as ShipId] : undefined);
  }

  private parade(t: number, config: ShipConfig, own: ShipSlot, distance: number): MateState[] {
    const { shape } = shipModel(config);
    const helm = { x: 0, y: shape.deckY(config.helm.s), z: shape.z(config.helm.s) + 0.6 };
    return PARADE.map(({ posture, ahead = 0, up = 0, pitch = 0, item = null, lift = 0 }, k) => {
      const spread = ((k - (PARADE.length - 1) / 2) * 1.35) / distance;
      const [x, z] = [helm.x + Math.sin(spread) * distance, helm.z - Math.cos(spread) * distance];
      // De três quartos para quem olha, cada um andando no lugar.
      const yaw = Math.PI - spread + 0.7;
      const y = helm.y + 0.4 + lift + (posture === 'ladder' ? up * ((t - this.from) % 2) : 0);
      return mate(k + 1, ((k % 3) + 1) as ShipSlot, own, { t, ship: own, posture, x, y, z, yaw, pitch, vx: -Math.sin(yaw) * ahead, vy: up, vz: -Math.cos(yaw) * ahead }, null, item);
    });
  }
}
