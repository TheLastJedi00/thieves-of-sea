import { Vector3 } from 'three';
import { clamp, mod } from '../core/math';
import { anchorAt, helmAt } from '../controls/ship-controls';
import type { MateState, ShipState } from '../net/session';
import type { Vec3 } from '../player/nav';
import { BARREL_RADIUS, barrelAxis, BREECH } from '../ships/cannon-geometry';
import { PROP_SIZE } from '../ships/layout';
import { CAPSTAN_BARS, capstanPose } from '../ships/parts/anchor';
import { WHEEL, WHEEL_TURNS } from '../ships/parts/fittings';
import { shipModel } from '../ships/ship-model';
import type { ShipParts } from '../ships/ship-parts';
import type { ShipConfig } from '../ships/types';
import type { Grasp } from './pose';

/** Um navio, como o que as mãos dos outros precisam saber dele. */
export interface WorkedShip extends Pick<ShipState, 'controls' | 'gear'> {
  /** Quem assumiu cada posto. */
  readonly manned: ShipState['posts'];
  readonly config: ShipConfig;
  readonly data: { readonly parts: Pick<ShipParts, 'gunPose'> };
}

/** Onde um corpo trabalha, no espaço do navio. */
export interface Post {
  readonly kind: Grasp['kind'];
  /** Onde se pisa, e para onde se vira. A altura é a do piso de quem trabalha. */
  readonly stand: Vector3;
  readonly yaw: number;
  readonly handR: Vector3;
  readonly handL: Vector3;
}

const TURN = 2 * Math.PI;
/** Metros de corda por segundo, e o trecho em que a mão a segura, acima do piso. */
const HAUL_SPEED = 0.9;
const HAUL = { low: 0.98, high: 1.52 } as const;
/** Das duas pernas da corda ao meio delas. */
const STRAND = 0.035;

/** Rumo do olhar que segue `d` no plano. */
export const facing = (d: Readonly<Vec3>): number => Math.atan2(-d.x, -d.z);
/** Direita de quem olha para `yaw`. */
const rightOf = (yaw: number): Vector3 => new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

/** Mão por mão: uma desce com a corda enquanto a outra sobe para pegar mais acima. */
const hauling = (t: number, k: number): number => {
  const phase = mod((t * HAUL_SPEED) / (2 * (HAUL.high - HAUL.low)) + k / 2, 1);
  return phase < 0.5 ? 1 - 2 * phase : 2 * phase - 1;
};

/** A mão acompanha a madeira que gira e, a cada `step`, volta a pegar atrás, sem largá-la. */
const regrip = (angle: number, step: number): number => {
  const u = mod(angle / step + 0.5, 1);
  return step * ((u < 0.8 ? u / 0.8 : (1 - u) / 0.2) - 0.5);
};

/** O posto em que alguém está, pelo que as mãos dele dizem e pelo que ele assumiu. */
export function postOf({ seat, hands, place }: Pick<MateState, 'seat' | 'hands' | 'place'>, ship: WorkedShip, t: number): Post | null {
  if (!place) return null;
  const { shape, layout } = shipModel(ship.config);
  const floor = place.y;
  const body = new Vector3(place.x, floor, place.z);
  const taken = Object.keys(ship.manned).find((post) => ship.manned[post as keyof typeof ship.manned] === seat);
  if (taken?.startsWith('gun')) return atCannon(Number(taken.slice(3)));
  if (taken === 'table') return atTable();
  if (taken === 'helm' || hands?.post === 'helm') return atHelm();
  if (!hands) return null;
  if (hands.post === 'sail') {
    const spot = layout.halyards.find(({ mast }) => mast === hands.index);
    return spot ? atRope(spot.dir, (y) => spot.position.clone().setY(y), new Vector3(-spot.dir.z, 0, spot.dir.x)) : null;
  }
  if (hands.post === 'brace') {
    const spot = layout.braces[hands.index];
    if (!spot) return null;
    const [from, to] = [spot.foot.clone().add(new Vector3(-spot.side * 0.09, 0.12, 0)), spot.head.clone().add(new Vector3(-spot.side * 0.03, 0, 0))];
    return atRope(new Vector3(-spot.side, 0, 0), (y) => from.clone().lerp(to, clamp((y - from.y) / (to.y - from.y), 0, 1)), new Vector3(0, 0, 1));
  }
  if (hands.post === 'capstan') return atCapstan();
  // Consertos (018): ajoelhado diante do que se conserta, com o martelo numa das mãos.
  const ahead = new Vector3(-Math.sin(place.yaw), 0, -Math.cos(place.yaw));
  const strike = Math.abs(Math.sin(t * 6));
  const at = (out: number, y: number) => body.clone().addScaledVector(ahead, 0.45).addScaledVector(rightOf(place.yaw), out).setY(floor + y);
  return { kind: 'mend', stand: body, yaw: place.yaw, handR: at(0.12, 0.95 + 0.25 * strike), handL: at(-0.12, 0.92) };

  function atHelm(): Post {
    const { s } = ship.config.helm;
    const hub = new Vector3(0, shape.deckY(s) + WHEEL.hub, shape.z(s));
    const turn = regrip(helmAt(ship.controls, t) * WHEEL_TURNS * TURN, TURN / WHEEL.spokes);
    const grip = (angle: number) => hub.clone().add(new Vector3(Math.sin(angle + turn) * WHEEL.rim, Math.cos(angle + turn) * WHEEL.rim, 0.02));
    return { kind: 'helm', stand: new Vector3(0, floor, hub.z + 0.48), yaw: 0, handR: grip(1.05), handL: grip(-1.05) };
  }

  /** `out`: da corda para quem a puxa. */
  function atRope(out: Vector3, at: (y: number) => Vector3, across: Vector3): Post {
    const yaw = facing(out.clone().negate());
    const hand = (k: number) => {
      const u = hauling(hands!.dir * t, k);
      const spot = at(floor + HAUL.low + (HAUL.high - HAUL.low) * u);
      const strand = Math.sign(across.dot(rightOf(yaw))) * (k === 0 ? STRAND : -STRAND);
      return spot.addScaledVector(across, strand);
    };
    return { kind: 'rope', stand: at(floor + 1.2).addScaledVector(out, 0.46).setY(floor), yaw, handR: hand(0), handL: hand(1) };
  }

  /** Com barras, quem ajuda dá a volta com a sua, empurrando-a; sem elas, gira o chapéu com as mãos. */
  function atCapstan(): Post {
    const { position, radius, reach, bars } = layout.capstan;
    const pose = capstanPose(layout.capstan, anchorAt(ship.controls, t));
    if (bars) {
      const spin = Math.atan2(-pose.elements[2], pose.elements[0]);
      // A barra de cada um sai do lugar dele na tripulação, e não de onde ele está agora: ela gira, e ele com ela.
      const bar = ((seat % CAPSTAN_BARS) * TURN) / CAPSTAN_BARS;
      const angle = bar - spin;
      const along = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const push = new Vector3(-along.z, 0, along.x);
      const yaw = facing(push);
      const middle = position.clone().addScaledVector(along, reach - 0.22);
      const grip = (s: number) => middle.clone().addScaledVector(rightOf(yaw), s * 0.17).setY(position.y + 0.9);
      return { kind: 'capstan', stand: middle.clone().addScaledVector(push, -0.55).setY(floor), yaw, handR: grip(1), handL: grip(-1) };
    }
    const out = body.clone().sub(position).setY(0).normalize();
    const yaw = facing(out.clone().negate());
    const turn = regrip(Math.atan2(-pose.elements[2], pose.elements[0]), TURN / 6);
    const grip = (angle: number) => position.clone().addScaledVector(out.clone().applyAxisAngle(new Vector3(0, 1, 0), angle - turn), radius * 1.2).setY(position.y + 0.9);
    return { kind: 'capstan', stand: position.clone().addScaledVector(out, 0.62).setY(floor), yaw, handR: grip(1), handL: grip(-1) };
  }

  function atCannon(index: number): Post | null {
    const gun = layout.guns[index];
    if (!gun) return null;
    const pose = ship.data.parts.gunPose(ship.gear.cannons[index], t);
    const { position, direction } = barrelAxis(gun, pose, -1.05);
    const breech = barrelAxis(gun, pose, BREECH).position;
    const yaw = facing(direction);
    const right = rightOf(yaw);
    const grip = (s: number) => position.clone().addScaledVector(right, s * BARREL_RADIUS * 1.18 * gun.scale).add(new Vector3(0, 0.03, 0));
    const flat = direction.clone().setY(0).normalize();
    return { kind: 'cannon', stand: breech.addScaledVector(flat, -0.34).setY(floor), yaw, handR: grip(1), handL: grip(-1) };
  }

  function atTable(): Post | null {
    const table = layout.cabinProps.find(({ kind }) => kind === 'mapTable');
    if (!table) return null;
    const { x, y, z } = PROP_SIZE.mapTable;
    const away = body.clone().sub(table.position);
    // A beira mais perto de quem lê.
    const out = Math.abs(away.x) / x > Math.abs(away.z) / z ? new Vector3(Math.sign(away.x), 0, 0) : new Vector3(0, 0, Math.sign(away.z) || 1);
    const edge = table.position.clone().addScaledVector(out, (out.x === 0 ? z : x) / 2);
    const yaw = facing(out.clone().negate());
    const grip = (s: number) => edge.clone().addScaledVector(rightOf(yaw), s * 0.27).addScaledVector(out, -0.06).setY(table.position.y + y + 0.02);
    return { kind: 'table', stand: edge.clone().addScaledVector(out, 0.27).setY(floor), yaw, handR: grip(1), handL: grip(-1) };
  }
}
