import { Color, Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { BULGE, HOOD_FOOT, HOOD_ROOT, hoodHeight, LIP, sectionAt, type GrottoHood, type GrottoPiece, type GrottoPlan, type GrottoSection, type GrottoShaft } from '../../world/pieces/grotto';
import { GLOW_REACH, HEAT } from '../../world/heat';
import type { LavaRun, Point } from '../../world/islands';
import { liveHeat, warmthOf } from '../../world/lava';
import type { RegionId } from '../../world/map';
import { jitterOf } from '../../world/pieces/jitter';
import { mouthLight, type CaveWater } from '../../ocean/cave-shade';
import type { SoilKind } from '../../world/soil';
import { REGION_LOOKS } from '../soil-looks';
import { islandPaint, type IslandPiece, type PieceLevel } from './piece';
import { boulder, lengths, rockSkin, type GridPoint } from './rock';

/** Pontos da volta, do pé de uma parede ao da outra. */
const ARCH = 11;
/** O preto que fica no lugar da boca enquanto o furo está fechado. */
const DARK = '#0b0a0a';
/** Largura da gola, por fora, de uma volta à seguinte. */
const HOOD_STEP = 1.6;

/** Solo de cuja rocha são as grutas de cada mar. */
const CAVE_ROCK: Readonly<Record<RegionId, SoilKind>> = { middle: 'rock', palms: 'rock', embers: 'basalt', crags: 'cliff' };
/** Quanto o fio de lava fica acima do piso, que é irregular, em metros. */
const LAVA_LIFT = 0.05;
/** Beira de uma claraboia: quanto passa do vão, para fora, e quanto sobe do terreno. */
const RIM = { out: 0.9, up: 0.16 } as const;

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
  const { sections, hoods, shafts, lava } = plan;
  const { soils } = REGION_LOOKS[plan.region];
  const { surface, color } = soils[CAVE_ROCK[plan.region]]!;
  const rock = islandPaint(surface, color);
  // Por dentro, a rocha é úmida e mais fria.
  const inner = islandPaint(surface, new Color(plan.stone ?? color).multiply(new Color('#e2e6ea')));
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
    shafts.forEach((shaft, k) => buildRim(b, plan, shaft, rock, jitterOf(`${piece.id}/claraboia${k}`), level));
    if (level === 0) buildInside(b, plan, mouths, inner, ground, jitterOf(piece.id));
  };

  /** Luz que desce por uma claraboia: a de quem está debaixo dela, e olha para cima, é a maior. */
  const from = ({ x0, x1, z0, z1, crown, low }: GrottoShaft, { x, y, z }: Vector3, n: Vector3): number => {
    const away = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
    if (y > crown - 0.1 && away < 0.4) return 0.5 + 0.5 * Math.min(1, (y - crown) / Math.max(1, low - crown));
    return ((0.62 + 0.38 * n.y) * 0.85) / ((1 + (away / 1.6) ** 2) * (1 + Math.max(0, low - crown) / 14));
  };
  const sky = ({ x, y, z }: Vector3, n: Vector3): number => {
    const at = sectionAt(sections, z);
    // A folga cobre o pé dos dentes de pedra, que entra na parede.
    let seen = shafts.reduce((sum, shaft) => sum + from(shaft, { x, y, z } as Vector3, n), 0);
    if (y > at.crown + 0.35 && shafts.some(({ x0, x1, z0, z1, low }) => y < low && x > x0 - 0.3 && x < x1 + 0.3 && z > z0 - 0.3 && z < z1 + 0.3)) return Math.min(1, seen);
    if (Math.abs(x - at.center) > at.half + BULGE + 0.2 || y > at.crown + 0.35 || y < at.floor - 0.3) return 1;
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
  /** Pregas acesas só na malha do fio; na rocha em volta, o clarão, também pela altura. */
  const heat = lava
    ? ({ x, y, z }: Vector3): number => {
        const above = y - sectionAt(sections, z).floor;
        const live = liveHeat([lava], x, z);
        if (live > 0 && above > 0.7 * LAVA_LIFT && above < 0.1) return live;
        const { warm, steam } = HEAT;
        const flat = warmthOf([lava], x, z, GLOW_REACH.piece);
        const away = flat > 0 ? (GLOW_REACH.piece * (warm - flat)) / (warm - steam) : GLOW_REACH.piece;
        const reach = Math.hypot(Math.max(0, away), Math.max(0, above));
        return reach < GLOW_REACH.piece ? warm - ((warm - steam) * reach) / GLOW_REACH.piece : 0;
      }
    : undefined;
  return { ...piece, build, sky, heat, cave: plan.wet ? caveOf(piece) : undefined };
}

/** A água de dentro, numa faixa reta que passa das paredes. */
function caveOf({ x, z, heading, plan: { sections, hoods } }: GrottoPiece): CaveWater {
  const { half, roof, floor } = sections[0];
  const wide = Math.max(...sections.map((section) => Math.abs(section.center) + section.half)) + 0.5;
  return { x: x - LIP * Math.sin(heading), z: z + LIP * Math.cos(heading), heading, length: 2 * LIP - sections[sections.length - 1].z, half: wide, size: Math.min(roof - floor, 2 * half), through: hoods.length > 1 };
}

/** Uma fila de pontos na ordem em que a face olha para fora, qualquer que seja o lado da boca. */
const facing = <T>(row: readonly T[], { inward }: GrottoHood): T[] => (inward < 0 ? [...row].reverse() : [...row]);

function buildInside(b: MeshBuilder, { sections, hoods, shafts, lava, shards }: GrottoPlan, mouths: readonly Vector3[][], rock: Paint, ground: Paint, jitter: Jitter): void {
  const rings = sections.map((section, i) => archOf(section, jitter, i));
  rings[0] = mouths[0];
  if (hoods.length > 1) rings[rings.length - 1] = mouths[1];
  const along = lengths(rings.map((ring, i) => v3(sections[i].center, sections[i].floor, ring[0].z)));
  const grid = rings.map((points, i): GridPoint[] => {
    // A textura parte do meio do teto, para não escorregar quando a gruta alarga.
    const arc = lengths(points);
    return points.map((p, k) => ({ p, uv: [along[i], arc[k] - arc[(ARCH - 1) / 2]] }));
  });
  const under = (i: number): boolean => shafts.some(({ z0, z1 }) => sections[i].z < z1 + 1e-6 && sections[i + 1].z > z0 - 1e-6);
  rockSkin(b, grid, rock, false, (i, j) => (j === 4 || j === 5) && under(i));
  shafts.forEach((shaft) => {
    const open = sections.flatMap(({ z }, i) => (z < shaft.z1 + 1e-6 && z > shaft.z0 - 1e-6 ? [i] : []));
    // A volta do vão, com cada ponto do teto e o dele na beira reta do terreno.
    const [first, last] = [open[0], open[open.length - 1]];
    const mid = (shaft.x0 + shaft.x1) / 2;
    const loop: [Vector3, number, number][] = [
      [rings[first][4], shaft.x0, shaft.z1], [rings[first][5], mid, shaft.z1],
      ...open.map((i): [Vector3, number, number] => [rings[i][6], shaft.x1, i === first ? shaft.z1 : i === last ? shaft.z0 : sections[i].z]),
      [rings[last][5], mid, shaft.z0],
      ...open.slice(1).reverse().map((i): [Vector3, number, number] => [rings[i][4], shaft.x0, i === last ? shaft.z0 : sections[i].z]),
    ];
    const low = loop.map(([p]) => p);
    const high = loop.map(([, x, z], k) => v3(x, shaft.low - 0.25 - 0.3 * jitter(k, 41), z));
    const middle = low.map((p, k) => p.clone().lerp(high[k], 0.5).add(v3((p.x < mid ? -1 : 1) * 0.3 * jitter(k, 42), 0, 0)));
    const rows = [low, middle, high].map((row) => [...row, row[0]]);
    const arc = lengths(rows[2]);
    rockSkin(b, rows.map((row) => row.map((p, k): GridPoint => ({ p, uv: [arc[k], p.y] }))).reverse(), rock, true);
  });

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

  if (lava) buildThread(b, lava, (z) => sectionAt(sections, z).floor);

  // Dentes de pedra encostados nas paredes, fora do espaço de quem anda e do fio de lava.
  for (let i = 3; i < sections.length - 1; i += shards ? 1 : 2) {
    const section = sections[i];
    const side = jitter(i, 30) < 0.5 ? -1 : 1;
    if (shards) {
      buildShards(b, section, side, jitter, i);
      continue;
    }
    const up = jitter(i, 31) < 0.45;
    const x = section.center + side * (section.half + 0.12);
    const height = 0.75 + 0.7 * jitter(i, 33);
    const from = up ? section.floor - 0.1 : section.roof + 0.15;
    b.cylinder(v3(x, from, section.z), v3(x - side * 0.05, from + (up ? height : -height), section.z), 0.22 + 0.16 * jitter(i, 32), 0.03, 5, rock);
  }
}

/** Vidro vulcânico, do corpo à beira lascada. */
const GLASS = ['#3a3352', '#6a6390', '#a49dcc'] as const;

/** Lâminas de três faces que saem do pé da parede, ou do teto, inclinadas para dentro. */
function buildShards(b: MeshBuilder, { center, half, floor, roof, z }: GrottoSection, side: -1 | 1, jitter: Jitter, i: number): void {
  const up = jitter(i, 31) < 0.7;
  for (let k = 0; k < 3; k++) {
    const x = center + side * (half + 0.16);
    const [from, reach] = [up ? floor - 0.1 : roof + 0.2, (up ? 1 : -0.7) * (0.6 + 1.1 * jitter(i, k, 33))];
    const along = z + 0.45 * (k - 1);
    const lean = 0.35 * (jitter(i, k, 34) - 0.5);
    b.cylinder(v3(x, from, along), v3(x - side * 0.1, from + reach, along + lean), 0.2 - 0.03 * k, 0.015, 3, islandPaint('basalt', GLASS[Math.floor(3 * jitter(i, k, 35))]));
  }
}

/** O fio de lava: uma faixa pelos pontos da linha, com o meio mais quente, e as pontas redondas. */
function buildThread(b: MeshBuilder, { points, width }: LavaRun, floorAt: (z: number) => number): void {
  const paint = islandPaint('lavaFlow', REGION_LOOKS.embers.soils.lava!.color);
  const place = ([x, z]: Point): Vector3 => v3(x, floorAt(z) + LAVA_LIFT, z);
  const uv = ([x, z]: Point): UV => [x, z];
  const tri = (p: Point, q: Point, r: Point): void => b.tri(place(p), place(q), place(r), paint, { uvs: [uv(p), uv(q), uv(r)] });
  const toward = (i: number): Point => {
    const [from, to] = [points[Math.max(0, i)], points[Math.min(points.length - 1, i + 1)]];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  };
  const rows = points.map(([x, z], i): readonly [Point, Point, Point] => {
    const [a, c] = [toward(Math.max(0, i - 1)), toward(Math.min(points.length - 2, i))];
    const [nx, nz] = [-(a[1] + c[1]), a[0] + c[0]];
    // Na quina, a beira vai até o encontro das duas.
    const out = width / (nx * -c[1] + nz * c[0]);
    return [[x + (nx * out) / 2, z + (nz * out) / 2], [x, z], [x - (nx * out) / 2, z - (nz * out) / 2]];
  });
  for (let i = 1; i < rows.length; i++) {
    for (const k of [0, 1]) {
      const [p, q, r, s] = [rows[i - 1][k], rows[i][k], rows[i][k + 1], rows[i - 1][k + 1]];
      tri(p, q, r);
      tri(p, r, s);
    }
  }
  for (const [i, out] of [[0, -1], [rows.length - 1, 1]] as const) {
    const [dx, dz] = toward(out < 0 ? 0 : rows.length - 2);
    const [x, z] = points[i];
    const rim = Array.from({ length: 5 }, (_, k): Point => {
      const turn = (Math.PI * k) / 4;
      const [side, ahead] = [Math.cos(turn) * (width / 2), Math.sin(turn) * (width / 2) * out];
      return [x - dz * side + dx * ahead, z + dx * side + dz * ahead];
    });
    for (let k = 0; k < 4; k++) {
      if (out < 0) tri([x, z], rim[k], rim[k + 1]);
      else tri([x, z], rim[k + 1], rim[k]);
    }
  }
}

/** A beira de uma claraboia no terreno: um cordão baixo de rocha, que esconde o recorte. Com o furo fechado, uma tampa escura. */
function buildRim(b: MeshBuilder, { ground }: GrottoPlan, { x0, x1, z0, z1, low }: GrottoShaft, rock: Paint, jitter: Jitter, level: PieceLevel): void {
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const base = [[x0, z1], [cx, z1], [x1, z1], [x1, cz], [x1, z0], [cx, z0], [x0, z0], [x0, cz]];
  const row = (out: number, up: number, rough: number, tag: number): Vector3[] =>
    base.map(([x, z], k) => {
      const more = out + (out > 0.3 ? 0.5 * jitter(k, tag) : 0);
      const [px, pz] = [x + Math.sign(x - cx) * more, z + Math.sign(z - cz) * more];
      // Num barranco, o cordão entra na terra em vez de subir por ela em ponta.
      return v3(px, Math.min(ground(px, pz), ground(x, z) + 0.4 * more) + up + rough * jitter(k, tag, 1), pz);
    });
  const foot = base.map(([x, z], k) => v3(x, Math.min(ground(x, z), low) - 0.6 - 0.2 * jitter(k, 9), z));
  const rows = [row(RIM.out, -0.3, 0, 1), row(0.45, RIM.up, 0.14, 2), row(-0.12, RIM.up, 0.1, 3), foot].map((ring) => [...ring, ring[0]]);
  const arc = lengths(rows[1]);
  let rise = 0;
  const grid = rows.map((ring, i) => {
    if (i > 0) rise += ring[0].distanceTo(rows[i - 1][0]);
    return ring.map((p, k): GridPoint => ({ p, uv: [arc[k], rise] }));
  });
  rockSkin(b, grid, rock, true);
  if (level === 0) return;
  const lip = rows[2];
  const middle = lip.slice(0, 8).reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(8);
  for (let k = 0; k < 8; k++) b.tri(middle, lip[k], lip[k + 1], islandPaint('islandRock', DARK));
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
