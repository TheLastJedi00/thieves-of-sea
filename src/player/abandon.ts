import { toWorld } from '../combat/flight';
import { STAGES } from '../damage/sinking';
import { changeFrame, createBody, WORLD, type Body, type Frame } from './frames';
import { ceilingAt, overlaps, STEP_HEIGHT, supportAt, type ShipNav, type Vec3 } from './nav';
import { EYE_HEIGHT } from './player';
import { EYE_DIPPED, SWIM_FROM, type WaterAt } from './water';

/** A saída de quem está num navio que afunda: do cômodo ao convés, e dele à água. Puro. */

export interface Sinking {
  readonly frame: Frame;
  readonly nav: ShipNav;
  roomAt(point: Readonly<Vec3>): string | null;
  /** Quando o porão encheu. */
  readonly sinksAt: number;
}

export interface Sea {
  readonly waterAt: WaterAt;
  /** Altura da terra, também no fundo do mar. */
  groundAt(x: number, z: number): number;
}

/** De quanto em quanto se procura um lugar no convés, em metros. */
const SEARCH_STEP = 0.35;

/** O lugar a céu aberto mais próximo de `from` em que um corpo cabe, no convés ou num castelo. */
export function openDeck({ nav, roomAt }: Pick<Sinking, 'nav' | 'roomAt'>, from: Readonly<Vec3>): Vec3 {
  let best: Vec3 | null = null;
  let nearest = Infinity;
  for (const { z0, z1, height, halfWidth } of nav.floors) {
    for (let z = z0 + 0.1; z < z1; z += SEARCH_STEP) {
      const half = halfWidth(z);
      for (let x = -half; x <= half; x += SEARCH_STEP) {
        const y = height(z);
        const away = Math.hypot(x - from.x, y - from.y, z - from.z);
        if (away >= nearest || roomAt({ x, y, z }) !== null || supportAt(nav, x, z, y, 0)?.kind !== 'floor') continue;
        if (overlaps(nav, x, z, y) || ceilingAt(nav, x, z, y, STEP_HEIGHT) < Infinity || nav.rail?.holds(x, y, z) === false) continue;
        [best, nearest] = [{ x, y, z }, away];
      }
    }
  }
  return best ?? from;
}

/** Cai na água, ou no ar se ela ainda está longe, sem mover os olhos. A água não puxa ninguém para baixo. */
function overboard(body: Body, { frame }: Sinking, { waterAt, groundAt }: Sea, t: number): Body {
  const out: Body = { ...changeFrame(body, frame, WORLD, t), ladder: null, vault: null, grounded: false, drift: null };
  const surface = waterAt(out.x, out.z, t);
  const eyes = out.y + EYE_HEIGHT - surface;
  const floating = eyes < EYE_HEIGHT - SWIM_FROM;
  const y = Math.max(out.y, groundAt(out.x, out.z));
  if (!floating || y > out.y) return { ...out, y, mode: 'air' };
  return { ...out, vx: 0, vy: 0, vz: 0, mode: eyes < EYE_DIPPED ? 'dive' : 'swim' };
}

/**
 * O corpo de quem está nesse navio em `t`; o mesmo, se nada muda. Aos 6 s, quem está num cômodo passa ao convés aberto
 * mais próximo, sem se ferir; dali em diante, nada quem já tem água para isso: a ponta alta mergulha por último, entre 12 e 16 s.
 */
export function abandon(body: Body, ship: Sinking, sea: Sea, t: number): Body {
  const elapsed = t - ship.sinksAt;
  if (body.frame !== ship.frame.id || elapsed < STAGES.leave) return body;
  if (body.mode === 'ladder' || elapsed >= STAGES.gone) return overboard(body, ship, sea, t);
  if (ship.roomAt(body) !== null) {
    const { x, y, z } = openDeck(ship, body);
    const [dx, dz] = [x - body.x, z - body.z];
    // De costas para o cômodo: quem sai vê o convés, e não a parede.
    return createBody(body.frame, x, y, z, Math.hypot(dx, dz) < 1 ? body.yaw : Math.atan2(-dx, -dz));
  }
  const feet = toWorld(ship.frame.poseAt(t), body);
  return sea.waterAt(feet.x, feet.z, t) - feet.y >= SWIM_FROM ? overboard(body, ship, sea, t) : body;
}
