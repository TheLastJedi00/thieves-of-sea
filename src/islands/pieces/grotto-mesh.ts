import { Color, type Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint } from '../../core/mesh-builder';
import { BULGE, HOOD_FOOT, HOOD_ROOT, hoodHeight, LIP, sectionAt, type GrottoHood, type GrottoPiece, type GrottoPlan, type GrottoSection } from '../../world/pieces/grotto';
import { jitterOf } from '../../world/pieces/jitter';
import { mouthLight, type CaveWater } from '../../ocean/cave-shade';
import { REGION_LOOKS } from '../soil-looks';
import { islandPaint, type IslandPiece, type PieceLevel } from './piece';
import { boulder, lengths, rockSkin, type GridPoint } from './rock';

/** Pontos da volta, do pé de uma parede ao da outra. */
const ARCH = 11;
/** O preto que fica no lugar da boca enquanto o furo está fechado. */
const DARK = '#0b0a0a';
/** Largura da gola, por fora, de uma volta à seguinte. */
const HOOD_STEP = 1.6;

type Jitter = ReturnType<typeof jitterOf>;

/** Volta da rocha num corte: nunca entra no espaço que a colisão deixa livre. */
function archOf({ center, half, floor, roof, crown, z }: GrottoSection, jitter: Jitter, ring: number): Vector3[] {
  const rough = (k: number, much: number): number => much * jitter(ring, k, 7);
  const side = (dir: -1 | 1): Vector3[] => {
    const at = (out: number, y: number, k: number): Vector3 => v3(center + dir * (half + out), y, z + 0.5 * (jitter(ring, k, 8) - 0.5) * (k > 0 ? 1 : 0));
    const [a, b, c] = dir < 0 ? [1, 2, 3] : [9, 8, 7];
    return [at(0, floor, 0), at(0.1 + rough(a, BULGE - 0.1), floor + 0.3 * (roof - floor), a), at(0.06 + rough(b, BULGE - 0.06), floor + 0.68 * (roof - floor), b), at(0.02, roof + rough(c, 0.12), c)];
  };
  const [left, right] = [side(-1), side(1)];
  const high = (across: number, k: number): Vector3 => v3(center + across * half, roof + (crown - roof) * (1 - Math.abs(across)) + rough(k, 0.25), z + 0.5 * (jitter(ring, k, 8) - 0.5));
  return [...left, high(-0.5, 4), high(0, 5), high(0.5, 6), ...right.reverse()];
}

/** A volta da boca, a mesma por dentro e na gola. */
function mouthOf(sections: readonly GrottoSection[], hood: GrottoHood, jitter: Jitter): Vector3[] {
  const arch = archOf(sectionAt(sections, hood.mouth), jitter, 0);
  for (const p of arch) p.z = hood.mouth - hood.inward * LIP;
  return arch;
}

/** A gruta desenhada: por dentro, só no nível 0; a gola, nos dois primeiros. */
export function drawnGrotto(piece: GrottoPiece): IslandPiece {
  const { plan } = piece;
  const { sections, hoods } = plan;
  const { soils } = REGION_LOOKS[plan.region];
  const rock = islandPaint('islandRock', soils.rock!.color);
  // Por dentro, a rocha é úmida e mais fria.
  const inner = islandPaint('islandRock', new Color(soils.rock!.color).multiply(new Color('#e2e6ea')));
  const look = soils[plan.soil] ?? soils.sand!;
  const ground = islandPaint(look.surface, look.color);
  const jitters = hoods.map((_, h) => jitterOf(`${piece.id}/boca${h}`));
  const mouths = hoods.map((hood, h) => mouthOf(sections, hood, jitters[h]));

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    hoods.forEach((hood, h) => {
      buildHood(b, hood, mouths[h], rock, jitters[h]);
      if (level > 0) shutMouth(b, hood, mouths[h]);
    });
    const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
    plan.boulders.forEach(({ x, z, radius, y0, y1 }, k) => {
      const [dx, dz] = [x - piece.x, z - piece.z];
      boulder(b, v3(dx * cos + dz * sin, y0 - piece.y, dz * cos - dx * sin), radius, y1 - y0, level > 0 ? 5 : 7, jitterOf(`${piece.id}/pedra${k}`), rock);
    });
    if (level === 0) buildInside(b, plan, mouths, inner, ground, jitterOf(piece.id));
  };

  const sky = ({ x, y, z }: Vector3, n: Vector3): number => {
    const at = sectionAt(sections, z);
    // A folga cobre o pé dos dentes de pedra, que entra na parede.
    if (Math.abs(x - at.center) > at.half + BULGE + 0.2 || y > at.crown + 0.35 || y < at.floor - 0.3) return 1;
    let seen = 0;
    for (const { mouth, inward } of hoods) {
      const away = (z - mouth) * inward;
      if (away < -LIP) return 1;
      const { half, roof, floor } = sectionAt(sections, mouth);
      const size = Math.min(roof - floor, 2 * half);
      // Quem olha para a boca vê mais dela.
      seen += mouthLight(size, away) * (0.8 - 0.2 * n.z * inward);
    }
    return Math.min(1, seen);
  };
  return { ...piece, build, sky, cave: plan.wet ? caveOf(piece) : undefined };
}

/** A água de dentro, numa faixa reta que passa das paredes. */
function caveOf({ x, z, heading, plan: { sections, hoods } }: GrottoPiece): CaveWater {
  const { half, roof, floor } = sections[0];
  const wide = Math.max(...sections.map((section) => Math.abs(section.center) + section.half)) + 0.5;
  return { x: x - LIP * Math.sin(heading), z: z + LIP * Math.cos(heading), heading, length: 2 * LIP - sections[sections.length - 1].z, half: wide, size: Math.min(roof - floor, 2 * half), through: hoods.length > 1 };
}

/** Uma fila de pontos na ordem em que a face olha para fora, qualquer que seja o lado da boca. */
const facing = <T>(row: readonly T[], { inward }: GrottoHood): T[] => (inward < 0 ? [...row].reverse() : [...row]);

function buildInside(b: MeshBuilder, { sections, hoods }: GrottoPlan, mouths: readonly Vector3[][], rock: Paint, ground: Paint, jitter: Jitter): void {
  const rings = sections.map((section, i) => archOf(section, jitter, i));
  rings[0] = mouths[0];
  if (hoods.length > 1) rings[rings.length - 1] = mouths[1];
  const along = lengths(rings.map((ring, i) => v3(sections[i].center, sections[i].floor, ring[0].z)));
  const grid = rings.map((points, i): GridPoint[] => {
    // A textura parte do meio do teto, para não escorregar quando a gruta alarga.
    const arc = lengths(points);
    return points.map((p, k) => ({ p, uv: [along[i], arc[k] - arc[(ARCH - 1) / 2]] }));
  });
  rockSkin(b, grid, rock);

  const across = [-1, -0.4, 0.3, 1];
  const floor = sections.map(({ center, half, floor }, i) =>
    across.map((t, k): GridPoint => {
      // Na beira e nas pontas, reto, para encontrar as paredes e o fundo sem fresta.
      const edge = k === 0 || k === across.length - 1 || i === 0 || i === sections.length - 1;
      const p = v3(center + t * half, floor + (edge ? 0 : 0.04 * (jitter(i, k, 20) - 0.5)), rings[i][0].z);
      return { p, uv: [p.x, along[i]] };
    }),
  );
  rockSkin(b, floor.map((row) => [...row].reverse()), ground);

  if (hoods.length === 1) {
    const last = grid[grid.length - 1];
    const { center, floor: low, crown, half, z } = sections[sections.length - 1];
    const back = v3(center, low + 0.45 * (crown - low), z - 0.35 * Math.min(half, 2));
    for (let k = 0; k < ARCH; k++) b.tri(back, last[(k + 1) % ARCH].p, last[k].p, rock);
  }

  // Dentes de pedra encostados nas paredes, fora do espaço de quem anda.
  for (let i = 3; i < sections.length - 1; i += 2) {
    const section = sections[i];
    const side = jitter(i, 30) < 0.5 ? -1 : 1;
    const up = jitter(i, 31) < 0.45;
    const x = section.center + side * (section.half + 0.12);
    const height = 0.75 + 0.7 * jitter(i, 33);
    const from = up ? section.floor - 0.1 : section.roof + 0.15;
    b.cylinder(v3(x, from, section.z), v3(x - side * 0.05, from + (up ? height : -height), section.z), 0.22 + 0.16 * jitter(i, 32), 0.03, 5, rock);
  }
}

/** A gola por fora, na ordem da volta de dentro. */
function shellOf(hood: GrottoHood): readonly (readonly [across: number, y: number])[] {
  const { hole, outer } = hood;
  const right = [
    [0.5 * hole, hoodHeight(hood, 0.5 * hole)],
    [hole + 0.2, hoodHeight(hood, hole + 0.2)],
    [outer, hoodHeight(hood, outer)],
    [outer + HOOD_FOOT, hoodHeight(hood, outer + HOOD_FOOT)],
    [outer + 1.6 * HOOD_FOOT, -HOOD_ROOT],
  ] as const;
  return [...right.map(([x, y]) => [-x, y] as const).reverse(), [0, hoodHeight(hood, 0)], ...right];
}

function buildHood(b: MeshBuilder, hood: GrottoHood, mouth: readonly Vector3[], rock: Paint, jitter: Jitter): void {
  const { inward, length, center, floor } = hood;
  const front = hood.mouth - inward * LIP;
  // Gola grande, de gruta marinha, tem reentrâncias maiores.
  const rough = Math.min(2.2, hood.hole / 2);
  const count = Math.max(3, Math.round((length + LIP) / HOOD_STEP) + 1);
  const rings = Array.from({ length: count }, (_, i) =>
    shellOf(hood).map(([across, y], k) => {
      // Irregular só para fora, para a gola nunca deixar o furo à mostra.
      const out = i === count - 1 ? 0 : jitter(i, k, 1);
      const above = k > 2 && k < ARCH - 3;
      const depth = (i / (count - 1)) * (length + LIP) + (i > 0 && i < count - 1 ? 0.6 * (jitter(i, k, 2) - 0.5) : i === 0 ? -0.45 * (rough - 1) * jitter(i, k, 2) : 0);
      return v3(center + across + (above ? 0 : 0.25 * rough * out * Math.sign(across)), floor + y + (above ? 0.45 * rough * out : 0), front + inward * depth);
    }),
  );
  const steps = lengths(rings.map((ring) => ring[(ARCH - 1) / 2]));
  const skin = rings.map((ring, i) => {
    const arc = lengths(ring);
    return facing(ring.map((p, k): GridPoint => ({ p, uv: [steps[i], arc[k]] })), hood);
  });
  rockSkin(b, skin, rock);

  // Da beira da boca à da gola, com um lábio que avança um pouco.
  const [first] = rings;
  const arc = lengths(first);
  const lips = [0, 0.45, 1].map((t, row) =>
    facing(
      mouth.map((p, k): GridPoint => {
        const q = p.clone().lerp(first[k], t);
        if (row === 1) q.z -= inward * (0.2 + 0.3 * jitter(k, 3)) * hood.hole * 0.5;
        return { p: q, uv: [arc[k], t * p.distanceTo(first[k])] };
      }),
      hood,
    ),
  );
  rockSkin(b, lips, rock);

  // O degrau da soleira, enterrado.
  const sill = [first[0], first[ARCH - 1], mouth[ARCH - 1], mouth[0]];
  if (inward > 0) sill.reverse();
  b.quad(sill[0], sill[1], sill[2], sill[3], rock);
}

/** A face escura no lugar da boca, com o furo do terreno fechado. */
function shutMouth(b: MeshBuilder, { inward, center }: GrottoHood, mouth: readonly Vector3[]): void {
  const dark = islandPaint('islandRock', DARK);
  const middle = v3(center, (mouth[0].y + mouth[(ARCH - 1) / 2].y) / 2, mouth[0].z + inward * 0.25);
  for (let k = 0; k < ARCH; k++) {
    const [a, c] = inward < 0 ? [mouth[(k + 1) % ARCH], mouth[k]] : [mouth[k], mouth[(k + 1) % ARCH]];
    b.tri(middle, a, c, dark);
  }
}
