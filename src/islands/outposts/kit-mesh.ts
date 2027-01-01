import { Color, Matrix4, type Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import type { LandmarkKind, Part, Shop } from '../../outposts/parts';
import { signRaised } from '../../outposts/outposts';
import { WARES_DECALS } from '../../textures/wares-art';
import { DECALS } from '../../textures/surfaces';
import { front, jitter, picture, post, slab, strut, taper, type Lod } from './brush';
import { drawLandmark, isLandmark } from './landmark-mesh';
import { shipPaint, type Look } from './looks';
import { buildRoof } from './roof-mesh';

/** Onde uma peça é desenhada. */
export interface Canvas {
  readonly b: MeshBuilder;
  /** O que gira: as pás do moinho, em volta do cubo delas. */
  readonly spinning: MeshBuilder;
  /** As bandeiras, que giram com o vento em volta do mastro: a textura conta a distância até ele. */
  readonly flying: MeshBuilder;
  readonly look: Look;
  readonly lod: Lod;
}

/** Desenha uma peça do kit no espaço da construção, com as mesmas medidas da colisão. */
export function drawPart(canvas: Canvas, p: Part): void {
  const place = new Matrix4().makeRotationY((-p.turn * Math.PI) / 2).setPosition(p.x, p.y, p.z);
  canvas.b.with(place, () => canvas.spinning.with(place, () => canvas.flying.with(place, () => {
    if (isLandmark(p.kind)) drawLandmark(canvas, p);
    else DRAW[p.kind as keyof typeof DRAW](canvas, p);
  })));
}

/** Casca até a marca da maré: escura, com limo. */
const WET = new Color('#5f6a4e');
const wet = ({ layer, tint }: Paint): Paint => ({ layer, tint: tint.clone().multiply(WET) });
/** Altura, no mundo, até onde a maré escurece a madeira. */
const TIDE = 0.35;

type Draw = (canvas: Canvas, part: Part) => void;

const DRAW: Record<Exclude<Part['kind'], LandmarkKind>, Draw> = {
  deck({ b, look, lod }, { width: w, depth: d, height: h }) {
    const [x, z] = [w / 2, d / 2];
    if (lod === 0) return slab(b, [-x, x], [-h, 0], [-z, z], look.deck, 'xXYzZ', true);
    // Tábuas de pontas desencontradas, em blocos de um metro, sobre duas vigas.
    const rows = Math.round(d / (lod === 2 ? 0.9 : 1.8));
    for (let k = 0; k < rows; k++) {
      const [z0, z1] = [-z + (d * k) / rows, -z + (d * (k + 1)) / rows];
      const [left, right] = [x + 0.05 + 0.05 * jitter(k), x + 0.05 + 0.05 * jitter(k + 91)];
      const tone = { layer: look.deck.layer, tint: look.deck.tint.clone().multiplyScalar(1 + 0.07 * jitter(k + 37)) };
      slab(b, [-left, right], [-0.09, 0], [z0, z1], tone, 'xXY', true);
    }
    slab(b, [-x, x], [-0.09, 0], [-z, z], look.deck, 'zZ', true);
    slab(b, [-x + 0.06, x - 0.06], [-h, -0.09], [-z + 0.03, z - 0.03], look.beam, 'xXyzZ', true);
  },

  base({ b, look, lod }, { width: w, depth: d, height: h }) {
    const [x, z] = [w / 2, d / 2];
    slab(b, [-x, x], [-h, 0], [-z, z], look.region === 'palms' || look.region === 'middle' ? look.deck : look.quoin, 'Y', true);
    if (look.region !== 'palms') return slab(b, [-x, x], [-h, 0], [-z, z], look.quoin, 'xXzZ');
    // Palafitas: um vão escuro entre os esteios, com a beira do piso por cima.
    slab(b, [-x, x], [-0.24, 0], [-z, z], look.beam, 'xXzZ');
    slab(b, [-x + 0.25, x - 0.25], [-h, -0.24], [-z + 0.25, z - 0.25], look.lining, 'xXzZ');
    if (lod === 0) return;
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) if (sx || sz) b.cylinder(v3(sx * (x - 0.16), -h, sz * (z - 0.16)), v3(sx * (x - 0.16), -0.24, sz * (z - 0.16)), 0.13, 0.13, lod + 3, look.pole);
  },

  stake({ b, look, lod }, { y, width, height: h }) {
    const r = width / 2;
    const sides = [4, 5, 6][lod];
    const line = Math.min(h, Math.max(0, TIDE - y));
    if (lod > 0 && line > 0.1 && line < h - 0.1) {
      b.cylinder(v3(0, 0, 0), v3(0, line, 0), r, r, sides, wet(look.pole));
      b.cylinder(v3(0, line, 0), v3(0, h, 0), r, r, sides, look.pole, false, { along: line });
    } else b.cylinder(v3(0, 0, 0), v3(0, h, 0), r, r, sides, look.pole);
  },

  ladder({ b, look, lod }, { width: w, height: h }) {
    if (lod === 0) return;
    const z = -0.14;
    for (const side of [-1, 1]) {
      slab(b, [side * (w / 2) - 0.045, side * (w / 2) + 0.045], [0, h], [z - 0.045, z + 0.045], look.beam, 'xXYzZ');
      // A mão que se agarra no alto volta para o piso.
      if (lod > 0) slab(b, [side * (w / 2) - 0.035, side * (w / 2) + 0.035], [h - 0.09, h - 0.01], [z + 0.045, 0.3], look.beam, 'xXYyZ');
    }
    for (let y = 0.15; y < h - 0.8; y += 0.3) slab(b, [-w / 2 + 0.045, w / 2 - 0.045], [y, y + 0.06], [z - 0.035, z + 0.035], look.wood, lod > 1 ? 'Yyz' : 'Yz', true);
  },

  rail({ b, look }, { width: w, height: h, depth: d }) {
    for (const side of [-1, 1]) post(b, side * (w / 2 - 0.05), 0, 0.1, d, 0, h, look.beam);
    for (const y of [h * 0.5, h - 0.08]) slab(b, [-w / 2, w / 2], [y, y + 0.08], [-d / 2, d / 2], look.wood, 'YyzZ', true);
  },

  wall({ b, look, lod }, { width: w, height: h, depth: d }) {
    slab(b, [-w / 2, w / 2], [0, h], [-d / 2, d / 2], look.wall, 'xXzZ');
    if (lod === 0) return;
    if (look.region === 'palms') {
      for (let x = -w / 2 + 0.06; x <= w / 2 - 0.05; x += (w - 0.12) / Math.round(w / 1.5)) post(b, x, 0, 0.12, d + 0.1, 0, h, look.beam, 'xXzZ');
      return;
    }
    slab(b, [-w / 2 - 0.04, w / 2 + 0.04], [0, 0.45], [-d / 2 - 0.06, d / 2 + 0.06], look.quoin, 'xXYzZ');
    if (look.region === 'middle' && lod < 2) return;
    // Cunhais de pedras alternadas.
    const rows = lod === 2 ? 5 : 3;
    for (const side of [-1, 1]) {
      for (let k = 0; k < rows; k++) {
        const [y0, y1, long] = [0.45 + ((h - 0.45) * k) / rows, 0.45 + ((h - 0.45) * (k + 0.96)) / rows, k % 2 ? 0.3 : 0.5];
        const edge = side * (w / 2 + 0.03);
        slab(b, side < 0 ? [edge, edge + long] : [edge - long, edge], [y0, y1], [-d / 2 - 0.05, d / 2 + 0.05], look.quoin, 'xXzZ');
      }
    }
  },

  post({ b, look, lod }, { width: w, height: h }) {
    if (look.region === 'palms') {
      b.cylinder(v3(0, 0, 0), v3(0, h, 0), 0.13, 0.11, [4, 6, 8][lod], look.pole);
    } else if (look.region === 'embers') post(b, 0, 0, w, w, 0, h, look.iron, 'xXzZ');
    else {
      post(b, 0, 0, 0.28, 0.28, 0, h, look.quoin, 'xXzZ');
      if (lod > 0) for (const [y0, y1] of [[0, 0.3], [h - 0.35, h - 0.2]]) post(b, 0, 0, 0.38, 0.38, y0, y1, look.quoin, 'xXYyzZ');
    }
    // Mão-francesa sob a viga da frente, para o lado de dentro da loja.
    if (lod > 0) strut(b, v3(0, h - 0.95, 0), v3(0.7, h - 0.22, 0), 0.09, look.beam);
  },

  counter({ b, look, lod }, { width: w, height: h, depth: d, shop }) {
    const [x, z] = [w / 2, d / 2];
    slab(b, [-x + 0.06, x - 0.06], [0, h - 0.08], [-z + 0.06, z - 0.06], look.wood, 'xXzZ');
    slab(b, [-x, x], [h - 0.08, h], [-z, z], look.beam, 'xXYyzZ', true);
    if (lod === 0) return;
    // Pano da loja, caído na frente.
    slab(b, [-0.75, 0.75], [0.3, h - 0.08], [-z + 0.03, -z + 0.04], shipPaint('cloth', SHOP_COLORS[shop ?? 'buyer']), 'z');
    front(b, 0, 0.36, -z + 0.02, 0.5, 0.5, -1, WARES_DECALS[`${shop ?? 'buyer'}Sign`]);
    for (const at of [-x + 0.1, -0.85, 0.85, x - 0.1]) slab(b, [at - 0.05, at + 0.05], [0, h - 0.08], [-z + 0.03, -z + 0.06], look.beam, 'xXz');
    TOP[shop ?? 'buyer'](b, look, h, lod);
  },

  shelf({ b, look, lod }, { width: w, height: h, depth: d, shop }) {
    const [x, z] = [w / 2, d / 2];
    const decal = WARES_DECALS[`${shop ?? 'buyer'}Goods`];
    slab(b, [-x, x], [0, h], [-z, z], look.wood, lod === 0 ? 'xXYz' : 'xXY', true);
    if (lod === 0) return;
    const [inner, rows, deep] = [w - 0.16, 3, lod > 0 ? 0.14 : 0.02];
    for (let row = 0; row < rows; row++) {
      for (let k = 0; k < 3; k++) front(b, -inner / 2 + (inner * (k + 0.5)) / 3, (h * row) / rows, -z + deep, inner / 3, h / rows, -1, decal);
    }
    for (const side of [-1, 1]) slab(b, [side * (x - 0.04) - 0.04, side * (x - 0.04) + 0.04], [0, h], [-z, -z + deep], look.beam, 'xXz');
    if (lod > 0) for (let row = 0; row <= rows; row++) slab(b, [-x + 0.08, x - 0.08], [Math.max(0, (h * row) / rows - 0.03), (h * row) / rows + (row < rows ? 0.03 : 0)], [-z, -z + deep], look.beam, 'Yyz', true);
  },

  roof({ b, look, lod }, part) {
    buildRoof(b, look, lod, part);
  },

  awning({ b, look, lod }, { width: w, height: h, depth: d }) {
    // Listras, mais altas junto da loja, com a barra recortada na beira.
    const count = lod > 0 ? 10 : 5;
    const [high, low] = [h + 0.4, 0];
    for (let k = 0; k < count; k++) {
      const [x0, x1] = [-w / 2 + (w * k) / count, -w / 2 + (w * (k + 1)) / count];
      const stripe = look.cloth[k % 2];
      const still: Paint = { layer: shipPaint('cloth').layer, tint: stripe.tint };
      const long = Math.hypot(d, high - low);
      b.quad(v3(x0, low, -d / 2), v3(x0, high, d / 2), v3(x1, high, d / 2), v3(x1, low, -d / 2), still, { uvs: [[x0, 0], [x0, long], [x1, long], [x1, 0]] });
      if (lod > 0) b.tri(v3(x1, low, -d / 2), v3(x0, low, -d / 2), v3((x0 + x1) / 2, low - 0.28, -d / 2 - 0.02), still);
    }
    if (lod > 0) for (const side of [-1, 1]) strut(b, v3(side * (w / 2 - 0.35), -0.35, d / 2 + 0.55), v3(side * (w / 2 - 0.35), low, -d / 2 + 0.06), 0.07, look.beam);
  },

  sign({ b, look, lod }, { width: w, height: h, depth: d, shop }) {
    slab(b, [-w / 2, w / 2], [0, h], [-d / 2, d / 2], look.wood, 'xXYyzZ', true);
    if (lod === 0) return;
    // Em pé sobre o beiral, a placa tem escoras; senão, pende dele.
    const raised = signRaised(look.region, shop ?? 'buyer');
    for (const side of [-1, 1]) slab(b, [side * 0.6 - 0.05, side * 0.6 + 0.05], raised ? [-0.5, 0] : [h, h + 0.12], [d / 2 - 0.02, d / 2 + 0.06], look.beam, 'xXzZ');
    const gold = shipPaint('trim', '#c8963c');
    if (lod > 0) {
      for (const y of [0, h - 0.07]) slab(b, [-w / 2 - 0.03, w / 2 + 0.03], [y, y + 0.07], [-d / 2 - 0.03, d / 2 + 0.03], gold, 'YyzZxX', true);
      for (const side of [-1, 1]) post(b, side * w / 2, 0, 0.07, d + 0.06, 0.07, h - 0.07, gold, 'xXzZ');
    }
    for (const side of [-1, 1] as const) front(b, 0, (h - 0.56) / 2, side * (d / 2 + 0.02), 0.56, 0.56, side, WARES_DECALS[`${shop ?? 'buyer'}Sign`]);
    // Duas faixas pintadas, no lugar do nome.
    if (lod > 0) for (const side of [-1, 1]) for (const face of [-1, 1]) slab(b, [side * 0.52 - 0.17, side * 0.52 + 0.17], [h / 2 - 0.05, h / 2 + 0.05], [face * (d / 2 + 0.01), face * (d / 2 + 0.01)], gold, face < 0 ? 'z' : 'Z', true);
  },

  lamp({ b, look, lod }, { width: w, height: h }) {
    lantern(b, look, lod, 0, w * 0.9, h);
    if (lod > 0) slab(b, [-0.015, 0.015], [h, h + 0.35], [-0.015, 0.015], look.iron, 'xXzZ');
  },

  lampPost({ b, look, lod }, { height: h }) {
    const top = h - 0.34;
    post(b, 0, 0, 0.14, 0.14, 0, top, look.beam, 'xXzZ');
    if (lod > 0) {
      post(b, 0, 0, 0.26, 0.26, 0, 0.3, look.quoin);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) strut(b, v3(0.06 * dx, top - 0.3, 0.06 * dz), v3(0.16 * dx, top, 0.16 * dz), 0.05, look.iron);
    }
    lantern(b, look, lod, top, 0.3, 0.4);
  },

  flag({ b, flying, look, lod }, { height: h }) {
    b.cylinder(v3(0, 0, 0), v3(0, h, 0), 0.07, 0.045, lod ? 4 + lod : 3, look.pole);
    if (lod > 0) {
      post(b, 0, 0, 0.3, 0.3, 0, 0.25, look.quoin);
      b.cylinder(v3(0, h, 0), v3(0, h + 0.14, 0), 0.07, 0.02, 5, shipPaint('trim', '#d8a848'));
    }
    ensign(flying, lod, v3(0, h - 0.1, 0), 1.7, 1.05, look.cloth);
  },

  crates({ b }, { width: w, height: h, depth: d }) {
    box(b, [-w / 2, 0], [0, h / 2], d);
    box(b, [0, w / 2], [0, h / 2], d);
    box(b, [-w / 2, 0], [h / 2, h], d * 0.94);
  },

  barrels({ b, lod }, { width: w, height: h, depth: d }) {
    if (lod === 0) return slab(b, [-w / 2, w / 2], [0, h], [-d / 2, d / 2], shipPaint('cargo'), 'xXYzZ');
    const r = Math.min(w / 4, d / 2) * 0.96;
    for (const [side, tall] of [[-1, h], [1, h * 0.92]]) barrel(b, side * (w / 4), 0, r, tall, lod);
  },

  bench({ b, look, lod }, { width: w, height: h, depth: d }) {
    slab(b, [-w / 2, w / 2], [h - 0.08, h], [-d / 2, d / 2], look.wood, 'xXYyzZ', true);
    if (lod > 0) for (const side of [-1, 1]) slab(b, [side * (w / 2 - 0.25) - 0.05, side * (w / 2 - 0.25) + 0.05], [0, h - 0.08], [-d / 2 + 0.05, d / 2 - 0.05], look.beam, 'xXzZ');
  },

  laundry({ b, look, lod }, { width: w, height: h, depth: d }) {
    for (const side of [-1, 1]) {
      b.cylinder(v3(side * (w / 2), 0, 0), v3(side * (w / 2), h, 0), d / 2, d / 2.6, lod ? 4 + lod : 3, look.pole);
      if (lod > 0) slab(b, [side * (w / 2) - 0.35, side * (w / 2) + 0.35], [h - 0.18, h - 0.1], [-0.03, 0.03], look.beam, 'xXYyzZ', true);
    }
    strut(b, v3(-w / 2, h - 0.1, 0), v3(w / 2, h - 0.1, 0), 0.03, shipPaint('trim', '#a08458'), 3);
    const sheets = [['#f4ead2', 0.7, 1.15], ['#c8624a', 0.5, 0.8], ['#4f86a8', 0.8, 1.3], ['#e0c070', 0.55, 0.9], ['#f4ead2', 0.5, 1.0]] as const;
    let x = -w / 2 + 0.25;
    for (const [color, wide, long] of sheets) {
      hang(b, lod, x, x + wide, h - 0.1, long, shipPaint('cloth', color, 'cloth'));
      x += wide + 0.13;
    }
  },

  hoist({ b, look, lod }, { width: w, height: h }) {
    post(b, 0, 0, w * 0.75, w * 0.75, 0, h, look.beam);
    const [reach, arm] = [2.1, h - 0.3];
    slab(b, [-0.08, 0.08], [arm, arm + 0.16], [-reach, 0.5], look.beam, 'xXYyzZ');
    strut(b, v3(0, arm - 0.9, 0), v3(0, arm, -1.1), 0.11, look.beam);
    if (lod === 0) return;
    const rope = shipPaint('trim', '#a08458');
    strut(b, v3(0, arm, -reach + 0.15), v3(0, arm - 0.55, -reach + 0.15), 0.035, rope, 3);
    strut(b, v3(0, h - 0.05, 0.1), v3(0.12, 0.95, 0.12), 0.03, rope, 3);
    // Moitão e um fardo suspenso, acima das cabeças.
    post(b, 0, -reach + 0.15, 0.16, 0.12, arm - 0.15, arm + 0.02, look.iron, 'xXyzZ');
    if (lod > 0) b.cylinder(v3(0, arm - 0.95, -reach + 0.15), v3(0, arm - 0.5, -reach + 0.15), 0.28, 0.1, 6, shipPaint('canvas'), true);
  },
};

const SHOP_COLORS: Record<Shop, string> = { buyer: '#2f6a50', grocer: '#a83e2c', dyer: '#34609c' };

/** Lanterna de quatro vidros, com a base em `y`. */
function lantern(b: MeshBuilder, look: Look, lod: Lod, y: number, width: number, height: number): void {
  const half = width / 2;
  const pane = shipPaint('tackle', '#ffffff', 'lamp');
  const [low, high] = [y + 0.04, y + height * 0.76];
  for (let k = 0; k < 4; k++) {
    const turn = new Matrix4().makeRotationY((k * Math.PI) / 2);
    b.with(turn, () => picture(b, [v3(-half * 0.8, low, half * 0.8), v3(half * 0.8, low, half * 0.8), v3(half * 0.95, high, half * 0.95), v3(-half * 0.95, high, half * 0.95)], DECALS.lampPaneLarge, pane));
  }
  if (lod === 0) return;
  post(b, 0, 0, width, width, y, low, look.iron, 'xXYyzZ');
  taper(b, [0, 0], [width * 1.15, width * 1.15], [0.05, 0.05], high, y + height, look.iron);
}

/** Pano de bandeira preso a um mastro, em duas faixas, com a beira solta a `w` metros dele. */
export function ensign(b: MeshBuilder, lod: Lod, top: Vector3, w: number, h: number, [first, second]: readonly [Paint, Paint]): void {
  const steps = [1, 4, 6][lod];
  for (let k = 0; k < steps; k++) {
    for (const [paint, y0, y1] of [[first, -h / 2, 0], [second, -h, -h / 2]] as const) {
      const at = (i: number, y: number): Vector3 => v3(top.x + (w * i) / steps, top.y + y - 0.1 * (i / steps) * h, top.z);
      const uv = (i: number, y: number): UV => [(w * i) / steps, y];
      b.quad(at(k, y0), at(k + 1, y0), at(k + 1, y1), at(k, y1), paint, { uvs: [uv(k, y0), uv(k + 1, y0), uv(k + 1, y1), uv(k, y1)] });
    }
  }
}

/** Pano pendurado numa corda. */
function hang(b: MeshBuilder, lod: Lod, x0: number, x1: number, top: number, long: number, paint: Paint): void {
  const rows = lod > 0 ? 3 : 1;
  for (let k = 0; k < rows; k++) {
    const [v0, v1] = [(long * k) / rows, (long * (k + 1)) / rows];
    b.quad(v3(x0, top - v1, 0), v3(x1, top - v1, 0), v3(x1, top - v0, 0), v3(x0, top - v0, 0), paint, { uvs: [[v1, x0], [v1, x1], [v0, x1], [v0, x0]] });
  }
}

/** Caixote com as tábuas em todas as faces à vista. */
function box(b: MeshBuilder, [x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number], depth: number): void {
  const z = depth / 2;
  const [a, c] = [x0 + 0.02, x1 - 0.02];
  const sides: [Vector3, Vector3][] = [[v3(a, 0, z), v3(c, 0, z)], [v3(c, 0, -z), v3(a, 0, -z)], [v3(c, 0, z), v3(c, 0, -z)], [v3(a, 0, -z), v3(a, 0, z)]];
  for (const [p, q] of sides) picture(b, [p.clone().setY(y0), q.clone().setY(y0), q.clone().setY(y1), p.clone().setY(y1)], DECALS.crate);
  picture(b, [v3(a, y1, z), v3(c, y1, z), v3(c, y1, -z), v3(a, y1, -z)], DECALS.crate);
}

function barrel(b: MeshBuilder, x: number, z: number, r: number, height: number, lod: Lod): void {
  const sides = [4, 6, 8][lod];
  const paint = shipPaint('cargo');
  const around = DECALS.barrelSide.w / 64;
  const [u0, tall] = [0, DECALS.barrelSide.h / 64];
  // O bojo no meio: dois troncos de cone, com a textura seguindo de um ao outro.
  const rings = lod > 0 ? [[0, 0.86], [0.5, 1], [1, 0.86]] : [[0, 0.94], [1, 0.94]];
  const at = (k: number, [t, wide]: readonly number[]): Vector3 => {
    const angle = (2 * Math.PI * k) / sides;
    return v3(x + r * wide * Math.cos(angle), t * height, z - r * wide * Math.sin(angle));
  };
  for (let j = 0; j < rings.length - 1; j++) {
    for (let k = 0; k < sides; k++) {
      const normal = (n: number): Vector3 => v3(Math.cos((2 * Math.PI * n) / sides), 0, -Math.sin((2 * Math.PI * n) / sides));
      const uv = (n: number, t: number): UV => [u0 + (around * n) / sides, t * tall];
      b.quad(at(k, rings[j]), at(k + 1, rings[j]), at(k + 1, rings[j + 1]), at(k, rings[j + 1]), paint, {
        uvs: [uv(k, rings[j][0]), uv(k + 1, rings[j][0]), uv(k + 1, rings[j + 1][0]), uv(k, rings[j + 1][0])],
        normals: [normal(k), normal(k + 1), normal(k + 1), normal(k)],
      });
    }
  }
  const lid = DECALS.barrelTop;
  const [cu, cv, rr] = [(lid.x + lid.w / 2) / 64, (lid.y + lid.h / 2) / 64, lid.w / 128];
  const top = Array.from({ length: sides }, (_, k) => at(k, rings[rings.length - 1]));
  const uv = (k: number): UV => [cu + rr * Math.cos((2 * Math.PI * k) / sides), cv + rr * Math.sin((2 * Math.PI * k) / sides)];
  for (let k = 1; k < sides - 1; k++) b.tri(top[0], top[k], top[k + 1], paint, { uvs: [uv(0), uv(k), uv(k + 1)] });
}

/** O que há em cima do balcão de cada loja. */
const TOP: Record<Shop, (b: MeshBuilder, look: Look, y: number, lod: Lod) => void> = {
  buyer(b, { iron }, y, lod) {
    const gold = shipPaint('trim', '#d09a3c');
    // Balança e o livro aberto.
    strut(b, v3(-1.2, y, 0), v3(-1.2, y + 0.42, 0), 0.04, gold);
    slab(b, [-1.48, -0.92], [y + 0.4, y + 0.43], [-0.02, 0.02], gold, 'YyzZ', true);
    for (const x of [-1.46, -0.94]) b.cylinder(v3(x, y + 0.14, 0), v3(x, y + 0.2, 0), 0.05, 0.12, lod + 4, gold, true);
    post(b, -1.2, 0, 0.22, 0.16, y, y + 0.03, iron, 'xXYzZ');
    for (const side of [-1, 1]) b.quad(v3(0.45, y + 0.03, 0.14), v3(0.45 + side * 0.24, y + 0.06, 0.14), v3(0.45 + side * 0.24, y + 0.06, -0.18), v3(0.45, y + 0.03, -0.18), shipPaint('canvas'));
    for (const [x, z, h] of [[1.25, 0.05, 0.1], [1.36, -0.08, 0.06], [1.15, -0.1, 0.05]]) b.cylinder(v3(x, y, z), v3(x, y + h, z), 0.05, 0.05, 6, gold, 'to');
  },
  grocer(b, { beam }, y, lod) {
    const [loaf, clay] = [shipPaint('trim', '#c88c40'), shipPaint('trim', '#a8583a')];
    post(b, -1.15, 0, 0.7, 0.4, y, y + 0.12, beam, 'xXYzZ');
    for (const [x, z] of [[-1.34, -0.06], [-1.1, 0.07], [-0.95, -0.08]]) b.cylinder(v3(x - 0.13, y + 0.17, z), v3(x + 0.13, y + 0.17, z), 0.09, 0.07, lod + 4, loaf, true);
    for (const [x, r] of [[0.95, 0.13], [1.3, 0.1]]) {
      b.cylinder(v3(x, y, 0), v3(x, y + 1.6 * r, 0), 0.7 * r, r, lod + 4, clay);
      b.cylinder(v3(x, y + 1.6 * r, 0), v3(x, y + 2.6 * r, 0), r, 0.5 * r, lod + 4, clay, 'to');
    }
  },
  dyer(b, _look, y, lod) {
    for (const [x, z, h, tint] of [[-1.35, 0, 0.11, '#3a5a9c'], [-1.35, 0, 0.21, '#c84a3c'], [-1.35, 0, 0.3, '#e8d8a8']] as const) post(b, x, z, 0.5, 0.36, y + h - 0.1, y + h, shipPaint('cloth', tint), 'xXYzZ');
    b.cylinder(v3(-0.75, y + 0.09, 0.2), v3(-0.75, y + 0.09, -0.24), 0.09, 0.09, lod + 4, shipPaint('cloth', '#2f9c84'), true);
    for (const [x, tint] of [[0.9, '#c83a34'], [1.12, '#2f62a8'], [1.34, '#e0a832']] as const) {
      b.cylinder(v3(x, y, 0.02), v3(x, y + 0.16, 0.02), 0.08, 0.09, lod + 4, shipPaint('trim', '#e8dcc4'));
      b.cylinder(v3(x, y + 0.13, 0.02), v3(x, y + 0.14, 0.02), 0.085, 0.085, lod + 4, shipPaint('trim', tint), 'to');
    }
  },
};
