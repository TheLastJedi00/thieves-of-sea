import { Vector3 } from 'three';
import { isDegenerate, planarBasis, v3 } from '../core/mesh-builder';
import { lerp } from '../core/math';
import { Rng } from '../textures/pixel-art';
import type { PlantKind } from '../world/plants';
import { SKINS, buildModel, type Model, type ModelBuilder, type SkinName } from './models';

/**
 * Formas das plantas e das pedras. As de tronco têm três: de perto, média e um cartão, com o mesmo contorno, para
 * a troca não se notar. A silhueta é da malha; folha, casca e grão são da pele.
 */

const UP = v3(0, 1, 0);
const PX = 64;
const around = (angle: number, y = 0): Vector3 => v3(Math.sin(angle), y, -Math.cos(angle));

// ---------------------------------------------------------------------------
// Palmeira
// ---------------------------------------------------------------------------

/** Altura do tronco, quanto o topo sai do prumo e como ele se curva: 1 é reto, e mais que isso levanta a ponta. */
interface PalmForm {
  readonly height: number;
  readonly lean: number;
  readonly bend: number;
  readonly seed: number;
}
const PALMS = {
  palm: { height: 6, lean: 1.3, bend: 1.9, seed: 3 },
  uprightPalm: { height: 6.6, lean: 0.35, bend: 1.3, seed: 5 },
  // Sai deitada e se ergue: a palmeira de beira de praia.
  bentPalm: { height: 4.8, lean: 3.6, bend: 0.62, seed: 9 },
} as const satisfies Record<string, PalmForm>;

const trunkAt = ({ height, lean, bend }: PalmForm, t: number): Vector3 => v3(0, height * t, -lean * t ** bend);
/** Balanço do tronco, que cresce para o alto, e o das folhas, a mais. */
const TRUNK_SWAY = 0.55;
const FROND_SWAY = 0.6;

/** Folha em arco: sai da coroa a `lift` radianos do chão e verga até a ponta pender. */
function frond(b: ModelBuilder, from: Vector3, o: { angle: number; lift: number; droop: number; length: number; width: number; roll: number; steps: number; shade: number }): void {
  const { w, h } = SKINS.palmFrond;
  const [out, side] = [around(o.angle), around(o.angle + Math.PI / 2)];
  const step = o.length / o.steps;
  let at = from.clone();
  const edges = Array.from({ length: o.steps + 1 }, (_, k) => {
    const t = k / o.steps;
    const rise = o.lift - o.droop * t;
    const along = out.clone().multiplyScalar(Math.cos(rise)).addScaledVector(UP, Math.sin(rise));
    if (k > 0) at = at.clone().addScaledVector(along, step);
    const across = side.clone().applyAxisAngle(out, o.roll * (0.4 + 0.6 * t));
    const normal = across.clone().cross(along);
    if (normal.y < 0) normal.negate();
    // Meio plano, meio da coroa: a copa inteira pega a luz como uma bola achatada.
    normal.addScaledVector(UP, 0.7).addScaledVector(out, 0.35).normalize();
    return { left: at.clone().addScaledVector(across, -o.width / 2), right: at.clone().addScaledVector(across, o.width / 2), normal, t };
  });
  for (let k = 0; k < o.steps; k++) {
    const [p, q] = [edges[k], edges[k + 1]];
    const sway = (t: number): number => TRUNK_SWAY + FROND_SWAY * t;
    const shade = (t: number): number => o.shade * lerp(0.6, 1, t);
    b.quad('palmFrond', [p.right, q.right, q.left, p.left], {
      uvs: [[p.t * w, 0], [q.t * w, 0], [q.t * w, h], [p.t * w, h]],
      normals: [p.normal, q.normal, q.normal, p.normal],
      sway: [sway(p.t), sway(q.t), sway(q.t), sway(p.t)],
      shade: [shade(p.t), shade(q.t), shade(q.t), shade(p.t)],
    });
  }
}

function palmNear(form: PalmForm): Model {
  return buildModel('large', (b) => {
    const rng = new Rng(form.seed);
    const stops = [-0.08, 0.1, 0.4, 0.72, 1];
    const radii = [0.32, 0.2, 0.17, 0.15, 0.14];
    let v = 0;
    let before = trunkAt(form, 0);
    b.tube(
      'palmTrunk',
      stops.map((t, i) => {
        const at = t < 0 ? v3(0, t * form.height, 0) : trunkAt(form, t);
        v += at.distanceTo(before) * PX;
        before = at;
        return { at, radius: radii[i], v, sway: TRUNK_SWAY * Math.max(0, t) ** 2, shade: i === stops.length - 1 ? 0.6 : 1 };
      }),
      4,
      4,
    );
    const crown = trunkAt(form, 1);
    // Três andares: folhas novas em pé, as do meio abertas e as velhas pendentes.
    const tiers = [{ count: 4, lift: 1.2, droop: 1.75, length: 2.9, shade: 1 }, { count: 5, lift: 0.3, droop: 1.35, length: 3.1, shade: 0.85 }];
    for (const [n, { count, lift, droop, length, shade }] of tiers.entries()) {
      for (let i = 0; i < count; i++) {
        frond(b, crown, {
          angle: ((i + n * 0.35) / count) * 2 * Math.PI + rng.range(-0.2, 0.2),
          lift: lift + rng.range(-0.15, 0.15), droop: droop + rng.range(-0.15, 0.2), length: length * rng.range(0.92, 1.08),
          width: 1.15, roll: (i % 2 ? 1 : -1) * rng.range(0.25, 0.5), steps: 3, shade,
        });
      }
    }
  });
}

/** Duas tábuas cruzadas no lugar do tronco. */
function crossedTrunk(b: ModelBuilder, name: SkinName, stops: readonly Vector3[], width: number, sway: readonly number[]): void {
  for (const side of [v3(1, 0, 0), v3(0, 0, 1)]) {
    const facing = side.clone().cross(UP).add(side).normalize();
    for (let i = 0; i + 1 < stops.length; i++) {
      const [low, high] = [stops[i], stops[i + 1]];
      const edge = (at: Vector3, k: number): Vector3 => at.clone().addScaledVector(side, (k * width) / 2);
      const { w } = SKINS[name];
      b.quad(name, [edge(low, -1), edge(low, 1), edge(high, 1), edge(high, -1)], {
        uvs: [[0, low.y * PX], [w, low.y * PX], [w, high.y * PX], [0, high.y * PX]],
        normals: facing, sway: [sway[i], sway[i], sway[i + 1], sway[i + 1]],
      });
    }
  }
}

function palmMiddle(form: PalmForm): Model {
  return buildModel('small', (b) => {
    const rng = new Rng(form.seed);
    crossedTrunk(b, 'palmTrunk', [v3(0, -0.4, 0), trunkAt(form, 0.5), trunkAt(form, 1)], 0.36, [0, TRUNK_SWAY / 4, TRUNK_SWAY]);
    const crown = trunkAt(form, 1).addScaledVector(UP, 0.35);
    for (let i = 0; i < 8; i++) {
      const high = i % 2 === 0;
      frond(b, crown, { angle: (i / 8) * 2 * Math.PI + rng.range(-0.15, 0.15), lift: high ? 0.42 : -0.34, droop: 0, length: high ? 2.5 : 2.7, width: 1.45, roll: (i % 4 < 2 ? 1 : -1) * 0.5, steps: 1, shade: high ? 1 : 0.85 });
    }
  });
}

/** Cartão virado para o olho: x vai para o lado, e z, para o rumo da planta. */
function card(name: SkinName, width: number, height: number, o: { lean?: number; sway?: number; shade?: number; sink?: number } = {}): Model {
  const { lean = 0, sway = 0, shade = 1, sink = 0 } = o;
  const [half, z] = [width / 2, -lean];
  return buildModel('card', (b) =>
    b.quad(name, [v3(-half, -sink, 0), v3(half, -sink, 0), v3(half, height - sink, z), v3(-half, height - sink, z)], { normals: v3(0, 1, 0.55), sway: [0, 0, sway, sway], shade: [shade * 0.8, shade * 0.8, shade, shade] }),
  );
}

/** No desenho, o tronco acaba no pixel 31 de 48, e as folhas passam muito dele: a escala fica entre as duas alturas. */
const palmFar = (form: PalmForm): Model => {
  const scale = (form.height + 1.9) / 46;
  return card('palmFar', 32 * 0.19, 48 * scale, { lean: form.lean * (48 / 31), sway: TRUNK_SWAY + 0.1, shade: 0.74 });
};

// ---------------------------------------------------------------------------
// Copas de folha
// ---------------------------------------------------------------------------

interface Crown {
  readonly skin?: SkinName;
  /** Luz que chega ao fundo da copa, de 0 a 1. */
  readonly depth?: number;
  readonly center: Vector3;
  readonly radius: Vector3;
  readonly count: number;
  readonly tuft: number;
  readonly seed: number;
  readonly sway: number;
}

/** Copa em tufos espalhados por uma casca achatada, com normais que saem do meio dela: a luz a mostra redonda. */
function crown(b: ModelBuilder, { skin = 'treeCrown', depth = 0.42, center, radius, count, tuft, seed, sway }: Crown): void {
  const rng = new Rng(seed);
  for (let i = 0; i < count; i++) {
    // Espiral de Fibonacci, sem o fundo da copa.
    const y = 1 - (1.5 * (i + 0.5)) / count;
    const angle = i * 2.39996 + rng.range(-0.3, 0.3);
    const flat = Math.sqrt(1 - y * y);
    const out = v3(flat * Math.sin(angle), y, -flat * Math.cos(angle));
    const at = center.clone().add(out.clone().multiply(radius).multiplyScalar(rng.range(0.68, 0.9)));
    // De frente para fora, com um giro ao acaso, para nenhum tufo ficar de lado para todos.
    const facing = out.clone().add(v3(rng.range(-0.5, 0.5), rng.range(-0.3, 0.5), rng.range(-0.5, 0.5))).normalize();
    const side = new Vector3().crossVectors(UP, facing).normalize().applyAxisAngle(facing, rng.range(-Math.PI, Math.PI));
    const top = new Vector3().crossVectors(facing, side);
    const half = (tuft * rng.range(0.85, 1.12)) / 2;
    const point = (u: number, v: number): Vector3 => at.clone().addScaledVector(side, u * half).addScaledVector(top, v * half);
    const points = [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1)] as const;
    b.quad(skin, points, {
      normals: points.map((p) => p.clone().sub(center).divide(radius).normalize().addScaledVector(UP, 0.35)),
      // O que encosta no chão não se move.
      sway: points.map((p) => sway * Math.min(1, Math.max(0, p.y))),
      shade: points.map((p) => lerp(depth, 1, Math.min(1, Math.max(0, 0.5 + (0.62 * (p.y - center.y)) / radius.y)))),
    });
  }
}

const TREE = { center: v3(0.2, 5.1, 0), radius: v3(3.2, 2.1, 3.2) };
const MANGROVE = { center: v3(0, 3.4, 0), radius: v3(2.7, 1.5, 2.7) };

const treeNear = buildModel('large', (b) => {
  const ring = (y: number, radius: number, x: number, z: number, sway = 0) => ({ at: v3(x, y, z), radius, v: y * PX, sway, shade: y > 3 ? 0.55 : 1 });
  b.tube('bark', [ring(-0.4, 0.5, 0, 0), ring(0.7, 0.3, 0.05, 0), ring(4.2, 0.2, 0.25, -0.1, 0.1)], 4, 5);
  // Dois galhos que entram na copa.
  for (const [x, z] of [[1.7, 0.6], [-1.4, -0.9]]) {
    const [from, to] = [v3(0.15, 2.7, 0), v3(x, 4.5, z)];
    b.quad('bark', [from.clone().add(v3(0, -0.14, 0)), to.clone().add(v3(0, -0.08, 0)), to.clone().add(v3(0, 0.08, 0)), from.clone().add(v3(0, 0.14, 0))], { uvs: [[0, 0], [0, 140], [16, 140], [16, 0]], normals: v3(z, 0.4, -x), sway: [0, 0.12, 0.12, 0], shade: 0.7 });
  }
  crown(b, { ...TREE, count: 38, tuft: 2.5, seed: 21, sway: 0.3 });
});
const treeMiddle = buildModel('small', (b) => {
  crossedTrunk(b, 'bark', [v3(0, -0.4, 0), v3(0.2, 4.2, 0)], 0.6, [0, 0.1]);
  crown(b, { ...TREE, count: 10, tuft: 4.3, seed: 22, sway: 0.3 });
});

/** Raiz em arco: sai do tronco quase deitada e entra na água a prumo. */
function root(b: ModelBuilder, angle: number, reach: number, top: number): void {
  const [out, side] = [around(angle), around(angle + Math.PI / 2)];
  const spots = [[0.05, top], [0.72, top * 0.72], [1, -0.6]].map(([r, y]) => out.clone().multiplyScalar(r * reach).setY(y));
  const edge = (at: Vector3, k: number, width: number): Vector3 => at.clone().addScaledVector(side, k * width).addScaledVector(UP, k * width * 0.5);
  for (let i = 0; i < 2; i++) {
    const [p, q] = [spots[i], spots[i + 1]];
    b.quad('bark', [edge(p, -1, 0.09), edge(q, -1, 0.07), edge(q, 1, 0.07), edge(p, 1, 0.09)], { uvs: [[0, i * 70], [0, i * 70 + 70], [12, i * 70 + 70], [12, i * 70]], normals: out.clone().add(UP), shade: i === 0 ? 0.75 : 1 });
  }
}
const mangroveNear = buildModel('large', (b) => {
  b.tube('bark', [{ at: v3(0, 1, 0), radius: 0.2, v: 0 }, { at: v3(0.1, 2.9, 0), radius: 0.14, v: 122, shade: 0.55 }], 4, 3);
  for (let i = 0; i < 8; i++) root(b, (i / 8) * 2 * Math.PI + (i % 3) * 0.2, i % 2 ? 1.5 : 1.15, i % 2 ? 1.5 : 1.9);
  crown(b, { ...MANGROVE, count: 28, tuft: 2.1, seed: 31, sway: 0.22 });
});
const mangroveMiddle = buildModel('small', (b) => {
  // As raízes, em duas tábuas cruzadas com o desenho do cartão de longe.
  const { w } = SKINS.mangroveFar;
  for (const side of [v3(1, 0, 0), v3(0, 0, 1)]) {
    const at = (k: number, y: number): Vector3 => side.clone().multiplyScalar(k * 1.7).setY(y);
    b.quad('mangroveFar', [at(-1, -0.25), at(1, -0.25), at(1, 2.2), at(-1, 2.2)], { uvs: [[7, 0], [w - 7, 0], [w - 7, 13], [7, 13]], normals: side.clone().cross(UP).add(UP) });
  }
  crown(b, { ...MANGROVE, count: 10, tuft: 3.3, seed: 32, sway: 0.22 });
});

// ---------------------------------------------------------------------------
// Baixas
// ---------------------------------------------------------------------------

/** Tábuas em pé que se cruzam no meio, com o recorte inteiro em cada uma. */
function crossed(b: ModelBuilder, name: SkinName, count: number, width: number, height: number, sway: number, sink = 0.05): void {
  for (let i = 0; i < count; i++) {
    const side = around((i / count) * Math.PI + 0.3);
    const at = (k: number, y: number): Vector3 => side.clone().multiplyScalar((k * width) / 2).setY(y - sink);
    const facing = side.clone().cross(UP);
    b.quad(name, [at(-1, 0), at(1, 0), at(1, height), at(-1, height)], { normals: facing.addScaledVector(UP, 1.4), sway: [0, 0, sway, sway], shade: [0.6, 0.6, 1, 1] });
  }
}

const fern = buildModel('small', (b) => {
  const { w, h } = SKINS.fern;
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * 2 * Math.PI + (i % 2) * 0.35;
    const [out, side] = [around(angle), around(angle + Math.PI / 2)];
    const spots = [v3(0, 0.02, 0), out.clone().multiplyScalar(0.42).setY(0.5), out.clone().multiplyScalar(0.98).setY(0.42)];
    for (let k = 0; k < 2; k++) {
      const [p, q] = [spots[k], spots[k + 1]];
      const edge = (at: Vector3, s: number): Vector3 => at.clone().addScaledVector(side, s * 0.24);
      b.quad('fern', [edge(p, 1), edge(q, 1), edge(q, -1), edge(p, -1)], { uvs: [[(k * w) / 2, 0], [((k + 1) * w) / 2, 0], [((k + 1) * w) / 2, h], [(k * w) / 2, h]], normals: out.clone().multiplyScalar(k * 0.6).add(UP), sway: [k * 0.08, 0.08 + k * 0.08, 0.08 + k * 0.08, k * 0.08], shade: [0.55 + k * 0.35, 0.9 + k * 0.1, 0.9 + k * 0.1, 0.55 + k * 0.35] });
    }
  }
});

const bush = buildModel('small', (b) => {
  crossed(b, 'bush', 3, 1.3, 1.15, 0.14);
  // Tufos por cima fecham o arbusto visto do alto.
  crown(b, { center: v3(0, 0.55, 0), radius: v3(0.6, 0.5, 0.6), count: 5, tuft: 0.8, seed: 41, sway: 0.12 });
});

/** Pedra de cinco lados: saia enterrada, cintura e tampo quase plano, em que se sobe. */
function stone(seed: number, waist: number, height: number, top: number, skin: SkinName = 'rock'): Model {
  return buildModel('small', (b) => {
    const rng = new Rng(seed);
    const loop = (radius: number, y: number, turn: number): Vector3[] =>
      Array.from({ length: 5 }, (_, i) => around(((i + turn) / 5) * 2 * Math.PI + rng.range(-0.16, 0.16)).multiplyScalar(radius * rng.range(0.86, 1.12)).setY(y + rng.range(-0.05, 0.05) * height));
    const [foot, middle, cap] = [loop(waist * 1.08, -0.45, 0), loop(waist, height * 0.5, 0.12), loop(waist * top, height, 0.3)];
    const face = (points: [Vector3, Vector3, Vector3, Vector3], shade: number[]): void => {
      const normal = new Vector3().crossVectors(points[2].clone().sub(points[0]), points[3].clone().sub(points[1])).normalize();
      if (isDegenerate(points[0], points[1], points[2])) return;
      const [u, v] = [new Vector3(), new Vector3()];
      planarBasis(normal, u, v);
      b.quad(skin, points, { uvs: points.map((p) => [p.dot(u) * PX, p.dot(v) * PX]), shade });
    };
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      // O rumo cresce no sentido do relógio: a face olha para fora com os cantos ao contrário.
      face([foot[j], foot[i], middle[i], middle[j]], [0.55, 0.55, 0.9, 0.9]);
      face([middle[j], middle[i], cap[i], cap[j]], [0.9, 0.9, 1, 1]);
    }
    face([cap[3], cap[2], cap[1], cap[0]], [1, 1, 1, 1]);
    face([cap[4], cap[3], cap[0], cap[0]], [1, 1, 1, 1]);
  });
}

/** Marco de caminho: três pedras chatas, cada uma menor e girada sobre a de baixo. */
const cairn = buildModel('small', (b) => {
  const tiers = [
    { y0: -0.15, y1: 0.42, low: 0.44, high: 0.4, sides: 4, turn: 0.2, x: 0 },
    { y0: 0.38, y1: 0.76, low: 0.33, high: 0.35, sides: 4, turn: 0.95, x: 0.04 },
    { y0: 0.72, y1: 1.08, low: 0.27, high: 0.17, sides: 3, turn: 0.5, x: -0.03 },
  ];
  for (const { y0, y1, low, high, sides, turn, x } of tiers) {
    const ring = (radius: number, y: number): Vector3[] => Array.from({ length: sides }, (_, i) => around(turn + (i / sides) * 2 * Math.PI).multiplyScalar(radius).add(v3(x, y, 0)));
    const [foot, cap] = [ring(low, y0), ring(high, y1)];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const width = foot[i].distanceTo(foot[j]) * PX;
      b.quad('cliff', [foot[j], foot[i], cap[i], cap[j]], { uvs: [[0, y0 * PX], [width, y0 * PX], [width, y1 * PX], [0, y1 * PX]], shade: [0.6, 0.6, 1, 1] });
    }
    if (sides === 3) b.quad('cliff', [cap[2], cap[1], cap[0], cap[0]], { uvs: [[0, 0], [20, 0], [10, 18], [10, 18]] });
  }
});

const coral = buildModel('small', (b) => crossed(b, 'coral', 3, 0.95, 0.8, 0.05));

// ---------------------------------------------------------------------------
// Mar das Brasas
// ---------------------------------------------------------------------------

/** Tábuas em pé e, no meio delas, outras deitadas para fora, que enchem a moita vista do alto. */
const clump = (name: SkinName, width: number, height: number, sway: number): Model =>
  buildModel('small', (b) => {
    crossed(b, name, 3, width, height, sway);
    for (let i = 0; i < 3; i++) {
      const angle = ((i + 0.5) / 3) * 2 * Math.PI;
      const [out, side] = [around(angle), around(angle + Math.PI / 2).multiplyScalar(width * 0.42)];
      const [low, high] = [out.clone().multiplyScalar(width * 0.04).setY(height * 0.1), out.clone().multiplyScalar(width * 0.55).setY(height * 0.62)];
      b.quad(name, [low.clone().sub(side), low.clone().add(side), high.clone().add(side), high.clone().sub(side)], { normals: out.clone().multiplyScalar(0.5).add(UP), sway: [0, 0, sway, sway].map((v) => v * 0.6), shade: [0.6, 0.6, 1, 1] });
    }
  });
const heather = clump('heather', 1.3, 0.95, 0.12);
const succulent = clump('succulent', 0.8, 0.5, 0);

/** Samambaia rubra: oito frondes retas em roda, umas quase em pé e outras abertas. */
const redFern = buildModel('small', (b) => {
  const { w, h } = SKINS.redFern;
  for (let i = 0; i < 8; i++) {
    const high = i % 2 === 0;
    const angle = (i / 8) * 2 * Math.PI + (i % 3) * 0.16;
    const [out, side] = [around(angle), around(angle + Math.PI / 2).multiplyScalar(high ? 0.15 : 0.18)];
    const [low, tip] = [out.clone().multiplyScalar(0.03).setY(0.02), out.clone().multiplyScalar(high ? 0.5 : 0.82).setY(high ? 0.72 : 0.36)];
    b.quad('redFern', [low.clone().add(side), tip.clone().add(side), tip.clone().sub(side), low.clone().sub(side)], { uvs: [[0, 0], [w, 0], [w, h], [0, h]], normals: out.clone().multiplyScalar(high ? 0.7 : 0.4).add(UP), sway: [0, 0.14, 0.14, 0], shade: [0.45, high ? 1 : 0.85, high ? 1 : 0.85, 0.45] });
  }
});

/** Farpas de vidro: três tábuas que se abrem do pé, cada uma com o seu tombo. */
const shards = buildModel('small', (b) => {
  for (const [angle, tilt, width, height] of [[0.2, 0.05, 1, 1.6], [1.3, 0.24, 0.9, 1.3], [2.4, -0.2, 0.85, 1.15], [3.6, 0.42, 0.6, 0.85]]) {
    const [side, out] = [around(angle).multiplyScalar(width / 2), around(angle + Math.PI / 2)];
    const [low, high] = [out.clone().multiplyScalar(-0.05).setY(-0.08), out.clone().multiplyScalar(height * Math.sin(tilt)).setY(height * Math.cos(tilt))];
    // Quase de frente para o lado: o vidro brilha numa face só.
    b.quad('obsidianBlades', [low.clone().sub(side), low.clone().add(side), high.clone().add(side), high.clone().sub(side)], { normals: out.clone().addScaledVector(UP, 0.5), shade: [0.7, 0.7, 1, 1] });
  }
});
const sulfur = buildModel('small', (b) => crossed(b, 'sulfurCrystals', 3, 0.7, 0.55, 0));

/** Tronco morto em pé, partido no alto, com dois tocos de galho. */
const snag = buildModel('small', (b) => {
  const ring = (x: number, y: number, z: number, radius: number, shade = 1) => ({ at: v3(x, y, z), radius, v: y * PX, shade });
  b.tube('charredBark', [ring(0, -0.3, 0, 0.27, 0.8), ring(0.14, 1.35, -0.05, 0.16), ring(-0.04, 2.75, -0.38, 0.06)], 4, 4);
  for (const [y, angle, reach, rise] of [[1.45, 0.9, 0.85, 0.6], [2, 3.7, 0.6, 0.55]]) {
    const [from, out] = [v3(0.03, y, -0.12), around(angle)];
    const to = from.clone().addScaledVector(out, reach).addScaledVector(UP, rise);
    // Duas tiras em cruz, finas na ponta.
    for (const across of [UP, around(angle + Math.PI / 2)]) {
      const edge = (at: Vector3, k: number): Vector3 => at.clone().addScaledVector(across, k);
      b.quad('charredBark', [edge(from, -0.07), edge(from, 0.07), edge(to, 0.02), edge(to, -0.02)], { uvs: [[0, 0], [9, 0], [7, 64], [2, 64]], normals: out.clone().cross(across).addScaledVector(UP, 0.6), shade: 0.85 });
    }
  }
});

/** Tronco caído, ao longo do rumo, meio enterrado, com a madeira à mostra nas duas pontas. */
const log = buildModel('small', (b) => {
  const [foot, tip] = [{ at: v3(0.1, 0.16, 1.2), radius: 0.24 }, { at: v3(-0.12, 0.13, -1.25), radius: 0.17 }];
  const middle = { at: v3(0.02, 0.17, 0), radius: 0.21 };
  b.tube('charredBark', [{ ...foot, v: 0 }, { ...middle, v: 77 }, { ...tip, v: 157 }], 4, 4);
  for (const { at, radius } of [foot, tip]) {
    const out = Math.sign(at.z);
    b.quad('charredEnd', [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => at.clone().add(v3(x * radius * out, y * radius, 0.01 * out))) as unknown as readonly [Vector3, Vector3, Vector3, Vector3], { uvs: [[2, 2], [14, 2], [14, 14], [2, 14]], normals: v3(0, 0.3, out) });
  }
  // Um galho partido, em pé.
  for (const across of [v3(1, 0, 0), v3(0, 0, 1)]) {
    const [from, to] = [v3(0, 0.28, -0.35), v3(0.3, 0.85, -0.6)];
    b.quad('charredBark', [from.clone().addScaledVector(across, -0.06), from.clone().addScaledVector(across, 0.06), to.clone().addScaledVector(across, 0.02), to.clone().addScaledVector(across, -0.02)], { uvs: [[0, 0], [8, 0], [6, 44], [2, 44]], normals: across.clone().cross(UP).add(UP) });
  }
});

/** Árvore que o vento entortou: o tronco sai a prumo e se deita para a frente, e a copa é uma cunha, baixa do lado do vento. */
const WIND_TREE = { skin: 'scrubCrown', depth: 0.6, center: v3(0, 3.55, -1.75), radius: v3(1.75, 0.95, 2.3), sway: 0.22 } as const;
const windTreeNear = buildModel('large', (b) => {
  const ring = (y: number, z: number, radius: number, sway = 0) => ({ at: v3(0, y, z), radius, v: y * PX * 1.1, sway, shade: y > 2.5 ? 0.6 : 1 });
  b.tube('bark', [ring(-0.35, 0.05, 0.36), ring(0.7, 0, 0.22), ring(2, -0.45, 0.17, 0.04), ring(3.1, -1.5, 0.1, 0.12)], 4, 4);
  for (const [x, z, y] of [[1.1, -1.6, 3.2], [-1.05, -2, 3.3], [0.2, -3.1, 3.5]]) {
    const [from, to, up] = [v3(0, 2, -0.45), v3(x, y, z), v3(0, 0.07, 0)];
    b.quad('bark', [from.clone().sub(up), to.clone().sub(up), to.clone().add(up), from.clone().add(up)], { uvs: [[0, 0], [0, 110], [12, 110], [12, 0]], normals: v3(z, 0.6, -x), sway: [0.04, 0.12, 0.12, 0.04], shade: 0.7 });
  }
  crown(b, { ...WIND_TREE, count: 29, tuft: 1.75, seed: 61 });
});
const windTreeMiddle = buildModel('small', (b) => {
  crossedTrunk(b, 'bark', [v3(0, -0.35, 0), v3(0, 1.7, -0.3), v3(0, 3.2, -1.5)], 0.42, [0, 0.03, 0.12]);
  crown(b, { ...WIND_TREE, count: 8, tuft: 3, seed: 62 });
});
/** O pé do desenho está no pixel 8 de 32, e a copa vai para o rumo da planta: `leaning` o espelha. */
const windTreeFar = buildModel('card', (b) => {
  const scale = 5 / 30;
  const [left, right, low, high] = [-8 * scale, 24 * scale, -0.2, 32 * scale - 0.2];
  b.quad('windTreeFar', [v3(left, low, 0), v3(right, low, 0), v3(right, high, 0), v3(left, high, 0)], { normals: v3(0, 1, 0.55), sway: [0, 0, 0.2, 0.2], shade: [0.8, 0.8, 1, 1] });
});

// ---------------------------------------------------------------------------
// Mar dos Rochedos
// ---------------------------------------------------------------------------

/** Metros por pixel do cartão do pinheiro. O pé dele está no pixel 14,5 de 48, e a copa vai para o rumo da planta. */
const PINE_SCALE = 0.069;
const PINE_FOOT = 14.5;
/** Tronco que o vento entortou: a mesma curva do cartão. */
const pineTrunk = (y: number): Vector3 => v3(0, y, -0.9 * (y / 3) ** 1.4);
/** Andares de agulhas, nas alturas dos do cartão: lado, altura, avanço, meia largura e meia altura. */
const PINE_PADS = [
  { x: -0.35, y: 1.15, z: 0.12, half: 0.62, thick: 0.2 },
  { x: 0.4, y: 1.4, z: -1.1, half: 0.82, thick: 0.22 },
  { x: -0.62, y: 1.85, z: -0.35, half: 0.78, thick: 0.24 },
  { x: 0.55, y: 2.15, z: -1.35, half: 0.85, thick: 0.24 },
  { x: -0.12, y: 2.62, z: -0.95, half: 0.95, thick: 0.34 },
] as const;
const PINE_SWAY = 0.16;
const padSwing = (y: number): number => (PINE_SWAY * y) / 3;

/** Almofada em pé, com normais que saem do meio do andar: a luz a mostra redonda. */
function pineTuft(b: ModelBuilder, { x, y, z, half, thick }: (typeof PINE_PADS)[number], angle: number, tilt: number, grow = 1): void {
  const center = v3(x, y, z);
  const side = around(angle);
  const top = UP.clone().applyAxisAngle(side, tilt);
  const point = (u: number, v: number): Vector3 => center.clone().addScaledVector(side, u * half * grow).addScaledVector(top, v * thick * 1.75 * grow + 0.05);
  const points = [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1)] as const;
  b.quad('pineCrown', points, { normals: points.map((p) => p.clone().sub(center).multiplyScalar(0.7).addScaledVector(UP, 0.6)), sway: points.map((p) => padSwing(p.y)), shade: [0.62, 0.62, 1, 1] });
}
const pineNear = buildModel('large', (b) => {
  const ring = (y: number, radius: number, shade = 1) => ({ at: y < 0 ? v3(0, y, 0.02) : pineTrunk(y), radius, v: y * PX, sway: y < 0 ? 0 : padSwing(y) * (y / 3), shade });
  b.tube('pineBark', [ring(-0.3, 0.24), ring(0.9, 0.13), ring(2.65, 0.05, 0.7)], 4, 3);
  for (const [n, pad] of PINE_PADS.entries()) {
    // O galho sai do tronco um pouco abaixo do andar.
    const [from, to] = [pineTrunk(pad.y - 0.35), v3(pad.x, pad.y - 0.08, pad.z)];
    const thick = v3(0, 0.035, 0);
    b.quad('pineBark', [from.clone().sub(thick), to.clone().sub(thick), to.clone().add(thick), from.clone().add(thick)], { uvs: [[0, 0], [0, 50], [6, 50], [6, 0]], normals: v3(-to.z, 0.5, to.x).add(v3(0.01, 0, 0)), sway: [padSwing(from.y) * 0.5, padSwing(to.y), padSwing(to.y), padSwing(from.y) * 0.5], shade: 0.75 });
    for (let i = 0; i < 3; i++) pineTuft(b, pad, n * 0.7 + (i / 3) * Math.PI, i % 2 ? 0.35 : -0.35);
    // Ramos abertos em volta, que fecham o andar visto de cima e de baixo.
    for (let i = 0; i < 4; i++) {
      const angle = n * 1.1 + (i / 4) * 2 * Math.PI;
      const [out, across] = [around(angle), around(angle + Math.PI / 2).multiplyScalar(pad.half * 0.42)];
      const [root, tip] = [v3(pad.x, pad.y + 0.03, pad.z).addScaledVector(out, -0.08), v3(pad.x, pad.y + (i % 2 ? 0.02 : 0.14), pad.z).addScaledVector(out, pad.half * 1.12)];
      const { w, h } = SKINS.pineBranch;
      b.quad('pineBranch', [root.clone().add(across), tip.clone().add(across), tip.clone().sub(across), root.clone().sub(across)], { uvs: [[0, 0], [w, 0], [w, h], [0, h]], normals: out.clone().multiplyScalar(0.35).add(UP), sway: [root, tip, tip, root].map((p) => padSwing(p.y)), shade: [0.6, 1, 1, 0.6] });
    }
  }
});
const pineMiddle = buildModel('small', (b) => {
  crossedTrunk(b, 'pineBark', [v3(0, -0.3, 0), pineTrunk(1.2), pineTrunk(2.6)], 0.24, [0, 0.03, 0.12]);
  for (const [n, pad] of PINE_PADS.entries()) {
    pineTuft(b, pad, n * 0.9 + 0.2, 0.2, 1.08);
    if (n === 1 || n >= 3) pineTuft(b, pad, n * 0.9 + 0.2 + Math.PI / 2, -0.2, 1.08);
  }
});
/** Cartão inclinado: o pé está em `foot` pixels, e o alto do desenho pende para o rumo da planta. */
const leaningCard = (name: SkinName, foot: number, scale: number, o: { sway: number; sink: number; shade: number }): Model =>
  buildModel('card', (b) => {
    const { w, h } = SKINS[name];
    const [left, right, low, high] = [-foot * scale, (w - foot) * scale, -o.sink, h * scale - o.sink];
    b.quad(name, [v3(left, low, 0), v3(right, low, 0), v3(right, high, 0), v3(left, high, 0)], { normals: v3(0, 1, 0.55), sway: [0, 0, o.sway, o.sway], shade: [o.shade * 0.8, o.shade * 0.8, o.shade, o.shade] });
  });

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

export const PLANT_MODELS = {
  palmNear: palmNear(PALMS.palm), palmMiddle: palmMiddle(PALMS.palm), palmFar: palmFar(PALMS.palm),
  uprightPalmNear: palmNear(PALMS.uprightPalm), uprightPalmMiddle: palmMiddle(PALMS.uprightPalm), uprightPalmFar: palmFar(PALMS.uprightPalm),
  bentPalmNear: palmNear(PALMS.bentPalm), bentPalmMiddle: palmMiddle(PALMS.bentPalm), bentPalmFar: palmFar(PALMS.bentPalm),
  treeNear, treeMiddle, treeFar: card('treeFar', 8.1, 8.4, { sway: 0.3, sink: 0.3, shade: 0.72 }),
  mangroveNear, mangroveMiddle, mangroveFar: card('mangroveFar', 6.4, 5.9, { sway: 0.22, sink: 0.5, shade: 0.66 }),
  fern, bush, coral,
  boulder: stone(51, 1, 0.95, 0.72), flatRock: stone(52, 1.2, 0.5, 0.82), crag: stone(57, 0.95, 1.7, 0.55),
  block: stone(61, 0.98, 1.2, 0.93, 'cliff'), slate: stone(63, 1.2, 0.38, 0.95, 'cliff'), shard: stone(68, 0.74, 1.85, 0.5, 'cliff'), cairn,
  grass: card('grassTuft', 0.95, 0.85, { sway: 0.2, sink: 0.04 }), flowers: card('flowers', 0.42, 0.75, { sway: 0.16, sink: 0.04 }),
  burntGrass: card('burntTuft', 0.9, 0.7, { sway: 0.16, sink: 0.04 }), redFern, heather, succulent, snag, log, shards, sulfur, pumice: stone(66, 1, 0.8, 0.8, 'pumice'),
  windTreeNear, windTreeMiddle, windTreeFar,
  pineNear, pineMiddle, pineFar: leaningCard('pineFar', PINE_FOOT, PINE_SCALE, { sway: PINE_SWAY, sink: 0.05, shade: 0.9 }),
  moorHeather: card('moorHeather', 0.85, 0.72, { sway: 0.08, sink: 0.05 }), heathGrass: leaningCard('heathTuft', 13.5, 0.026, { sway: 0.14, sink: 0.04, shade: 1 }),
  kelp: card('kelp', 0.62, 0.5, { sink: 0.06 }),
} as const satisfies Record<string, Model>;
export type PlantModelName = keyof typeof PLANT_MODELS;

/** Modelos de uma espécie, do mais perto ao mais longe, e até onde o último vai, em metros. */
export interface Form {
  readonly models: readonly PlantModelName[];
  /** Sem ele, até a copa virar parte do terreno. */
  readonly seen?: number;
}

export const PLANT_FORMS: Readonly<Record<PlantKind, Form>> = {
  palm: { models: ['palmNear', 'palmMiddle', 'palmFar'] },
  uprightPalm: { models: ['uprightPalmNear', 'uprightPalmMiddle', 'uprightPalmFar'] },
  bentPalm: { models: ['bentPalmNear', 'bentPalmMiddle', 'bentPalmFar'] },
  tree: { models: ['treeNear', 'treeMiddle', 'treeFar'] },
  mangrove: { models: ['mangroveNear', 'mangroveMiddle', 'mangroveFar'] },
  fern: { models: ['fern'], seen: 70 },
  bush: { models: ['bush'], seen: 120 },
  grass: { models: ['grass'], seen: 90 },
  flowers: { models: ['flowers'], seen: 90 },
  boulder: { models: ['boulder'], seen: 300 },
  flatRock: { models: ['flatRock'], seen: 220 },
  crag: { models: ['crag'], seen: 400 },
  coral: { models: ['coral'], seen: 90 },
  block: { models: ['block'], seen: 400 },
  slate: { models: ['slate'], seen: 220 },
  shard: { models: ['shard'], seen: 400 },
  cairn: { models: ['cairn'], seen: 260 },
  burntGrass: { models: ['burntGrass'], seen: 110 },
  redFern: { models: ['redFern'], seen: 130 },
  heather: { models: ['heather'], seen: 130 },
  succulent: { models: ['succulent'], seen: 80 },
  snag: { models: ['snag'], seen: 260 },
  log: { models: ['log'], seen: 160 },
  windTree: { models: ['windTreeNear', 'windTreeMiddle', 'windTreeFar'] },
  shards: { models: ['shards'], seen: 200 },
  sulfur: { models: ['sulfur'], seen: 120 },
  pumice: { models: ['pumice'], seen: 400 },
  pine: { models: ['pineNear', 'pineMiddle', 'pineFar'] },
  moorHeather: { models: ['moorHeather'], seen: 110 },
  heathGrass: { models: ['heathGrass'], seen: 100 },
  kelp: { models: ['kelp'], seen: 90 },
};
