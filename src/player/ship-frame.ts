import { seated, seatAt, type Seat } from '../controls/seat';
import type { SeaState } from '../sea/sea-state';
import { courseAt, shipPose, type FloatingHull, type ShipCourse, type ShipPose } from '../sea/ship-motion';
import type { Flood } from '../damage/flood';
import type { Frame, FrameId } from './frames';

/** De que a pose de um navio depende, além do instante. Objeto novo, conta nova. */
export interface Heading {
  readonly course: ShipCourse;
  readonly sea: SeaState;
  /** O casco no fundo, se encalhou. */
  readonly seat?: Seat;
  /** A água a bordo, que o afunda. Ele encalha pelo calado de sempre: isto só muda onde o casco está. */
  readonly flood?: Flood | null;
}

/** Instantes por segundo em que o balanço é calculado; entre eles, uma curva suave passa por quatro. */
const NODES = 30;
/** Quantos ficam guardados. */
const KEPT = 64;

type Sway = Pick<ShipPose, 'y' | 'pitch' | 'roll'>;

/**
 * Espaço de um navio em movimento. O balanço custa a leitura da água em 15 pontos, e um passo do corpo pede a pose
 * em vários instantes vizinhos: ele sai de nós fixos no relógio, iguais em todo cliente. A marcha é a exata.
 */
export function shipFrame(id: FrameId, hull: FloatingHull, now: () => Heading): Frame {
  const nodes = new Map<number, Sway>();
  const poses = new Map<number, ShipPose>();
  let last: Heading | null = null;

  return {
    id,
    poseAt(t) {
      const { course, sea, seat, flood } = now();
      const moved = course !== last?.course || sea !== last.sea || seat !== last.seat;
      // A água a bordo não mexe nos nós: eles são só o balanço.
      if (moved) nodes.clear();
      if (moved || flood !== last?.flood) {
        poses.clear();
        last = { course, sea, seat, flood };
      }
      const known = poses.get(t);
      if (known) return known;
      const nodeAt = (k: number): Sway => {
        let node = nodes.get(k);
        if (!node) {
          if (nodes.size >= KEPT) nodes.clear();
          nodes.set(k, (node = shipPose(hull, courseAt(course, k / NODES), sea, k / NODES)));
        }
        return node;
      };
      const k = Math.floor(t * NODES);
      const [a, b, c, d] = [nodeAt(k - 1), nodeAt(k), nodeAt(k + 1), nodeAt(k + 2)];
      const u = t * NODES - k;
      const smooth = (of: keyof Sway): number => through(a[of], b[of], c[of], d[of], u);
      const afloat = seated({ ...courseAt(course, t), y: smooth('y'), pitch: smooth('pitch'), roll: smooth('roll') }, seatAt(seat, t));
      const pose = flood ? { ...afloat, y: afloat.y - flood.draughtAt(t) } : afloat;
      if (poses.size >= KEPT) poses.clear();
      poses.set(t, pose);
      return pose;
    },
  };
}

/** Curva de Catmull-Rom entre `b` e `c`. */
const through = (a: number, b: number, c: number, d: number, u: number): number => b + (u / 2) * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
