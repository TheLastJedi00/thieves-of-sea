import { Color, Matrix4 } from 'three';
import { MeshBuilder, v3, type UV } from '../core/mesh-builder';
import type { Shop } from '../outposts/outposts';
import { DECALS, surfaceLayer } from '../textures/surfaces';
import { VENDOR_CELLS } from '../textures/vendor-art';
import { around, BODY_PARTS, HEAD_TURNS, meters, NEAR, pointOn, ring, Sculptor, type Limb, type Ring, type Skin, type Skins } from './body';
import type { VendorLook } from './vendor-looks';

/**
 * Corpo de um vendedor: as peças do jogador, com as juntas dele, e mais três. `skirt` pende do quadril (saia, aba do casaco
 * ou avental), `prop` é o que as mãos seguram (livro, balaio, rolo de pano) e `tool`, o que a direita leva (pena, pincel).
 */
export const VENDOR_PARTS = [...BODY_PARTS, 'skirt', 'prop', 'tool'] as const;
export type VendorPart = (typeof VENDOR_PARTS)[number];

/** Alto do balaio, acima do meio da peça: é por onde as mãos o pegam. */
const BASKET = { rim: 0.21, height: 0.2 } as const;
const ALL = around(8);
/** O casaco da Feitoria deixa a frente aberta, e a camisa aparece nela. */
const [FRONT, COAT] = [[7, 0], [1, 2, 3, 4, 5, 6]];
/** Os lados usam a janela da célula sem a gola nem a costura do meio. */
const SIDE = -0.13;

type Shape = Readonly<Record<'seat' | 'low' | 'waist' | 'chest' | 'top' | 'neck', Ring>>;
/** O tronco de cada loja: a Feitoria é larga e barriguda, e o Ateliê, magro. */
const SHAPES: Readonly<Record<Shop, Shape>> = {
  buyer: { seat: ring(-0.09, 0.15, 0.14), low: ring(0.04, 0.222, 0.19, -0.03), waist: ring(0.14, 0.238, 0.212, -0.045), chest: ring(0.36, 0.222, 0.165, -0.02), top: ring(0.5, 0.195, 0.112), neck: ring(0.57, 0.07, 0.07) },
  grocer: { seat: ring(-0.09, 0.125, 0.105), low: ring(0.04, 0.182, 0.13), waist: ring(0.12, 0.175, 0.128, -0.005), chest: ring(0.36, 0.205, 0.142, -0.012), top: ring(0.5, 0.19, 0.105), neck: ring(0.57, 0.065, 0.065) },
  dyer: { seat: ring(-0.09, 0.11, 0.095), low: ring(0.04, 0.152, 0.108), waist: ring(0.12, 0.138, 0.098), chest: ring(0.36, 0.178, 0.118, -0.008), top: ring(0.5, 0.178, 0.096), neck: ring(0.57, 0.056, 0.056) },
};

interface Outfit extends Skins {
  readonly coat: Skin;
  readonly apron: Skin;
  readonly sash: Skin;
}
type Piece = (b: MeshBuilder, outfit: Outfit, look: VendorLook) => void;

/** `b` recebe o corpo em repouso, peça por peça. Devolve a peça de cada vértice, na ordem de `VENDOR_PARTS`. */
export function buildVendor(b: MeshBuilder, look: VendorLook): number[] {
  const tint = (color: string) => new Color(color);
  const outfit: Outfit = {
    shirt: { cell: 'shirt', tint: tint(look.shirt) },
    trousers: { cell: 'trousers', tint: tint(look.trousers) },
    belt: { cell: VENDOR_CELLS.sash, tint: tint(look.accent) },
    boots: { cell: 'boots', tint: tint('#80563c') },
    skin: { cell: 'skin', tint: tint(look.skin) },
    face: { cell: VENDOR_CELLS[`face${look.face}`], tint: tint(look.skin) },
    hair: { cell: 'hair', tint: tint(look.hair) },
    beard: { cell: 'beard', tint: tint(look.hair) },
    hat: { cell: look.headwear === 'kerchief' ? 'kerchief' : 'hat', tint: tint(look.hat) },
    coat: { cell: 'shirt', tint: tint(look.coat) },
    apron: { cell: VENDOR_CELLS.apron, tint: tint(look.accent) },
    sash: { cell: VENDOR_CELLS.sash, tint: tint(look.accent) },
  };
  // As mangas são do casaco, em quem o veste.
  const sleeved = look.shop === 'buyer' ? { ...outfit, shirt: outfit.coat } : outfit;
  const rows: number[] = [];
  const first = b.vertexCount;
  VENDOR_PARTS.forEach((part, row) => {
    const limb = part.replace(/[RL]$/, '') as Limb;
    if (part === 'torso') TORSOS[look.shop](b, outfit, look);
    else if (part === 'skirt') skirt(b, outfit, look);
    else if (part === 'prop') PROPS[look.shop](b, outfit, look);
    else if (part === 'tool') TOOLS[look.shop]?.(b, outfit, look);
    else if (part === 'head') head(b, outfit, look);
    else NEAR[limb](b, limb === 'arm' || limb === 'fore' ? sleeved : outfit, look, part.endsWith('L') ? -1 : 1);
    while (first + rows.length < b.vertexCount) rows.push(row);
  });
  return rows;
}

function torso(b: MeshBuilder, { trousers, belt, shirt }: Outfit, { seat, low, waist, chest, top, neck }: Shape): void {
  const s = new Sculptor(b, ALL);
  s.cap(seat, trousers, false);
  s.band(seat, low, trousers, { rise: 0.3, front: true });
  s.band(low, waist, belt);
  s.band(waist, chest, shirt, { front: true });
  s.band(chest, top, shirt, { rise: 0.24, front: true });
  s.band(top, neck, shirt, { rise: 0.37, front: true });
}

/** A mesma volta, para fora: a peça de cima não briga com a de baixo. */
const over = (r: Ring, by: number): Ring => ({ ...r, x: r.x + by, z: r.z + by });

const TORSOS: Readonly<Record<Shop, Piece>> = {
  buyer: (b, { trousers, belt, shirt, coat }) => {
    const { seat, low, waist, chest, top, neck } = SHAPES.buyer;
    const s = new Sculptor(b, ALL);
    s.cap(seat, trousers, false);
    s.band(seat, low, trousers, { rise: 0.3, shift: SIDE });
    s.band(low, waist, belt);
    for (const [from, to, rise] of [[waist, chest, 0], [chest, top, 0.24]] as const) {
      s.band(from, to, shirt, { rise, front: true, only: FRONT });
      s.band(from, to, coat, { rise: rise && 0.2, shift: SIDE, only: COAT });
    }
    s.band(top, neck, coat, { rise: 0.37, front: true });
  },
  grocer: (b, outfit) => {
    const shape = SHAPES.grocer;
    torso(b, outfit, shape);
    // Peito do avental.
    new Sculptor(b, ALL).band(over(shape.waist, 0.012), { ...over(shape.chest, 0.012), y: 0.38 }, { ...outfit.apron, cell: 'shirt' }, { rise: 0.02, front: true, only: FRONT });
  },
  dyer: (b, outfit) => {
    torso(b, outfit, SHAPES.dyer);
    // A fita de medir, do pescoço ao peito, dos dois lados.
    const paint = { layer: surfaceLayer('folk'), tint: new Color('#ffe08a') };
    const { x, y, w } = VENDOR_CELLS.tape;
    const line = [[0.55, 0.055, -0.045], [0.5, 0.07, -0.112], [0.36, 0.06, -0.142], [0.2, 0.055, -0.132]] as const;
    for (const side of [1, -1]) {
      let v = meters(y);
      for (let k = 0; k < 3; k++) {
        const [[y0, x0, z0], [y1, x1, z1]] = [line[k], line[k + 1]];
        const long = Math.hypot(y1 - y0, z1 - z0);
        const half = 0.026;
        const at = (px: number, py: number, pz: number) => v3(side * px, py, pz);
        const [u0, u1] = [meters(x + w / 2) - half, meters(x + w / 2) + half];
        const [a, c, d, e] = [at(x1 - half, y1, z1), at(x1 + half, y1, z1), at(x0 + half, y0, z0), at(x0 - half, y0, z0)];
        const uvs: UV[] = [[u0, v], [u1, v], [u1, v + long], [u0, v + long]];
        if (side > 0) b.quad(c, a, e, d, paint, { uvs: [uvs[1], uvs[0], uvs[3], uvs[2]] });
        else b.quad(a, c, d, e, paint, { uvs });
        v = k === 1 ? meters(y) : v + long;
      }
    }
  },
};

/** A cabeça do jogador. Quem está sem nada nela tem o cabelo até a nuca, ou até os ombros: só o topo parecia um gorro. */
function head(b: MeshBuilder, outfit: Outfit, look: VendorLook): void {
  NEAR.head(b, outfit, look, 1);
  if (look.headwear !== 'hair') return;
  const long = look.skirted;
  new Sculptor(b, HEAD_TURNS).band(ring(long ? -0.03 : 0.07, 0.108, 0.118, 0.008), ring(0.215, 0.11, 0.119), outfit.hair, { only: [3, 4, 5, 6] });
}

/** O que pende do quadril, a partir dele. */
function skirt(b: MeshBuilder, { trousers, coat, apron }: Outfit, { shop, skirted }: VendorLook): void {
  const { low } = SHAPES[shop];
  const s = new Sculptor(b, ALL);
  const hem = ring(-0.45, low.x + 0.09, low.z + 0.1, (low.dz ?? 0) / 2);
  if (skirted) s.band(hem, { ...over(low, 0.006), y: 0.045 }, trousers, { shift: SIDE });
  if (shop === 'buyer') s.band(over({ ...hem, y: -0.3 }, skirted ? 0.0 : -0.04), { ...over(low, 0.016), y: 0.045 }, coat, { shift: SIDE, only: COAT });
  if (shop !== 'grocer') return;
  // O avental: metade do desenho de cada lado do meio, em duas alturas.
  const { x, y } = VENDOR_CELLS.apron;
  const turns = [-64, -32, 0, 32, 64];
  const tall = [{ ...over(hem, 0.014), y: -0.42 }, ring(-0.18, low.x + 0.062, low.z + 0.07), { ...over(low, 0.018), y: 0.05 }];
  for (const [k, base] of [0, 0.045].entries()) {
    const rows = [tall[k], tall[k + 1]].map((r) => turns.map((a) => pointOn(r, a)));
    const up = rows[0][2].distanceTo(rows[1][2]);
    for (let n = 0; n < 4; n++) {
      const across = (row: number, i: number) => Math.min(Math.abs(i - 2) * rows[row][1].distanceTo(rows[row][2]), 0.25);
      const uv = (row: number, i: number): UV => [meters(x) + across(row, i), meters(y) + base + Math.min(row * up, 0.25 - base)];
      b.quad(rows[0][n + 1], rows[0][n], rows[1][n], rows[1][n + 1], { layer: surfaceLayer('folk'), tint: apron.tint }, { uvs: [uv(0, n + 1), uv(0, n), uv(1, n), uv(1, n + 1)] });
    }
  }
}

/** O que se segura, com a origem no lugar das mãos. */
const PROPS: Readonly<Record<Shop, Piece>> = {
  /** Livro de contas aberto, com as páginas para cima e a lombada ao longo de Z. */
  buyer: (b, { sash: { tint } }) => {
    const { page } = VENDOR_CELLS;
    const layer = surfaceLayer('folk');
    const [w, d, thick] = [meters(page.w), 0.24, 0.03];
    for (const side of [1, -1]) {
      const at = (x: number, y: number, z: number) => v3(side * x, y, z);
      const uv = (u: number, v: number): UV => [meters(page.x) + u, meters(page.y) + v];
      const quad = (points: readonly ReturnType<typeof v3>[], uvs: readonly UV[], paint: { layer: number; tint: Color }) => {
        const order = side > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0];
        const [p, q, r, t] = order.map((i) => points[i]);
        b.quad(p, q, r, t, paint, { uvs: order.map((i) => uvs[i]) });
      };
      const white = { layer, tint: new Color('#ffffff') };
      const [near, far] = [d / 2, -d / 2];
      // As páginas sobem para a borda de fora; a capa passa um pouco delas.
      quad([at(0, 0, near), at(w, 0.045, near), at(w, 0.045, far), at(0, 0, far)], [uv(0, 0), uv(w, 0), uv(w, d), uv(0, d)], white);
      const [cw, cover] = [w + 0.015, { layer, tint }];
      const skin = (u: number, v: number): UV => [meters(DECALS.boots.x + 4) + u, meters(DECALS.boots.y + 3) + v];
      quad([at(0, -thick, far), at(cw, 0.045 - thick, far), at(cw, 0.045 - thick, near), at(0, -thick, near)], [skin(0, 0), skin(cw, 0), skin(cw, d), skin(0, d)], cover);
      const edge = (u: number, v: number): UV => [meters(page.x) + u, meters(page.y) + v];
      quad([at(w, 0.045 - thick, near), at(w, 0.045 - thick, far), at(w, 0.045, far), at(w, 0.045, near)], [edge(0, 0), edge(0, d), edge(thick, d), edge(thick, 0)], white);
      for (const [z, flip] of [[near, 1], [far, -1]] as const) {
        const [x0, x1] = flip > 0 ? [0, w] : [w, 0];
        const lift = (x: number) => (x / w) * 0.045;
        quad([at(x0, lift(x0) - thick, z), at(x1, lift(x1) - thick, z), at(x1, lift(x1), z), at(x0, lift(x0), z)], [edge(x0, 0), edge(x1, 0), edge(x1, thick), edge(x0, thick)], white);
      }
    }
  },
  /** Balaio com mantimentos. */
  grocer: (b, { skin, hat }) => {
    const s = new Sculptor(b, ALL);
    const wicker: Skin = { cell: VENDOR_CELLS.wicker, tint: new Color('#ffffff') };
    const { rim, height } = BASKET;
    const [foot, lip] = [ring(-height, 0.13, 0.13), ring(0.02, rim, rim - 0.02)];
    s.band(foot, lip, wicker);
    s.cap(foot, wicker, false);
    s.cap(ring(-0.02, rim - 0.01, rim - 0.03), { cell: 'foodTop', tint: new Color('#ffffff') }, true);
    const dome = new Sculptor(b, around(5));
    for (const [x, z, size, tall, tint] of [[0.08, -0.06, 0.075, 0.1, '#d8a05c'], [-0.07, -0.05, 0.062, 0.095, hat.tint], [0.0, 0.07, 0.066, 0.085, '#8fae4e']] as const) {
      const food: Skin = { ...skin, tint: new Color(tint) };
      const crest = ring(tall, size * 0.5, size * 0.5, z, x);
      dome.band(ring(-0.02, size, size, z, x), crest, food);
      dome.cap(crest, food, true);
    }
  },
  /** Rolo de pano listrado, em pé, com a mão no meio. */
  dyer: (b, { sash, hat }) => {
    const s = new Sculptor(b, around(6));
    const at = (k: number) => ring(-0.24 + 0.235 * k, 0.068, 0.068);
    for (let k = 0; k < 3; k++) s.band(at(k), at(k + 1), k === 1 ? { cell: sash.cell, tint: hat.tint } : sash);
    for (const end of [0, 3]) s.cap(at(end), { cell: VENDOR_CELLS.wicker, tint: sash.tint }, end > 0);
  },
};

const TOOLS: Readonly<Partial<Record<Shop, Piece>>> = {
  /** Pena de escrever, inclinada para trás. */
  buyer: (b) => {
    const paint = { layer: surfaceLayer('folk'), tint: new Color('#ffffff') };
    const uv = (u: number, v: number): UV => [meters(DECALS.skin.x + 8) + u, meters(DECALS.skin.y + 8) + v];
    b.with(new Matrix4().makeRotationX(0.5), () => {
      const [tip, left, right, end] = [v3(0, -0.06, 0), v3(-0.03, 0.12, 0), v3(0.022, 0.14, 0), v3(-0.005, 0.25, 0)];
      b.tri(tip, right, left, paint, { uvs: [uv(0, 0), uv(0.022, 0.2), uv(-0.03, 0.18)] });
      b.tri(left, right, end, paint, { uvs: [uv(-0.03, 0.18), uv(0.022, 0.2), uv(-0.005, 0.31)] });
    });
  },
  /** Pincel largo, com a cerda molhada de tinta. */
  dyer: (b, { hat }) => {
    const s = new Sculptor(b, [45, 135, 225, 315]);
    const wood: Skin = { cell: 'boots', tint: new Color('#c89058') };
    const [foot, neck, tip] = [ring(-0.1, 0.012, 0.012), ring(0.1, 0.018, 0.014), ring(0.19, 0.03, 0.012)];
    s.band(foot, neck, wood);
    s.band(neck, tip, { cell: 'hair', tint: hat.tint });
    s.cap(tip, { cell: 'hair', tint: hat.tint }, true);
  },
};

