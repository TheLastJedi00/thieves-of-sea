import { Matrix4, Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../core/mesh-builder';
import type { GoodsKind } from '../economy/prices';
import { TEXELS_PER_METER } from '../textures/surfaces';
import { TREASURE_DECALS, type TreasureDecal } from '../textures/treasure-cuts';
import { paint, PAINTS } from './paints';
import { decalPaint, decalUvs } from './parts/props';

/** Os tesouros e salvados que se carregam, a pá e o mapa. Cada um se reconhece pela silhueta. */

const WARES = paint('wares');
const GOLD = paint('ornament', '#e0b04a');
const SILVER = paint('ornament', '#c9d2d6');
const meters = (pixels: number): number => pixels / TEXELS_PER_METER;

/** Cantos da UV de um recorte, cortado do meio dele para a face de `w` × `h` metros: a densidade não muda. */
function cutUvs(name: TreasureDecal, w: number, h: number): UV[] {
  const cut = TREASURE_DECALS[name];
  const [u, v] = [meters(cut.x + cut.w / 2), meters(cut.y + cut.h / 2)];
  const [a, b] = [Math.min(w, meters(cut.w)) / 2, Math.min(h, meters(cut.h)) / 2];
  return [[u - a, v - b], [u + a, v - b], [u + a, v + b], [u - a, v + b]];
}
/** Recorte de pé numa parede, virado para `side` em Z. */
function plate(b: MeshBuilder, name: TreasureDecal, y: number, z: number, side: 1 | -1, w = meters(TREASURE_DECALS[name].w), h = meters(TREASURE_DECALS[name].h), tint: Paint = WARES, x = 0): void {
  const a = (side * w) / 2;
  b.quad(v3(x - a, y - h / 2, z), v3(x + a, y - h / 2, z), v3(x + a, y + h / 2, z), v3(x - a, y + h / 2, z), tint, { uvs: cutUvs(name, w, h) });
}
/** Recorte deitado, visto de cima, num polígono de `sides` lados. */
function dish(b: MeshBuilder, name: TreasureDecal, center: Vector3, radius: number, sides: number): void {
  const cut = TREASURE_DECALS[name];
  const uv = (p: Vector3): UV => [meters(cut.x + cut.w / 2) + p.x - center.x, meters(cut.y + cut.h / 2) + p.z - center.z];
  const rim = (k: number): Vector3 => v3(center.x + Math.cos((k * 2 * Math.PI) / sides) * radius, center.y, center.z - Math.sin((k * 2 * Math.PI) / sides) * radius);
  for (let k = 1; k < sides - 1; k++) {
    const corners = [rim(0), rim(k), rim(k + 1)];
    b.tri(corners[0], corners[1], corners[2], WARES, { uvs: corners.map(uv) });
  }
}
/** Caixa sem a tampa de cima, `lift` acima do chão. */
function tub(b: MeshBuilder, x: number, y: number, z: number, wood: Paint, lift = 0): void {
  const p = (sx: number, h: number, sz: number): Vector3 => v3((sx * x) / 2, h, (sz * z) / 2);
  const top = lift + y;
  b.quad(p(-1, lift, 1), p(1, lift, 1), p(1, top, 1), p(-1, top, 1), wood);
  b.quad(p(1, lift, -1), p(-1, lift, -1), p(-1, top, -1), p(1, top, -1), wood);
  b.quad(p(1, lift, 1), p(1, lift, -1), p(1, top, -1), p(1, top, 1), wood);
  b.quad(p(-1, lift, -1), p(-1, lift, 1), p(-1, top, 1), p(-1, top, -1), wood);
  b.quad(p(-1, lift, -1), p(1, lift, -1), p(1, lift, 1), p(-1, lift, 1), PAINTS.darkWood);
}
/** Tampa abaulada ao longo de X, de `x0` a `x1`, em `n` facetas, com `rise` de altura. `ends` fecha as pontas. */
function vault(b: MeshBuilder, x0: number, x1: number, y: number, half: number, rise: number, n: number, wood: Paint, ends = true): void {
  const rib = (k: number): readonly [z: number, y: number] => [half * Math.cos((k / n) * Math.PI), y + rise * Math.sin((k / n) * Math.PI)];
  for (let k = 0; k < n; k++) {
    const [[za, ya], [zb, yb]] = [rib(k), rib(k + 1)];
    b.quad(v3(x0, ya, za), v3(x1, ya, za), v3(x1, yb, zb), v3(x0, yb, zb), wood);
  }
  if (!ends) return;
  for (let k = 1; k < n; k++) {
    const [[za, ya], [zb, yb]] = [rib(k), rib(k + 1)];
    if (k === n - 1) break;
    b.tri(v3(x1, y, half), v3(x1, yb, zb), v3(x1, ya, za), wood);
    b.tri(v3(x0, y, half), v3(x0, ya, za), v3(x0, yb, zb), wood);
  }
  const [zl, yl] = rib(n - 1);
  b.tri(v3(x1, y, half), v3(x1, y, -half), v3(x1, yl, zl), wood);
  b.tri(v3(x0, y, half), v3(x0, yl, zl), v3(x0, y, -half), wood);
}
/** Cinta em volta da frente, do tampo e de trás de um baú, um dedo para fora dele. */
function strap(b: MeshBuilder, x: number, width: number, y: number, half: number, rise: number, n: number, metal: Paint): void {
  const out = 0.012;
  const [x0, x1] = [x - width / 2, x + width / 2];
  for (const side of [1, -1]) {
    const z = side * (half + out);
    const [a, c] = side > 0 ? [x0, x1] : [x1, x0];
    b.quad(v3(a, 0, z), v3(c, 0, z), v3(c, y, z), v3(a, y, z), metal);
  }
  vault(b, x0, x1, y, half + out, rise + out, n, metal, false);
}

/** Tábuas claras, tampa redonda e baixa, duas cintas de couro. */
function plainChest(b: MeshBuilder): void {
  const wood = paint('deck', '#b98a58');
  tub(b, 0.64, 0.26, 0.44, wood);
  vault(b, -0.32, 0.32, 0.26, 0.22, 0.13, 5, wood);
  for (const x of [-0.19, 0.19]) strap(b, x, 0.06, 0.26, 0.22, 0.13, 5, paint('darkWood', '#8a5c3c'));
  plate(b, 'padlock', 0.24, 0.245, 1, 0.16, 0.2);
}
/** Cofre quase cúbico, de tampa chata que passa da borda, preso com ferro. */
function ironChest(b: MeshBuilder): void {
  const [x, y, z] = [0.44, 0.38, 0.42];
  tub(b, x, y, z, paint('darkWood', '#a08878'));
  b.box(v3(0, y + 0.04, 0), v3(x + 0.08, 0.08, z + 0.08), PAINTS.iron);
  for (const side of [-1, 1]) {
    // Cantoneiras, da base à tampa.
    for (const end of [-1, 1]) {
      const [px, pz] = [(side * x) / 2, (end * z) / 2];
      b.box(v3(px, y / 2, pz), v3(0.07, y, 0.07), PAINTS.iron);
    }
  }
  plate(b, 'padlock', 0.27, z / 2 + 0.02, 1);
  for (const side of [1, -1]) b.box(v3(side * (x / 2 + 0.03), 0.26, 0), v3(0.03, 0.05, 0.18), PAINTS.iron);
}
/** Arca alta sobre pés, de tampa em arco, com cintas douradas, quatro pináculos e a coroa na frente. */
function crownChest(b: MeshBuilder): void {
  const wood = paint('hullPaint', '#7c2430');
  const [half, y, rise] = [0.2, 0.3, 0.17];
  tub(b, 0.6, 0.25, 2 * half, wood, 0.05);
  vault(b, -0.3, 0.3, y, half, rise, 5, wood);
  strap(b, -0.24, 0.07, y, half, rise, 5, GOLD);
  strap(b, 0.24, 0.07, y, half, rise, 5, GOLD);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    b.cylinder(v3(x * 0.305, 0, z * 0.215), v3(x * 0.305, 0.42, z * 0.215), 0.03, 0.03, 4, GOLD, false, { around: 0.17 });
    b.cylinder(v3(x * 0.305, 0.42, z * 0.215), v3(x * 0.305, 0.5, z * 0.215), 0.042, 0, 4, GOLD);
  }
  plate(b, 'crownPlate', 0.24, half + 0.03, 1);
}

/** Pilha de pratos e uma jarra bojuda de gargalo fino. */
function crockery(b: MeshBuilder): void {
  const glaze = paint('canvas', '#e8e2d0');
  const blue = paint('canvas', '#5a78b4');
  const x = -0.12;
  for (const [y, r] of [[0, 0.15], [0.05, 0.17], [0.1, 0.18]] as const) b.cylinder(v3(x, y, 0), v3(x, y + 0.045, 0), r, r + 0.025, 8, y === 0.05 ? blue : glaze);
  dish(b, 'plate', v3(x, 0.15, 0), 0.205, 8);
  const jug = 0.215;
  for (const [y0, y1, r0, r1, ink] of [[0, 0.13, 0.06, 0.1, glaze], [0.13, 0.2, 0.1, 0.05, blue], [0.2, 0.37, 0.05, 0.06, glaze]] as const) b.cylinder(v3(jug, y0, 0), v3(jug, y1, 0), r0, r1, 7, ink);
}
/** Anel quadrado em volta do eixo Y, com a corda correndo por ele: cada face leva na textura o tamanho que tem. */
function coil(b: MeshBuilder, y: number, radius: number, thick: number, n: number): void {
  const rope = decalPaint('rope');
  const [[u, v]] = decalUvs('rope');
  const rim = (k: number, r: number, h: number): Vector3 => v3(Math.cos((k * 2 * Math.PI) / n) * r, h, -Math.sin((k * 2 * Math.PI) / n) * r);
  const [inner, outer, low, high] = [radius - thick / 2, radius + thick / 2, y, y + thick];
  const edges = [[outer, low], [outer, high], [inner, high], [inner, low]] as const;
  for (let k = 0; k < n; k++) {
    for (let e = 0; e < 4; e++) {
      const [[r0, h0], [r1, h1]] = [edges[e], edges[(e + 1) % 4]];
      const [half0, half1] = [r0, r1].map((r) => r * Math.sin(Math.PI / n));
      const across = e % 2 ? thick * Math.cos(Math.PI / n) : thick;
      const mid = v + 0.15 + (k % 4) * 0.2;
      b.quad(rim(k, r0, h0), rim(k + 1, r0, h0), rim(k + 1, r1, h1), rim(k, r1, h1), rope, { uvs: [[u, mid - half0], [u, mid + half0], [u + across, mid + half1], [u + across, mid - half1]] });
    }
  }
}
/** Corda colhida em duas voltas, com a ponta solta. */
function cordage(b: MeshBuilder): void {
  const rope = decalPaint('rope');
  coil(b, 0, 0.245, 0.14, 8);
  coil(b, 0.14, 0.215, 0.13, 8);
  const [[u, v]] = decalUvs('rope');
  b.quad(v3(-0.05, 0.3, 0.3), v3(0.05, 0.3, 0.3), v3(0.05, 0.275, 0.12), v3(-0.05, 0.275, 0.12), rope, { uvs: [[u, v], [u + 0.1, v], [u + 0.1, v + 0.18], [u, v + 0.18]] });
}
/** Saco de boca aberta, com a especiaria em monte. */
function spice(b: MeshBuilder): void {
  const sack = paint('canvas', '#c2a072');
  for (const [y0, y1, r0, r1] of [[0, 0.12, 0.2, 0.25], [0.12, 0.3, 0.25, 0.2], [0.3, 0.37, 0.2, 0.235]] as const) b.cylinder(v3(0, y0, 0), v3(0, y1, 0), r0, r1, 8, sack);
  dish(b, 'spiceHeap', v3(0, 0.345, 0), 0.17, 8);
  const heap = paint('canvas', '#d9822a');
  b.cylinder(v3(0, 0.34, 0), v3(0, 0.44, 0), 0.19, 0.02, 8, heap);
  // A concha de medir, espetada no monte.
  b.cylinder(v3(0.05, 0.38, 0), v3(0.13, 0.54, 0.05), 0.016, 0.016, 4, PAINTS.darkWood, 'to');
}
/** Castiçal de três braços. */
function silver(b: MeshBuilder): void {
  b.cylinder(v3(0, 0, 0), v3(0, 0.05, 0), 0.15, 0.1, 8, SILVER, 'to');
  b.cylinder(v3(0, 0.05, 0), v3(0, 0.44, 0), 0.03, 0.022, 6, SILVER);
  b.cylinder(v3(0, 0.17, 0), v3(0, 0.23, 0), 0.055, 0.055, 6, SILVER, true);
  for (const x of [-0.2, 0, 0.2]) {
    const y = x === 0 ? 0.44 : 0.39;
    if (x) {
      b.cylinder(v3(0, 0.25, 0), v3(x, 0.3, 0), 0.018, 0.018, 4, SILVER);
      b.cylinder(v3(x, 0.29, 0), v3(x, y, 0), 0.018, 0.018, 4, SILVER);
    }
    b.cylinder(v3(x, y, 0), v3(x, y + 0.03, 0), 0.03, 0.055, 5, SILVER);
    b.cylinder(v3(x, y + 0.02, 0), v3(x, y + 0.12, 0), 0.024, 0.02, 4, paint('canvas', '#efe6c8'), 'to');
  }
}
/** Três rolos de brocado, um sobre os outros. */
function cloth(b: MeshBuilder): void {
  const [r, length] = [0.12, 0.66];
  for (const [y, z, tint] of [[r, -r, '#a8354a'], [r, r, '#3a5a9c'], [r * 2.73, 0, '#c99a3c']] as const) {
    const fabric = paint('wares', tint);
    const { x, y: v, w, h } = TREASURE_DECALS.brocade;
    const sides = 8;
    // O desenho se repete pelo comprimento, em dois panos espelhados no meio.
    for (let k = 0; k < sides; k++) {
      const [a, c] = [k, k + 1].map((i) => (i / sides) * 2 * Math.PI);
      const at = (px: number, angle: number): Vector3 => v3(px, y + Math.sin(angle) * r, z + Math.cos(angle) * r);
      const reach = length / 2;
      const wide = 2 * r * Math.sin(Math.PI / sides);
      const low = meters(v) + ((k % 3) * meters(h)) / 3;
      const [u0, u1] = [meters(x), meters(x) + Math.min(reach, meters(w))];
      const normals = [a, a, c, c].map((angle) => v3(0, Math.sin(angle), Math.cos(angle)));
      b.quad(at(-reach, a), at(0, a), at(0, c), at(-reach, c), fabric, { uvs: [[u0, low], [u1, low], [u1, low + wide], [u0, low + wide]], normals });
      b.quad(at(0, a), at(reach, a), at(reach, c), at(0, c), fabric, { uvs: [[u1, low], [u0, low], [u0, low + wide], [u1, low + wide]], normals });
    }
    for (const side of [1, -1]) {
      const rim = Array.from({ length: sides }, (_, k) => v3((side * length) / 2, y + Math.sin((k / sides) * 2 * Math.PI) * r, z + side * -Math.cos((k / sides) * 2 * Math.PI) * r));
      b.polygon(rim, paint('canvas', tint));
    }
  }
}
/** Casa dourada de telhado íngreme, com a cruz dos ventos na cumeeira. */
function reliquary(b: MeshBuilder): void {
  const [x, y, z, top] = [0.42, 0.25, 0.24, 0.44];
  b.box(v3(0, 0.025, 0), v3(x + 0.08, 0.05, z + 0.08), GOLD);
  tub(b, x, y - 0.05, z, GOLD, 0.05);
  const [hx, hz] = [x / 2, z / 2];
  const roof = paint('ornament', '#b0702e');
  const eave = 0.03;
  for (const side of [1, -1]) b.quad(v3(-side * (hx + eave), y - 0.02, side * (hz + eave)), v3(side * (hx + eave), y - 0.02, side * (hz + eave)), v3(side * (hx + eave), top, 0), v3(-side * (hx + eave), top, 0), roof);
  for (const side of [1, -1]) b.tri(v3(side * hx, y, side * hz), v3(side * hx, y, -side * hz), v3(side * hx, top - 0.01, 0), GOLD);
  for (const side of [1, -1] as const) for (const px of [-0.12, 0, 0.12]) plate(b, 'relicPane', 0.15, side * (hz + 0.012), side, 0.1, 0.18, WARES, px);
  b.box(v3(0, top + 0.05, 0), v3(0.025, 0.12, 0.025), GOLD);
  b.box(v3(0, top + 0.06, 0), v3(0.1, 0.025, 0.025), GOLD);
}
/** Astrolábio de pé num suporte. */
function instrument(b: MeshBuilder): void {
  const y = 0.32;
  b.cylinder(v3(0, 0, 0), v3(0, 0.04, 0), 0.16, 0.13, 8, PAINTS.darkWood, 'to');
  b.cylinder(v3(0, 0.04, 0), v3(0, 0.1, 0), 0.03, 0.03, 5, GOLD);
  b.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, y, 0), () => {
    const [r, half, sides] = [0.23, 0.025, 12];
    b.cylinder(v3(0, -half, 0), v3(0, half, 0), r, r, sides, GOLD);
    for (const side of [1, -1]) {
      const { x, y: v, w, h } = TREASURE_DECALS.astrolabe;
      const rim = (k: number): Vector3 => v3(Math.cos((k * 2 * Math.PI) / sides) * r, side * half, -side * Math.sin((k * 2 * Math.PI) / sides) * r);
      const uv = (p: Vector3): UV => [meters(x + w / 2) + p.x, meters(v + h / 2) + p.z * side];
      for (let k = 1; k < sides - 1; k++) {
        const corners = [rim(0), rim(k), rim(k + 1)];
        b.tri(corners[0], corners[1], corners[2], WARES, { uvs: corners.map(uv) });
      }
    }
  });
  // A argola de pendurar.
  b.box(v3(0, y + 0.25, 0), v3(0.08, 0.04, 0.03), GOLD);
}

export const TREASURE_MODELS: Readonly<Record<GoodsKind, (b: MeshBuilder) => void>> = {
  chestPlain: plainChest, chestIron: ironChest, chestCrown: crownChest, crockery, cordage, spice, silver, cloth, reliquary, instrument,
};
/** De longe, cada um é uma caixa do tamanho e da cor dele. */
export const TREASURE_HULLS: Readonly<Record<GoodsKind, readonly [x: number, y: number, z: number, paint: Paint]>> = {
  chestPlain: [0.64, 0.36, 0.44, paint('deck', '#b98a58')],
  chestIron: [0.5, 0.46, 0.48, PAINTS.iron],
  chestCrown: [0.62, 0.46, 0.44, paint('hullPaint', '#7c2430')],
  crockery: [0.56, 0.24, 0.38, paint('canvas', '#e8e2d0')],
  cordage: [0.56, 0.26, 0.56, paint('canvas', '#b89862')],
  spice: [0.42, 0.42, 0.42, paint('canvas', '#c2a072')],
  silver: [0.3, 0.52, 0.16, SILVER],
  cloth: [0.66, 0.38, 0.44, paint('canvas', '#a8354a')],
  reliquary: [0.44, 0.42, 0.26, GOLD],
  instrument: [0.42, 0.54, 0.12, GOLD],
};

/** A pá, ao longo de X, com a lâmina em +X. */
export function buildShovel(b: MeshBuilder): void {
  b.cylinder(v3(-0.5, 0, 0), v3(0.2, 0, 0), 0.02, 0.02, 6, PAINTS.darkWood);
  b.box(v3(-0.51, 0, 0), v3(0.035, 0.035, 0.16), PAINTS.darkWood);
  b.cylinder(v3(0.14, 0, 0), v3(0.24, 0, 0), 0.028, 0.028, 6, PAINTS.iron);
  const [w, h] = [0.24, 0.32];
  // Lâmina de quatro lados, curva, com a ponta em bico.
  const uv = cutUvs('blade', w, h);
  const [root, tip] = [0.22, 0.22 + h];
  for (const [z0, z1, u0, u1] of [[-w / 2, 0, 0, 0.5], [0, w / 2, 0.5, 1]] as const) {
    const bend = (z: number): number => -0.03 + 0.05 * Math.abs(z / (w / 2));
    const u = (t: number): number => uv[0][0] + (uv[1][0] - uv[0][0]) * t;
    const reach = (z: number): number => tip - 0.09 * Math.abs(z / (w / 2));
    b.quad(v3(root, bend(z0), z0), v3(root, bend(z1), z1), v3(reach(z1), bend(z1), z1), v3(reach(z0), bend(z0), z0), WARES, { uvs: [[u(u0), uv[2][1]], [u(u1), uv[2][1]], [u(u1), uv[0][1]], [u(u0), uv[0][1]]] });
  }
}
/** O mapa do tesouro, aberto entre as mãos, ao longo de X, com as pontas ainda enroladas. */
export function buildTreasureMap(b: MeshBuilder): void {
  const { w, h } = TREASURE_DECALS.treasureMap;
  const [x, z] = [meters(w) / 2, meters(h) / 2];
  const uvs = cutUvs('treasureMap', 2 * x, 2 * z);
  b.quad(v3(-x, 0, z), v3(x, 0, z), v3(x, 0, -z), v3(-x, 0, -z), WARES, { uvs });
  for (const side of [1, -1]) b.cylinder(v3(side * x, 0.012, -z), v3(side * x, 0.012, z), 0.022, 0.022, 6, paint('canvas', '#d9c090'), true);
}
