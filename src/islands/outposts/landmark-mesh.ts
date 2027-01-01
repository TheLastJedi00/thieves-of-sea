import { Color, Matrix4 } from 'three';
import { v3, type MeshBuilder, type Paint } from '../../core/mesh-builder';
import type { Outpost } from '../../outposts/outposts';
import type { LandmarkKind, Part } from '../../outposts/parts';
import { WARES_DECALS } from '../../textures/wares-art';
import { front, jitter, post, slab, strut, taper } from './brush';
import { ensign, type Canvas } from './kit-mesh';
import { outpostPaint, SEA_COLORS, shipPaint } from './looks';
import { chimney, gable } from './roof-mesh';

/** Onde a roda do moinho gira, no espaço dele: o cubo, com o eixo em -Z. */
export const MILL_HUB = { y: 9, z: -2.9, reach: 4.6 } as const;

/** Quanto a chaminé torta `n` (-1, 0 ou 1) se desvia para o lado, da base (0) à boca (1). */
const bendOf = (n: number, t: number): number => [0.9, -0.75, 1.15][n + 1] * (Math.sin(Math.PI * 1.15 * t) + 0.55 * t * t);
const chimneyTop = (n: number, h: number): number => h - 1.5 * Math.abs(n) - 0.5 * (n + 1);

type Draw = (canvas: Canvas, part: Part) => void;
const ROPE = shipPaint('trim', '#a08458');
const GOLD = shipPaint('trim', '#d8a03c');
const DARK = shipPaint('hullTar', '#8a7a70');
const SLATE = outpostPaint('roofTile', '#62768c');
const shade = ({ layer, tint }: Paint, by: number): Paint => ({ layer, tint: new Color(tint.r * by, tint.g * by, tint.b * by) });

const DRAW: Record<LandmarkKind, Draw> = {
  /** Torre caiada com arco embaixo, campanário aberto, agulha de ardósia e as bandeiras dos três mares. */
  bellTower({ b, flying, look, lod }, { width: w, height: h }) {
    const [x, belfry, top] = [w / 2, h - 5.6, h - 3.2];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(b, sx * (x - 0.35), sz * (x - 0.35), 0.7, 0.7, 0, 3.2, look.quoin, 'xXzZ');
    // O arco: um fecho em degraus sobre os pilares, e o teto escuro.
    if (lod > 0) for (let k = 0; k < 4; k++) b.with(quarter(k), () => {
      for (const side of [-1, 1]) b.tri(v3(side * (x - 0.7), 2.3, x - 0.02), v3(side < 0 ? 0 : x - 0.7, 3.2, x - 0.02), v3(side < 0 ? -(x - 0.7) : 0, 3.2, x - 0.02), look.wall);
    });
    slab(b, [-x, x], [3.2, belfry], [-x, x], look.wall, 'xXzZ');
    slab(b, [-x, x], [3.2, 3.3], [-x, x], shade(look.wall, 0.3), 'y');
    for (const y of [3.2, belfry]) slab(b, [-x - 0.15, x + 0.15], [y, y + 0.3], [-x - 0.15, x + 0.15], look.quoin, 'xXYyzZ');
    if (lod > 0) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) {
        const long = k % 2 ? 0.35 : 0.6;
        const [y0, y1] = [3.55 + ((belfry - 3.6) * k) / 4, 3.5 + ((belfry - 3.6) * (k + 0.8)) / 4];
        post(b, sx * (x + 0.03 - long / 2), sz * (x + 0.03 - long / 2), long, long, y0, y1, look.quoin, 'xXzZ');
      }
      // Seteiras nas quatro faces.
      for (let k = 0; k < 4; k++) b.with(quarter(k), () => {
        slab(b, [-0.3, 0.3], [5, 6.3], [x + 0.03, x + 0.03], DARK, 'Z');
        slab(b, [-0.45, 0.45], [4.85, 5], [x, x + 0.16], look.quoin, 'xXYyZ');
      });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(b, sx * (x - 0.3), sz * (x - 0.3), 0.6, 0.6, belfry + 0.3, top, look.wall, 'xXzZ');
    // O sino, com a viga.
    slab(b, [-x + 0.2, x - 0.2], [top - 0.35, top - 0.15], [-0.1, 0.1], look.beam, 'xXYyzZ');
    const sides = 5 + 2 * lod;
    b.cylinder(v3(0, top - 1.15, 0), v3(0, top - 0.55, 0), 0.46, 0.34, sides, GOLD);
    b.cylinder(v3(0, top - 1.4, 0), v3(0, top - 1.15, 0), 0.68, 0.46, sides, GOLD);
    b.cylinder(v3(0, top - 0.55, 0), v3(0, top - 0.35, 0), 0.34, 0.1, sides, GOLD);
    taper(b, [0, 0], [w + 0.9, w + 0.9], [w * 0.52, w * 0.52], top, top + 1.1, SLATE);
    taper(b, [0, 0], [w * 0.52, w * 0.52], [0, 0], top + 1.1, h + 0.6, SLATE);
    slab(b, [-x - 0.45, x + 0.45], [top - 0.1, top], [-x - 0.45, x + 0.45], look.beam, 'xXyzZ');
    // As três bandeiras, em hastes inclinadas para fora.
    for (const [sx, sz, color] of [[-1, 0, SEA_COLORS.palms], [1, 0, SEA_COLORS.embers], [0, -1, SEA_COLORS.crags]] as const) {
      const [from, tip] = [v3(sx * x, belfry + 0.1, sz * x), v3(sx * (x + 1.7), belfry + 2, sz * (x + 1.7))];
      strut(b, from, tip, 0.09, look.beam, lod ? 4 : 3);
      ensign(flying, lod, tip, 2, 1.3, [shipPaint('cloth', color, 'cloth'), shipPaint('cloth', '#fff3d6', 'cloth')]);
    }
  },

  /** Quatro pernas abertas, um varandim e um chapéu largo de palha. */
  thatchLookout({ b, flying, look, lod }, { width: w, height: h }) {
    const [x, floor, eaves] = [w / 2, h - 5.2, h - 2.9];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [foot, head] = [v3(sx * (x - 0.13), 0, sz * (x - 0.13)), v3(sx * (x - 0.3), eaves + 0.2, sz * (x - 0.3))];
      b.cylinder(foot, head, 0.17, 0.11, 4 + lod, look.pole);
    }
    // Contraventos em X, a partir da altura em que não se bate a cabeça.
    for (let k = 0; k < 4; k++) b.with(quarter(k), () => {
      for (const side of [-1, 1]) strut(b, v3(side * (x - 0.15), 2.4, x - 0.15), v3(-side * (x - 0.25), floor - 0.3, x - 0.24), 0.1, look.beam, lod ? 4 : 3);
      slab(b, [-x + 0.1, x - 0.1], [2.2, 2.34], [x - 0.24, x - 0.1], look.beam, 'YyzZ', true);
    });
    slab(b, [-x - 0.35, x + 0.35], [floor, floor + 0.2], [-x - 0.35, x + 0.35], look.deck, 'xXYyzZ', true);
    const rail = x + 0.25;
    for (let k = 0; k < 4; k++) b.with(quarter(k), () => {
      slab(b, [-rail, rail], [floor + 1.05, floor + 1.15], [rail - 0.05, rail + 0.05], look.beam, 'YyzZ', true);
      if (lod > 0) for (let i = 0; i < 8; i++) slab(b, [-rail + (2 * rail * i) / 8, -rail + (2 * rail * i) / 8 + 0.07], [floor + 0.2, floor + 1.05], [rail - 0.03, rail + 0.03], look.pole, 'xXzZ');
      else slab(b, [-rail, rail], [floor + 0.2, floor + 1.05], [rail, rail], shade(look.pole, 0.7), 'Z', true);
    });
    hat(b, look.cover, look.lining, lod ? 8 + 2 * lod : 6, [[x + 1.5, eaves - 0.5], [x * 0.75, eaves + 1.35], [0, h + 0.9]]);
    if (lod > 0) {
      const count = 16 + 8 * lod;
      for (let k = 0; k < count; k++) {
        const at = (n: number, r: number, y: number) => v3(r * Math.cos((2 * Math.PI * n) / count), y, -r * Math.sin((2 * Math.PI * n) / count));
        b.tri(at(k, x + 1.48, eaves - 0.48), at(k + 0.5, x + 1.56, eaves - 0.85 - 0.12 * jitter(k)), at(k + 1, x + 1.48, eaves - 0.48), look.ridge);
      }
    }
    b.cylinder(v3(0, h + 0.5, 0), v3(0, h + 3.2, 0), 0.07, 0.04, 4, look.pole);
    ensign(flying, lod, v3(0, h + 3.1, 0), 1.9, 1.1, look.cloth);
  },

  /** Uma garça de bico comprido, pousada num poste entalhado, de perfil para quem chega pelo mar. */
  carvedHeron({ b, lod }, { height: h, width: w }) {
    const wood = shipPaint('trim', '#b08a5c');
    const [pale, wing, beak] = [shipPaint('trim', '#f4e6c8'), shipPaint('trim', '#5f97a0'), shipPaint('trim', '#e08a34')];
    const perch = h - 4.6;
    const sides = [5, 6, 8][lod];
    for (const [size, y0, y1] of [[w + 0.5, 0, 0.3], [w, 0.3, 0.6]]) post(b, 0, 0, size, size, y0, y1, outpostPaint('outpostWall', '#cbb89a'), 'xXYzZ');
    // Anéis pintados no poste, mais grossos que ele.
    const rings = [0.6, 1.5, 2.6, 3.9, perch - 0.6, perch];
    for (let k = 0; k < rings.length - 1; k++) b.cylinder(v3(0, rings[k], 0), v3(0, rings[k + 1], 0), k % 2 ? 0.27 : 0.33, k % 2 ? 0.27 : 0.25, sides, k % 2 ? wing : wood, 'to');
    b.cylinder(v3(0, perch - 0.05, 0), v3(0, perch + 0.18, 0), 0.5, 0.62, sides, wood, true);
    // Pernas, uma dobrada; corpo, pescoço em S, cabeça, bico e penacho. O bico aponta para -X.
    strut(b, v3(0.05, perch + 0.15, 0.1), v3(0.15, perch + 1.35, 0.1), 0.1, beak);
    strut(b, v3(-0.35, perch + 0.85, -0.12), v3(0.15, perch + 1.35, -0.12), 0.09, beak);
    strut(b, v3(-0.35, perch + 0.85, -0.12), v3(0.1, perch + 0.5, -0.12), 0.08, beak);
    const limb = (points: readonly (readonly [number, number, number])[], paint: Paint): void => {
      for (let k = 0; k < points.length - 1; k++) b.cylinder(v3(points[k][0], perch + points[k][1], 0), v3(points[k + 1][0], perch + points[k + 1][1], 0), points[k][2], points[k + 1][2], sides, paint);
    };
    limb([[1.75, 0.95, 0.05], [1.05, 1.35, 0.4], [0.25, 1.75, 0.58], [-0.4, 2.1, 0.42], [-0.72, 2.5, 0.2]], pale);
    limb([[-0.72, 2.5, 0.2], [-0.55, 3.05, 0.16], [-0.2, 3.45, 0.15], [-0.3, 3.95, 0.17], [-0.62, 4.15, 0.24], [-0.95, 4.1, 0.12]], pale);
    limb([[-0.92, 4.11, 0.11], [-2.35, 3.85, 0.015]], beak);
    limb([[-0.5, 4.25, 0.12], [0.45, 4.1, 0.01]], wing);
    // As asas fechadas.
    for (const side of [-1, 1]) {
      const at = (x: number, y: number, z: number) => v3(x, perch + y, side * z);
      const [p, q, r, s] = [at(-0.35, 2.25, 0.5), at(0.1, 1.5, 0.66), at(1.95, 0.75, 0.2), at(0.85, 1.85, 0.5)];
      if (side > 0) b.quad(p, q, r, s, wing);
      else b.quad(s, r, q, p, wing);
    }
  },

  /** Três casas de palha em fila sobre a água, a do meio mais alta. */
  stiltRow({ b, flying, look, lod }, { width: w, height: h, depth: d }) {
    for (const n of [-1, 0, 1]) b.with(move(n * (w / 3), 0, 0), () => {
      const [floor, wall, top] = [2.4, h - 0.4 + (n === 0 ? 0.5 : 0), h + 2 + (n === 0 ? 1 : 0)];
      slab(b, [-2.1, 2.1], [floor, floor + 0.2], [-d / 2 - 0.2, d / 2 + 0.2], look.deck, 'xXYyzZ', true);
      slab(b, [-1.6, 1.6], [floor + 0.2, wall], [-d / 2 + 0.45, d / 2 - 0.45], look.wall, 'xXzZ');
      if (lod > 0) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(b, sx * 1.6, sz * (d / 2 - 0.45), 0.16, 0.16, floor + 0.2, wall, look.beam, 'xXzZ');
        for (const side of [-1, 1] as const) {
          slab(b, [-0.45, 0.45], [floor + 0.2, floor + 1.9], [side * (d / 2 - 0.42), side * (d / 2 - 0.42)], DARK, side < 0 ? 'z' : 'Z');
          slab(b, [-2.1, 2.1], [floor + 0.9, floor + 0.98], [side * (d / 2 + 0.15) - 0.04, side * (d / 2 + 0.15) + 0.04], look.beam, 'YyzZ', true);
          for (const x of [-2.02, -1, 1, 2.02]) slab(b, [x - 0.04, x + 0.04], [floor + 0.2, floor + 0.9], [side * (d / 2 + 0.15) - 0.03, side * (d / 2 + 0.15) + 0.03], look.pole, 'xXzZ');
        }
      }
      const profile = [[d / 2 + 0.45, wall - 0.35], [d / 4, wall + (top - wall) * 0.42], [0, top]] as const;
      gable(b, { low: 2.15, high: 2.6, profile, thick: 0.25, cover: look.cover, lining: look.lining }, lod);
      for (const side of [-1, 1]) {
        const at = (z: number, y: number) => v3(side * 1.6, y, side * z);
        b.tri(at(d / 2 - 0.45, wall), at(-d / 2 + 0.45, wall), at(0, top - 0.45), look.wall);
        for (const lean of [-1, 1]) if (lod > 0) strut(b, v3(side * 2.45, top - 0.45, lean * 0.4), v3(side * 2.65, top + 0.55, -lean * 0.36), 0.09, look.beam);
      }
      b.cylinder(v3(-2.65, top, 0), v3(2.65, top, 0), 0.17, 0.17, 4 + lod, look.ridge, lod > 0);
    });
    // Passarelas entre as casas.
    for (const side of [-1, 1]) slab(b, [side * (w / 6) - 0.65, side * (w / 6) + 0.65], [2.4, 2.55], [-0.5, 0.5], look.deck, 'yYzZ', true);
    const mast = h + 3;
    b.cylinder(v3(0, mast - 0.2, 0), v3(0, mast + 2.6, 0), 0.07, 0.04, 4, look.pole);
    ensign(flying, lod, v3(0, mast + 2.5, 0), 1.8, 1, look.cloth);
  },

  /** Oficina baixa de lava, com a boca da fornalha acesa e uma chaminé grossa. */
  forge({ b, look, lod }, { width: w, height: h, depth: d }) {
    const [x, z] = [w / 2, d / 2];
    taper(b, [0, 0], [w, d], [w - 0.5, d - 0.5], 0, 2.7, look.wall);
    slab(b, [-x - 0.05, x + 0.05], [2.7, 3.05], [-z - 0.05, z + 0.05], look.quoin, 'xXYyzZ');
    taper(b, [0, 0], [w + 0.5, d + 0.5], [1.9, 1.9], 3.05, 4.3, look.cover);
    chimney(b, w / 4, d / 4, [2.3, 1.35], 3, h, look.wall, look.quoin, lod);
    for (const y of [5.2, 7.4]) post(b, w / 4, d / 4, 2.35 - 0.12 * y + 0.35, 2.35 - 0.12 * y + 0.35, y, y + 0.28, look.iron);
    // A boca, na frente: fundo em brasa, batentes, verga e o beiço de pedra.
    front(b, 0, 0.72, -z - 0.03, 1.5, 1.3, -1, WARES_DECALS.coals, shipPaint('wares', '#ffffff', 'ember'));
    for (const side of [-1, 1]) slab(b, [side * 0.95 - 0.22, side * 0.95 + 0.22], [0, 2.1], [-z - 0.25, -z + 0.5], look.quoin, 'xXYz');
    slab(b, [-1.25, 1.25], [2, 2.45], [-z - 0.3, -z + 0.6], look.quoin, 'xXYyz', true);
    slab(b, [-0.75, 0.75], [0.3, 0.72], [-z - 0.3, -z + 0.4], look.quoin, 'Yz', true);
    if (lod === 0) return;
    // Seteiras acesas dos lados, e a bigorna sobre o cepo.
    for (const side of [-1, 1] as const) slab(b, [side * (x - 0.1), side * (x - 0.1)], [1.1, 1.7], [-0.5, 0.5], shipPaint('tackle', '#ff8a3c', 'ember'), side < 0 ? 'x' : 'X');
    for (let k = 0; k < 4; k++) post(b, (k % 2 ? 1 : -1) * (x - 0.1), (k < 2 ? 1 : -1) * (z - 0.1), 0.55, 0.55, 0, 2.7, look.quoin, 'xXzZ');
  },

  /** Três chaminés tortas, cada uma para um lado, com a boca em brasa. */
  crookedChimneys({ b, look, lod }, { width: w, height: h, depth: d }) {
    for (const n of [-1, 0, 1]) {
      const tall = chimneyTop(n, h);
      const x0 = n * (w / 2 - d / 2);
      const tiers = 5;
      const centre = (t: number): number => x0 + bendOf(n, t);
      const size = (t: number): number => d * 0.9 * (1 - 0.42 * t);
      for (let k = 0; k < tiers; k++) {
        const [t0, t1] = [k / tiers, (k + 1) / tiers];
        b.cylinder(v3(centre(t0), tall * t0, 0), v3(centre(t1), tall * t1, 0), size(t0) * 0.58, size(t1) * 0.58, [5, 6, 8][lod], k % 2 ? look.quoin : look.wall);
        if (lod > 0 && k > 0) b.cylinder(v3(centre(t0), tall * t0 - 0.12, 0), v3(centre(t0), tall * t0 + 0.12, 0), size(t0) * 0.66, size(t0) * 0.66, [5, 6, 8][lod], look.iron, true);
      }
      const r = size(1) * 0.58;
      b.cylinder(v3(centre(1), tall - 0.1, 0), v3(centre(1), tall + 0.3, 0), r + 0.18, r + 0.12, [5, 6, 8][lod], look.quoin, 'from');
      const coal = shipPaint('wares', '#ffffff', 'ember');
      const [u, v] = [(WARES_DECALS.coals.x + 16) / 64, (WARES_DECALS.coals.y + 16) / 64];
      const count = [5, 6, 8][lod];
      for (let k = 0; k < count; k++) {
        const at = (i: number, r: number) => v3(centre(1) + r * Math.cos((2 * Math.PI * i) / count), tall + (r ? 0.3 : 0.85), -r * Math.sin((2 * Math.PI * i) / count));
        const uv = (i: number): [number, number] => [u + 0.24 * Math.cos((2 * Math.PI * i) / count), v + 0.24 * Math.sin((2 * Math.PI * i) / count)];
        b.tri(at(0, 0), at(k, r + 0.1), at(k + 1, r + 0.1), coal, { uvs: [[u, v], uv(k), uv(k + 1)] });
      }
    }
    // As fornalhas, abertas para a frente.
    for (const n of [-1, 0, 1]) {
      const x = n * (w / 2 - d / 2);
      front(b, x, 0.35, -d * 0.62, 0.8, 0.8, -1, WARES_DECALS.coals, shipPaint('wares', '#ffffff', 'ember'));
      for (const side of [-1, 1]) slab(b, [x + side * 0.52 - 0.14, x + side * 0.52 + 0.14], [0, 1.15], [-d * 0.66, -d * 0.3], look.quoin, 'xXz');
      slab(b, [x - 0.66, x + 0.66], [1.15, 1.4], [-d * 0.68, -d * 0.3], look.quoin, 'xXYyz', true);
      slab(b, [x - 0.38, x + 0.38], [0, 0.35], [-d * 0.66, -d * 0.3], look.quoin, 'Yz', true);
    }
    // O fole que liga as três, baixo.
    slab(b, [-w / 2 + 0.9, w / 2 - 0.9], [0, 1.15], [-0.55, 0.55], look.quoin, 'YzZ', true);
  },

  /** Moinho vermelho de oito lados, com quatro pás de pano. */
  pigmentMill({ b, spinning, look, lod }, { width: w, height: h }) {
    const red = outpostPaint('outpostWall', '#c04434');
    const r = (w / 2) * 1.06;
    const eight = { around: 16 };
    b.cylinder(v3(0, 0, 0), v3(0, 0.9, 0), r, r * 0.97, 8, look.quoin, 'to', eight);
    b.cylinder(v3(0, 0.9, 0), v3(0, h - 3.4, 0), r * 0.93, r * 0.68, 8, red, false, { around: 14 });
    b.cylinder(v3(0, h - 3.5, 0), v3(0, h - 3.2, 0), r * 0.84, r * 0.84, 8, look.quoin, true);
    b.cylinder(v3(0, h - 3.2, 0), v3(0, h - 1.9, 0), r * 0.64, r * 0.6, 8, red, false, { around: 8.5 });
    hat(b, shipPaint('hullPaint', '#7a4636'), look.lining, 8, [[r * 0.84, h - 2], [0, h + 0.3]]);
    // Porta, janelas e o pó vermelho que escorre do vão.
    slab(b, [-0.55, 0.55], [0, 2], [-r * 0.97, -r * 0.88], look.beam, 'xXYz');
    if (lod > 0) for (const [y, side] of [[3.6, -1], [5.6, -1], [3.9, 1]] as const) {
      const out = side * (r * (0.95 - 0.026 * y));
      slab(b, [-0.32, 0.32], [y, y + 0.75], [out - 0.1, out + 0.1], DARK, 'xXYyzZ');
      slab(b, [-0.45, 0.45], [y - 0.12, y], [out - 0.18, out + 0.18], look.quoin, 'xXYyzZ');
    }
    strut(b, v3(0, MILL_HUB.y, 0), v3(0, MILL_HUB.y, MILL_HUB.z + 0.2), 0.3, look.beam);
    spinning.cylinder(v3(0, MILL_HUB.y, MILL_HUB.z + 0.2), v3(0, MILL_HUB.y, MILL_HUB.z - 0.2), 0.34, 0.26, 6, look.iron, true);
    for (let k = 0; k < 4; k++) {
      const angle = (k * Math.PI) / 2;
      const at = (out: number, aside: number, z = 0) => v3(Math.sin(angle) * out + Math.cos(angle) * aside, MILL_HUB.y + Math.cos(angle) * out - Math.sin(angle) * aside, MILL_HUB.z + z);
      strut(spinning, at(0, 0), at(MILL_HUB.reach, 0), 0.13, look.beam, lod ? 4 : 3);
      const cloth = shipPaint('cloth', k % 2 ? '#f4e2c4' : '#e0b27c');
      spinning.quad(at(0.8, 0, -0.08), at(0.8, 1.15, 0.1), at(MILL_HUB.reach, 1.05, 0.02), at(MILL_HUB.reach, 0, -0.08), cloth);
      if (lod > 0) for (let i = 1; i < 6; i++) strut(spinning, at(0.8 + 0.7 * i, -0.06, -0.12), at(0.8 + 0.7 * i, 1.12, 0), 0.05, look.beam, 3);
    }
  },

  /** Guindaste de carga: torre em A, uma lança comprida sobre o cais e um fardo no gancho. */
  greatCrane({ b, flying, look, lod }, { width: w, height: h }) {
    const x = w / 2;
    slab(b, [-x, x], [0, 0.6], [-x, x], look.quoin, 'xXYzZ');
    post(b, 0, 0, 0.7, 0.7, 0.6, h, look.beam);
    // Escoras largas, do meio do mastro para os cantos da base.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) strut(b, v3(sx * (x - 0.25), 0.6, sz * (x - 0.25)), v3(sx * 0.3, h * 0.55, sz * 0.3), 0.28, look.wood);
    for (const y of [0.9, h * 0.55, h - 0.5]) post(b, 0, 0, 0.86, 0.86, y, y + 0.22, look.iron);
    const [root, tip] = [v3(-2.6, h * 0.62, 0), v3(8.4, h + 1.6, 0)];
    const along = (t: number, dy = 0) => root.clone().lerp(tip, t).add(v3(0, dy, 0));
    for (const side of [-1, 1]) strut(b, along(0).setZ(side * 0.48), along(1).setZ(side * 0.14), 0.26, look.wood);
    const rungs = lod === 0 ? 3 : 8;
    for (let k = 0; k <= rungs; k++) {
      const t = k / rungs;
      const half = 0.48 - 0.34 * t;
      strut(b, along(t).setZ(-half), along(t).setZ(half), 0.14, look.beam, lod ? 4 : 3);
    }
    // Estais, contrapeso de pedra, cabo e fardo.
    for (const [from, to] of [[v3(0, h, 0), along(0.95)], [v3(0, h, 0), along(0.5)], [v3(0, h, 0), along(0)]]) strut(b, from, to, 0.07, ROPE, 3);
    post(b, root.x, 0, 1.3, 1.3, root.y - 1.5, root.y - 0.15, look.wall);
    const hook = h * 0.42;
    strut(b, along(0.97), v3(along(0.97).x, hook + 1.3, 0), 0.06, ROPE, 3);
    b.with(move(along(0.97).x, hook, 0), () => {
      post(b, 0, 0, 1.25, 1, 0, 0.9, look.wood, 'xXYyzZ');
      for (const side of [-1, 1]) strut(b, v3(side * 0.62, 0.9, 0), v3(0, 1.4, 0), 0.05, ROPE, 3);
      post(b, 0, 0, 1.3, 0.18, -0.02, 0.92, look.iron, 'xXYyzZ');
    });
    b.cylinder(v3(0, h, 0), v3(0, h + 2.4, 0), 0.08, 0.05, 4, look.pole);
    ensign(flying, lod, v3(0, h + 2.3, 0), 1.9, 1.1, look.cloth);
  },

  /** O esqueleto de um casco no picadeiro: quilha, roda de proa, cadaste e cavernas em U. */
  shipRibs({ b, look, lod }, { width: w, height: h, depth: d }) {
    const [z, top] = [d / 2, h - 1.5];
    const fresh = shipPaint('trim', '#c89a62');
    slab(b, [-0.25, 0.25], [0, 0.45], [-z, z], look.beam, 'xXYzZ');
    const frames = lod === 0 ? 5 : 9;
    for (let k = 0; k < frames; k++) {
      const at = -z + 0.3 + ((d - 0.6) * k) / (frames - 1);
      // Estreita na proa; as cavernas do meio não descem até o chão dos pares que barram.
      const wide = (w / 2) * (1 - 0.55 * Math.max(0, -at / z) ** 3);
      const tall = top + 0.9 * (at / z) ** 2;
      const curve = [[0, 0.4], [0.55, 0.62], [0.9, 1.5], [1.04, 3], [0.96, tall]] as const;
      for (const side of [-1, 1]) for (let i = 0; i < curve.length - 1; i++) {
        const [[a, y0], [c, y1]] = [curve[i], curve[i + 1]];
        strut(b, v3(side * a * wide, y0, at), v3(side * c * wide, y1, at), 0.3 - 0.03 * i, k % 2 ? fresh : look.wood, lod ? 4 : 3);
      }
    }
    // Cintas que amarram as cavernas; a de estibordo ainda está pela metade.
    const wale = (side: number, y: number, until: number): void => {
      for (let k = 0; k < 6; k++) {
        const at = (n: number) => {
          const s = -z + 0.3 + ((d - 0.6) * n) / 6;
          return v3(side * ((w / 2) * (1 - 0.55 * Math.max(0, -s / z) ** 3) * 1.04 + 0.12), y + 0.5 * (s / z) ** 2, s);
        };
        if (k < until) strut(b, at(k), at(k + 1), 0.2, fresh, lod ? 4 : 3);
      }
    };
    for (const y of [2.1, 3.3, 4.6]) {
      wale(1, y, 6);
      wale(-1, y, y < 3 ? 6 : 3);
    }
    // Roda de proa curva e cadaste.
    const stem = [[-z + 0.2, 0.3], [-z - 0.7, 1.4], [-z - 1.5, 3.2], [-z - 2, 5.2], [-z - 2.2, h + 0.5]] as const;
    for (let k = 0; k < stem.length - 1; k++) strut(b, v3(0, stem[k][1], stem[k][0]), v3(0, stem[k + 1][1], stem[k + 1][0]), 0.42, look.beam);
    strut(b, v3(0, 0.3, z - 0.15), v3(0, h + 0.3, z + 0.6), 0.4, look.beam);
    slab(b, [-w / 2 + 0.4, w / 2 - 0.4], [top + 0.6, top + 0.85], [z - 0.45, z - 0.15], look.beam, 'xXYyzZ', true);
  },
};

const quarter = (k: number): Matrix4 => new Matrix4().makeRotationY((k * Math.PI) / 2);
const move = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);

/** Cone de palha ou telha em anéis, com o forro por baixo do primeiro. */
function hat(b: MeshBuilder, cover: Paint, lining: Paint, sides: number, rings: readonly (readonly [radius: number, y: number])[]): void {
  let run = 0;
  for (let j = 0; j < rings.length - 1; j++) {
    const [[r0, y0], [r1, y1]] = [rings[j], rings[j + 1]];
    const at = (k: number, r: number, y: number) => v3(r * Math.cos((2 * Math.PI * k) / sides), y, -r * Math.sin((2 * Math.PI * k) / sides));
    const half = Math.sin(Math.PI / sides);
    const long = Math.hypot(y1 - y0, (r0 - r1) * Math.cos(Math.PI / sides));
    for (let k = 0; k < sides; k++) {
      const u = 1.3 * k;
      const uvs = [[u - r0 * half, run], [u + r0 * half, run], [u + r1 * half, run + long], [u - r1 * half, run + long]] as const;
      if (r1 > 0) b.quad(at(k, r0, y0), at(k + 1, r0, y0), at(k + 1, r1, y1), at(k, r1, y1), cover, { uvs });
      else b.tri(at(k, r0, y0), at(k + 1, r0, y0), at(k, 0, y1), cover, { uvs: uvs.slice(0, 3) });
      if (j === 0) b.tri(at(k + 1, r0, y0), at(k, r0, y0), v3(0, y0 + 0.5, 0), lining);
    }
    run += long;
  }
}

export const isLandmark = (kind: Part['kind']): kind is LandmarkKind => kind in DRAW;

/** O marco do posto, com a frente em -Z. */
export const drawLandmark = (canvas: Canvas, part: Part): void => DRAW[part.kind as LandmarkKind](canvas, part);

/** As bocas de chaminé do marco que soltam fumaça, no mundo. */
export const smokesOf = ({ pieces }: Outpost): { x: number; y: number; z: number }[] =>
  pieces.flatMap(({ building: { parts }, x, y, z, heading }) => parts.flatMap(({ kind, width: w, height: h, depth: d }) => {
    const mouths = kind === 'forge' ? [[w / 4, h, d / 4]] : kind === 'crookedChimneys' ? [-1, 0, 1].map((n) => [n * (w / 2 - d / 2) + bendOf(n, 1), chimneyTop(n, h) + 0.4, 0]) : [];
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    return mouths.map(([px, py, pz]) => ({ x: x + px * cos - pz * sin, y: y + py, z: z + px * sin + pz * cos }));
  }));
