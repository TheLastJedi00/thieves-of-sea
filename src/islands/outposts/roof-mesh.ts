import type { Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import type { Part } from '../../outposts/parts';
import { WARES_DECALS } from '../../textures/wares-art';
import { jitter, picture, post, slab, strut, taper, type Lod } from './brush';
import { LOOKS, outpostPaint, shipPaint, type Look } from './looks';

/** Uma água: pontos da beira (`z` de fora) à cumeeira, na altura do alto do telhado. */
type Profile = readonly (readonly [z: number, y: number])[];

interface Gable {
  /** Meia largura na beira e na cumeeira: quando a de cima é maior, a empena avança. */
  readonly low: number;
  readonly high: number;
  readonly profile: Profile;
  readonly thick: number;
  readonly cover: Paint;
  readonly lining: Paint;
}

/** As duas águas, com espessura, beiral e o forro por baixo. */
export function gable(b: MeshBuilder, { low, high, profile, thick, cover, lining }: Gable, lod: Lod): void {
  const ridge = profile[profile.length - 1];
  const halfAt = (y: number): number => low + ((high - low) * (y - profile[0][1])) / (ridge[1] - profile[0][1]);
  for (const side of [-1, 1]) {
    let run = 0;
    for (let k = 0; k < profile.length - 1; k++) {
      const [[z0, y0], [z1, y1]] = [profile[k], profile[k + 1]];
      const [w0, w1, long] = [halfAt(y0), halfAt(y1), Math.hypot(z1 - z0, y1 - y0)];
      // De fora, a água de trás se vê do outro lado: a ordem dos cantos acompanha.
      const at = (x: number, y: number, z: number): Vector3 => v3(side * x, y, side * z);
      const corners = [at(-w0, y0, z0), at(w0, y0, z0), at(w1, y1, z1), at(-w1, y1, z1)];
      const uvs: UV[] = [[-w0, run], [w0, run], [w1, run + long], [-w1, run + long]];
      b.quad(corners[0], corners[1], corners[2], corners[3], cover, { uvs });
      if (lod > 0) {
        const under = corners.map((p) => p.clone().setY(p.y - thick));
        b.quad(under[3], under[2], under[1], under[0], lining, { uvs: [uvs[3], uvs[2], uvs[1], uvs[0]] });
        // As pontas, nas empenas.
        b.quad(corners[1], under[1], under[2], corners[2], cover, { uvs: [[0, run], [thick, run], [thick, run + long], [0, run + long]] });
        b.quad(under[0], corners[0], corners[3], under[3], cover, { uvs: [[thick, run], [0, run], [0, run + long], [thick, run + long]] });
        if (k === 0) b.quad(under[0], under[1], corners[1], corners[0], cover, { uvs: [[-w0, 0], [w0, 0], [w0, thick], [-w0, thick]] });
      }
      run += long;
    }
  }
}

/** Altura do telhado, por baixo, a `z` do meio. */
const undersideAt = (profile: Profile, thick: number, z: number): number => {
  for (let k = 0; k < profile.length - 1; k++) {
    const [[z0, y0], [z1, y1]] = [profile[k], profile[k + 1]];
    if (z <= z0 && z >= z1) return y0 + ((y1 - y0) * (z0 - z)) / (z0 - z1) - thick;
  }
  return profile[0][1] - thick;
};

/** A empena: a parede que sobe do beiral até o telhado. */
function gableWall(b: MeshBuilder, x: number, half: number, profile: Profile, thick: number, paint: Paint): void {
  const points: [number, number][] = [[half, undersideAt(profile, thick, half)], ...profile.slice(1).map(([z, y]): [number, number] => [z, y - thick])];
  const outline = [...points, ...points.slice(0, -1).reverse().map(([z, y]): [number, number] => [-z, y])];
  const foot = Math.min(0, ...outline.map(([, y]) => y));
  for (let k = 0; k < outline.length - 1; k++) {
    const [[z0, y0], [z1, y1]] = [outline[k], outline[k + 1]];
    const p = [v3(x, foot, z0), v3(x, foot, z1), v3(x, y1, z1), v3(x, y0, z0)];
    const uvs = p.map(({ y, z }): UV => [-z, y]);
    const flip = x < 0;
    b.quad(...((flip ? [p[1], p[0], p[3], p[2]] : p) as [Vector3, Vector3, Vector3, Vector3]), paint, { uvs: flip ? [uvs[1], uvs[0], uvs[3], uvs[2]] : uvs });
  }
}

/** Chaminé de quatro lados, com a gola e, acesa, o carvão em brasa no alto. */
export function chimney(b: MeshBuilder, x: number, z: number, [w0, w1]: readonly [number, number], y0: number, y1: number, body: Paint, collar: Paint, lod: Lod, lit = true): void {
  taper(b, [x, z], [w0, w0], [w1, w1], y0, y1, body);
  const rim = w1 + 0.16;
  if (lod > 0) post(b, x, z, rim, rim, y1 - 0.22, y1, collar, 'xXyzZ');
  const [half, out] = [w1 / 2 - 0.06, (lod > 0 ? rim : w1) / 2];
  for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
    if (lod > 0) b.quad(v3(x + ax * out, y1, z + az * out), v3(x + bx * out, y1, z + bz * out), v3(x + bx * half, y1, z + bz * half), v3(x + ax * half, y1, z + az * half), collar);
  }
  const inner = lod > 0 ? half : out;
  const coal = lit ? shipPaint('wares', '#ffffff', 'ember') : shipPaint('hullTar');
  const mouth = [v3(x - inner, y1 - 0.06, z + inner), v3(x + inner, y1 - 0.06, z + inner), v3(x + inner, y1 - 0.06, z - inner), v3(x - inner, y1 - 0.06, z - inner)] as const;
  if (lit) picture(b, mouth, WARES_DECALS.coals, coal);
  else b.quad(...mouth, coal);
}

/** O telhado de cada região, com o meio da base em zero e a cumeeira em X. */
export function buildRoof(b: MeshBuilder, look: Look, lod: Lod, { width: w, height: h, depth: d, shop }: Part): void {
  const [half, deep] = [w / 2, d / 2];
  const wall = half - 0.45;
  // A viga da frente, onde a loja é aberta.
  if (lod > 0) slab(b, [-wall, wall], [-0.22, 0.02], [-deep + 0.42, -deep + 0.62], look.beam, 'yzZ', true);

  if (look.region === 'palms') {
    const thick = 0.3;
    const profile: Profile = [[deep + 0.25, -0.05], [deep * 0.5, h * 0.42], [0, h]];
    gableWall(b, wall, deep - 0.4, profile, thick, look.wall);
    gableWall(b, -wall, deep - 0.4, profile, thick, look.wall);
    gable(b, { low: half, high: half + 0.55, profile, thick, cover: look.cover, lining: look.lining }, lod);
    b.cylinder(v3(-half - 0.6, h + 0.02, 0), v3(half + 0.6, h + 0.02, 0), 0.2, 0.2, [3, 5, 6][lod], look.ridge, lod > 0);
    if (lod === 0) return;
    // A franja da palha e as varas cruzadas nas pontas.
    const teeth = lod === 2 ? 18 : 10;
    for (const side of [-1, 1]) {
      for (let k = 0; k < teeth; k++) {
        const [x0, x1] = [-half + (w * k) / teeth, -half + (w * (k + 1)) / teeth];
        const z = side * (deep + 0.25);
        const tip = v3((x0 + x1) / 2 + 0.1 * jitter(k), -0.52 - 0.1 * jitter(k + 5 * side), z + 0.03 * side);
        const [p, q] = side > 0 ? [x0, x1] : [x1, x0];
        b.tri(tip, v3(q, -0.33, z), v3(p, -0.33, z), look.ridge, { uvs: [[tip.x, 0], [q, 0.2], [p, 0.2]] });
      }
      for (const lean of [-1, 1]) strut(b, v3(side * (half + 0.45), h - 0.45, lean * 0.5), v3(side * (half + 0.62), h + 0.6, -lean * 0.42), 0.09, look.beam);
    }
    return;
  }

  if (look.region === 'embers') {
    const thick = 0.1;
    const profile: Profile = [[deep, 0.1], [0, h]];
    for (const side of [-1, 1]) gableWall(b, side * wall, deep - 0.4, profile, thick, look.wall);
    gable(b, { low: half, high: half, profile, thick, cover: look.cover, lining: look.lining }, lod);
    // Juntas da chapa, com a cumeeira de ferro.
    if (lod > 0) {
      for (let x = -half + 0.05; x <= half; x += (w - 0.1) / (lod === 2 ? 8 : 5)) for (const side of [-1, 1]) strut(b, v3(x, 0.13, side * deep), v3(x, h + 0.02, 0), 0.07, look.iron, 3);
      slab(b, [-half - 0.05, half + 0.05], [h - 0.08, h + 0.06], [-0.18, 0.18], look.iron, 'xXYzZ', true);
    }
    chimney(b, shop === 'dyer' ? -1.5 : 1.5, 1.1, [1.15, 0.72], 0.1, h + 2.1, look.wall, look.quoin, lod);
    return;
  }

  if (look.region === 'crags') {
    const thick = 0.14;
    const profile: Profile = [[deep, 0.02], [0, h]];
    gable(b, { low: wall + 0.05, high: wall + 0.05, profile, thick, cover: look.cover, lining: look.lining }, lod);
    // Empenas de pedra em degraus, mais altas que o telhado.
    const steps = [3, 4, 5][lod];
    for (const side of [-1, 1]) {
      const [x0, x1] = [side * (wall + 0.2) - 0.24, side * (wall + 0.2) + 0.24];
      for (let k = 0; k < steps; k++) {
        const reach = (deep - 0.05) * (1 - k / steps) + 0.1;
        const [y0, y1] = [(h * k) / steps - 0.1, (h * (k + 1)) / steps + 0.28];
        slab(b, [x0, x1], [y0, y1], [-reach, reach], look.wall, 'xXzZ');
        if (lod > 0) slab(b, [x0 - 0.05, x1 + 0.05], [y1 - 0.1, y1], [-reach - 0.05, reach + 0.05], look.quoin, lod > 0 ? 'xXYyzZ' : 'Y');
      }
    }
    if (lod > 0) slab(b, [-wall, wall], [h - 0.06, h + 0.1], [-0.14, 0.14], look.ridge, 'YzZ', true);
    chimney(b, shop === 'dyer' ? -wall - 0.2 : wall + 0.2, 0, [0.75, 0.7], h, h + 1.25, look.quoin, look.wall, lod, false);
    return;
  }

  const thick = 0.16;
  const profile: Profile = [[deep, 0.02], [deep * 0.62, h * 0.3], [0, h]];
  for (const side of [-1, 1]) gableWall(b, side * wall, deep - 0.4, profile, thick, look.wall);
  gable(b, { low: half, high: half, profile, thick, cover: look.cover, lining: look.lining }, lod);
  b.cylinder(v3(-half, h, 0), v3(half, h, 0), 0.14, 0.14, [3, 5, 6][lod], look.ridge, lod > 0);
  // Uma peça de cada mar: a chaminé das Brasas, a palha das Palmeiras e a ardósia dos Rochedos.
  if (shop === 'grocer') chimney(b, 1.6, 0.9, [0.9, 0.62], 0.5, h + 1.5, LOOKS.embers.wall, LOOKS.embers.quoin, lod);
  else if (shop === 'dyer') {
    const straw = { low: 1.1, high: 1.35, profile: [[1.1, h - 0.2], [0, h + 1.15]] as Profile, thick: 0.2, cover: LOOKS.palms.cover, lining: look.lining };
    gable(b, straw, lod);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) post(b, sx * 0.85, sz * 0.7, 0.12, 0.12, h * 0.5, h + 0.2, LOOKS.palms.beam, 'xXzZ');
  } else {
    post(b, 0, 0, 1.3, 1.3, h - 0.9, h + 0.55, look.wall, 'xXzZ');
    if (lod > 0) for (const side of [-1, 1] as const) slab(b, [-0.28, 0.28], [h - 0.1, h + 0.42], [side * 0.67, side * 0.67], shipPaint('hullTar'), side < 0 ? 'z' : 'Z');
    taper(b, [0, 0], [1.75, 1.75], [0.05, 0.05], h + 0.5, h + 1.75, outpostPaint('roofTile', '#62768c'));
  }
}
