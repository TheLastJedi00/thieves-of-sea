import { Vector3 } from 'three';
import { v3 } from '../core/mesh-builder';
import { SKINS, buildModel, type Model, type ModelBuilder, type SkinName } from './models';

/**
 * Formas dos animais, com a frente em -Z e os pés na origem (o peixe, o meio do corpo; a gaivota, a barriga). As
 * patas, a cabeça, as asas e a cauda são partes: o shader as gira.
 */

/** Uma fatia do corpo: lugar ao longo dele, meia largura, barriga e dorso, e a coluna da pele, em pixels. */
type Slice = readonly [z: number, half: number, belly: number, back: number, u: number];

/** Corpo em fatias, com normais suaves. A pele sobe da barriga ao dorso, igual dos dois lados. */
function loft(b: ModelBuilder, name: SkinName, slices: readonly Slice[], sides: number): void {
  const { h } = SKINS[name];
  const loops = slices.map(([z, half, belly, back, u]) => {
    const middle = (belly + back) / 2;
    return Array.from({ length: sides + 1 }, (_, i) => {
      // Com lados pares, uma aresta em cima e outra embaixo: dorso e ventre bem definidos.
      const angle = (2 * Math.PI * i) / sides;
      const [x, y] = [Math.sin(angle), -Math.cos(angle)];
      return { at: v3(half * x, middle + ((back - belly) / 2) * y, z), normal: v3(x / Math.max(half, 0.01), y / Math.max((back - belly) / 2, 0.01), 0).normalize(), uv: [u, (h * (1 + y)) / 2] as const };
    });
  });
  for (let s = 0; s + 1 < loops.length; s++) {
    for (let i = 0; i < sides; i++) {
      const corners = [loops[s][i], loops[s][i + 1], loops[s + 1][i + 1], loops[s + 1][i]];
      const [p, q, r, t] = corners.map(({ at }) => at);
      b.quad(name, [p, q, r, t], { uvs: corners.map(({ uv }) => uv), normals: corners.map(({ normal }) => normal), shade: corners.map(({ uv }) => 0.72 + (0.28 * uv[1]) / h) });
    }
  }
}

/** Tira reta de `from` a `to`, com largura nas duas pontas, na direção `across`. */
function strip(b: ModelBuilder, name: SkinName, from: Vector3, to: Vector3, widths: readonly [number, number], across: Vector3, shade = 1): void {
  const edge = (at: Vector3, k: number): Vector3 => at.clone().addScaledVector(across, k);
  b.quad(name, [edge(from, -widths[0] / 2), edge(from, widths[0] / 2), edge(to, widths[1] / 2), edge(to, -widths[1] / 2)], { shade });
}
const X = v3(1, 0, 0);
const Z = v3(0, 0, 1);

/** Patas em diagonal andam juntas. */
const diagonal = (x: number, z: number): 'legA' | 'legB' => (x > 0 === z > 0 ? 'legA' : 'legB');

const pigNear = buildModel('large', (b) => {
  // Dorso alto nas cruzes e garupa caída: porco-do-mato, e não de chiqueiro.
  loft(b, 'pigBody', [[0.5, 0.05, 0.42, 0.52, 0], [0.4, 0.17, 0.27, 0.62, 5], [-0.05, 0.2, 0.22, 0.68, 16], [-0.38, 0.13, 0.32, 0.66, 5]], 6);
  b.jointed('head', v3(0, 0.5, -0.32), () => {
    loft(b, 'pigHead', [[-0.28, 0.14, 0.32, 0.64, 0], [-0.52, 0.1, 0.32, 0.56, 8], [-0.76, 0.055, 0.33, 0.44, 16]], 6);
    b.quad('pigHead', [v3(-0.055, 0.33, -0.76), v3(0.055, 0.33, -0.76), v3(0.055, 0.44, -0.76), v3(-0.055, 0.44, -0.76)], { uvs: [[13, 4], [16, 4], [16, 9], [13, 9]], normals: v3(0, 0, -1) });
    for (const side of [-1, 1]) b.quad('pigBody', [v3(side * 0.05, 0.58, -0.42), v3(side * 0.13, 0.54, -0.42), v3(side * 0.17, 0.68, -0.45), v3(side * 0.17, 0.68, -0.45)], { uvs: [[2, 2], [7, 2], [5, 9], [5, 9]] });
  });
  for (const x of [-0.11, 0.11]) {
    for (const z of [-0.26, 0.32]) {
      b.jointed(diagonal(x, z), v3(x, 0.34, z), () => {
        b.tube('pigBody', [{ at: v3(x, 0.36, z), radius: 0.07, v: 11, shade: 0.7 }, { at: v3(x * 0.95, 0, z), radius: 0.032, v: 15, shade: 0.55 }], 3, 0.6);
      });
    }
  }
  b.jointed('tail', v3(0, 0.55, 0.47), () => strip(b, 'pigBody', v3(0, 0.55, 0.47), v3(0, 0.36, 0.56), [0.03, 0.05], X, 0.7));
});

const pigMiddle = buildModel('small', (b) => {
  loft(b, 'pigBody', [[0.47, 0.13, 0.32, 0.6, 0], [-0.36, 0.18, 0.24, 0.68, 16]], 4);
  b.jointed('head', v3(0, 0.5, -0.32), () => loft(b, 'pigHead', [[-0.3, 0.13, 0.32, 0.64, 0], [-0.76, 0.06, 0.33, 0.44, 16]], 4));
  b.quad('pigBody', [v3(-0.13, 0.46, 0.47), v3(0, 0.32, 0.47), v3(0.13, 0.46, 0.47), v3(0, 0.6, 0.47)], { normals: Z });
  for (const z of [-0.26, 0.32]) b.jointed(z > 0 ? 'legA' : 'legB', v3(0, 0.34, z), () => strip(b, 'pigBody', v3(0, 0.36, z), v3(0, 0, z), [0.26, 0.2], X, 0.6));
  strip(b, 'pigBody', v3(0, 0.55, 0.47), v3(0, 0.36, 0.56), [0.04, 0.05], X, 0.7);
});

const henNear = buildModel('large', (b) => {
  // Peito cheio e baixo, dorso em sela e a cauda em pé.
  loft(b, 'henBody', [[0.19, 0.03, 0.24, 0.32, 2], [0.06, 0.1, 0.14, 0.31, 7], [-0.08, 0.105, 0.12, 0.3, 12], [-0.18, 0.05, 0.17, 0.29, 16]], 6);
  for (const side of [-1, 1]) b.quad('henBody', [v3(side * 0.015, 0.24, 0.13), v3(side * 0.05, 0.27, 0.3), v3(side * 0.03, 0.45, 0.29), v3(0, 0.32, 0.1)], { uvs: [[3, 2], [0, 2], [0, 14], [3, 14]] });
  for (const side of [-1, 1]) b.quad('henBody', [v3(side * 0.06, 0.245, 0.17), v3(side * 0.116, 0.165, -0.02), v3(side * 0.118, 0.215, -0.13), v3(side * 0.085, 0.275, -0.04)], { uvs: [[3, 9], [8, 4], [13, 7], [9, 12]] });
  b.jointed('head', v3(0, 0.25, -0.12), () => {
    // Pescoço curto e grosso na base, e a cabeça miúda adiante do peito.
    b.tube('henHead', [{ at: v3(0, 0.21, -0.09), radius: 0.078, v: 0 }, { at: v3(0, 0.31, -0.155), radius: 0.045, v: 4 }, { at: v3(0, 0.36, -0.175), radius: 0.04, v: 9 }, { at: v3(0, 0.395, -0.17), radius: 0.014, v: 11 }], 4, 0.45);
    for (const side of [-1, 1]) b.quad('beak', [v3(side * 0.018, 0.34, -0.21), v3(0, 0.335, -0.26), v3(0, 0.35, -0.26), v3(side * 0.012, 0.365, -0.21)], {});
    b.quad('comb', [v3(0, 0.375, -0.21), v3(0, 0.38, -0.13), v3(0, 0.42, -0.125), v3(0, 0.415, -0.2)], { normals: v3(1, 0.4, 0) });
    b.quad('comb', [v3(-0.012, 0.29, -0.215), v3(0.012, 0.29, -0.215), v3(0.012, 0.335, -0.21), v3(-0.012, 0.335, -0.21)], {});
  });
  for (const side of [-1, 1]) {
    b.jointed(side > 0 ? 'legA' : 'legB', v3(side * 0.05, 0.16, 0), () => {
      strip(b, 'beak', v3(side * 0.05, 0.16, 0), v3(side * 0.05, 0.01, 0.01), [0.05, 0.018], X, 0.8);
      strip(b, 'beak', v3(side * 0.05, 0.16, 0), v3(side * 0.05, 0.01, 0.01), [0.05, 0.018], Z, 0.8);
      b.quad('beak', [v3(side * 0.05 - 0.035, 0.008, -0.05), v3(side * 0.05 + 0.035, 0.008, -0.05), v3(side * 0.05 + 0.008, 0.012, 0.03), v3(side * 0.05 - 0.008, 0.012, 0.03)], { normals: v3(0, 1, 0), shade: 0.8 });
    });
  }
});

const henMiddle = buildModel('small', (b) => {
  loft(b, 'henBody', [[0.16, 0.05, 0.2, 0.31, 2], [-0.14, 0.1, 0.12, 0.3, 16]], 4);
  b.quad('henBody', [v3(0, 0.22, 0.12), v3(0, 0.27, 0.3), v3(0, 0.45, 0.29), v3(0, 0.31, 0.08)], { uvs: [[3, 2], [0, 2], [0, 14], [3, 14]], normals: v3(1, 0.5, 0) });
  b.jointed('head', v3(0, 0.25, -0.12), () => {
    b.tube('henHead', [{ at: v3(0, 0.21, -0.1), radius: 0.08, v: 0 }, { at: v3(0, 0.38, -0.175), radius: 0.035, v: 9 }], 3, 0.45);
    b.quad('beak', [v3(0, 0.34, -0.2), v3(0, 0.335, -0.26), v3(0, 0.35, -0.26), v3(0, 0.37, -0.2)], { normals: v3(1, 0.5, 0) });
    b.quad('comb', [v3(0, 0.375, -0.21), v3(0, 0.38, -0.13), v3(0, 0.42, -0.125), v3(0, 0.415, -0.2)], { normals: v3(1, 0.4, 0) });
  });
  for (const side of [-1, 1]) b.jointed(side > 0 ? 'legA' : 'legB', v3(side * 0.05, 0.16, 0), () => strip(b, 'beak', v3(side * 0.05, 0.16, 0), v3(side * 0.05, 0, 0), [0.05, 0.03], X, 0.8));
});

const gull = buildModel('small', (b) => {
  loft(b, 'gullBody', [[0.24, 0.02, 0.07, 0.11, 0], [-0.04, 0.075, 0, 0.15, 9], [-0.28, 0.03, 0.08, 0.15, 16]], 3);
  strip(b, 'gullBody', v3(0, 0.1, 0.18), v3(0, 0.1, 0.38), [0.06, 0.2], X, 1);
  b.quad('beak', [v3(-0.015, 0.11, -0.27), v3(0.015, 0.11, -0.27), v3(0, 0.09, -0.37), v3(0, 0.09, -0.37)], { normals: v3(0, 1, 0) });
  for (const side of [-1, 1]) {
    b.jointed(side > 0 ? 'wingRight' : 'wingLeft', v3(side * 0.05, 0.13, -0.05), () => {
      // Cotovelo adiante e alto, e a ponta para trás: o M da gaivota contra o céu.
      const [root, elbow, tip] = [v3(side * 0.03, 0.13, -0.05), v3(side * 0.34, 0.2, -0.15), v3(side * 0.8, 0.13, 0.06)];
      const back = (at: Vector3, chord: number): Vector3 => at.clone().add(v3(0, -0.01, chord));
      const wing = (from: Vector3, to: Vector3, chords: readonly [number, number], u0: number, u1: number): void =>
        b.quad('gullWing', [back(from, chords[0]), back(to, chords[1]), to, from], { uvs: [[u0, 5], [u1, 5], [u1, u1 > 12 ? 12 : 15], [u0, 15]], normals: v3(0, 1, 0) });
      wing(root, elbow, [0.24, 0.22], 0, 7);
      wing(elbow, tip, [0.22, 0.04], 7, 16);
    });
  }
});

const crab = buildModel('small', (b) => {
  // Casco largo e baixo, em cunha para a frente, e as pinças erguidas.
  const [front, back] = [-0.09, 0.1];
  b.quad('crab', [v3(-0.09, 0.06, back), v3(0.09, 0.06, back), v3(0.155, 0.11, -0.01), v3(-0.155, 0.11, -0.01)], { uvs: [[2, 0], [14, 0], [16, 8], [0, 8]], normals: v3(0, 1, 0.5) });
  b.quad('crab', [v3(-0.155, 0.11, -0.01), v3(0.155, 0.11, -0.01), v3(0.1, 0.09, front), v3(-0.1, 0.09, front)], { uvs: [[0, 8], [16, 8], [13, 16], [3, 16]], normals: v3(0, 1, -0.4) });
  b.quad('crab', [v3(-0.1, 0.09, front), v3(0.1, 0.09, front), v3(0.06, 0.035, -0.05), v3(-0.06, 0.035, -0.05)], { uvs: [[2, 3], [14, 3], [12, 0], [4, 0]], normals: v3(0, 0, -1), shade: 0.6 });
  for (const side of [-1, 1]) {
    b.quad('crab', [v3(side * 0.1, 0.07, -0.07), v3(side * 0.17, 0.08, -0.12), v3(side * 0.13, 0.13, -0.2), v3(side * 0.06, 0.1, -0.17)], { uvs: [[3, 9], [8, 9], [9, 13], [4, 13]], normals: v3(0, 1, -0.3), shade: 1 });
    for (const [n, z] of [-0.05, 0.01, 0.07].entries()) {
      // Pata em joelho: um quad dobrado do casco ao chão.
      b.jointed((n + (side > 0 ? 1 : 0)) % 2 ? 'stepA' : 'stepB', v3(side * 0.1, 0.08, z), () => {
        const knee = v3(side * 0.2, 0.12, z * 1.5);
        b.quad('crab', [v3(side * 0.11, 0.07, z), knee, v3(side * 0.27, 0, z * 1.9), knee.clone().add(v3(-side * 0.02, -0.045, 0.012))], { uvs: [[3, 5], [6, 8], [9, 5], [6, 4]], normals: v3(side * 0.5, 1, 0), shade: 0.8 });
      });
    }
  }
});

/** Peixe de lado, num plano só, com a cauda à parte: de cima, um lombo fino. */
const fish = (name: 'reefFish' | 'slimFish', length: number): Model =>
  buildModel('small', (b) => {
    const half = length / 2;
    const plane = (z0: number, z1: number, u0: number, u1: number): void =>
      b.quad(name, [v3(0, -half, z0), v3(0, -half, z1), v3(0, half, z1), v3(0, half, z0)], { uvs: [[u0, 0], [u1, 0], [u1, 16], [u0, 16]], normals: v3(0.5, 1, 0) });
    plane(half - 0.3 * length, -half, 4.8, 16);
    b.jointed('tail', v3(0, 0, half - 0.3 * length), () => plane(half, half - 0.3 * length, 0, 4.8));
    strip(b, name, v3(0, 0.12 * length, half - 0.35 * length), v3(0, 0.08 * length, -half + 0.05 * length), [0.06 * length, 0.12 * length], X);
  });

// ---------------------------------------------------------------------------
// Mar das Brasas
// ---------------------------------------------------------------------------

/** Pata aberta para o lado: do quadril sobe ao joelho e desce ao pé, um pouco atrás. */
function sprawled(b: ModelBuilder, side: number, z: number, joint: 'sweepA' | 'sweepB'): void {
  b.jointed(joint, v3(side * 0.08, 0.12, z), () => {
    const knee = v3(side * 0.25, 0.17, z + 0.03);
    b.quad('lizardSkin', [v3(side * 0.08, 0.09, z - 0.04), knee, v3(side * 0.31, 0, z - 0.09), v3(side * 0.17, 0.06, z + 0.07)], { uvs: [[14, 3], [18, 8], [24, 3], [18, 2]], normals: v3(side * 0.4, 1, 0), shade: 0.8 });
  });
}

const lizardNear = buildModel('large', (b) => {
  // Tronco baixo e largo, ombros cheios e a barriga quase no chão.
  loft(b, 'lizardSkin', [[0.34, 0.07, 0.06, 0.17, 6], [0.08, 0.135, 0.02, 0.215, 15], [-0.18, 0.12, 0.03, 0.23, 24], [-0.33, 0.07, 0.09, 0.225, 31]], 6);
  b.jointed('head', v3(0, 0.16, -0.3), () => {
    // Focinho rombudo, de iguana-marinha.
    loft(b, 'lizardHead', [[-0.29, 0.075, 0.09, 0.235, 0], [-0.42, 0.075, 0.09, 0.25, 9], [-0.53, 0.05, 0.1, 0.205, 16]], 4);
    b.quad('lizardHead', [v3(-0.05, 0.1525, -0.53), v3(0, 0.1, -0.53), v3(0.05, 0.1525, -0.53), v3(0, 0.205, -0.53)], { uvs: [[14, 5], [15, 2], [16, 5], [15, 9]], normals: v3(0, 0.2, -1) });
  });
  // Cauda comprida, achatada de lado.
  b.jointed('tail', v3(0, 0.11, 0.32), () => loft(b, 'lizardSkin', [[0.32, 0.065, 0.06, 0.17, 6], [0.62, 0.035, 0.02, 0.11, 3], [1.02, 0.008, 0.01, 0.04, 0]], 3));
  // Crista de espinhos na linha do dorso.
  for (const [z0, z1, y0, y1] of [[0.34, 0.04, 0.165, 0.215], [0.04, -0.33, 0.215, 0.22]]) b.quad('lizardSkin', [v3(0, y0, z0), v3(0, y1, z1), v3(0, y1 + 0.045, z1), v3(0, y0 + 0.045, z0)], { uvs: [[0, 13], [16, 13], [16, 16], [0, 16]], normals: v3(1, 0.6, 0) });
  for (const side of [-1, 1]) {
    sprawled(b, side, -0.2, 'sweepA');
    sprawled(b, side, 0.2, 'sweepB');
  }
});

const lizardMiddle = buildModel('small', (b) => {
  loft(b, 'lizardSkin', [[0.36, 0.07, 0.04, 0.17, 4], [-0.06, 0.13, 0.02, 0.23, 20], [-0.53, 0.05, 0.09, 0.22, 32]], 4);
  b.jointed('tail', v3(0, 0.11, 0.32), () => strip(b, 'lizardSkin', v3(0, 0.12, 0.32), v3(0, 0.015, 1.02), [0.13, 0.02], X, 0.9));
  for (const z of [-0.2, 0.2]) b.jointed(z < 0 ? 'sweepA' : 'sweepB', v3(0, 0.1, z), () => b.quad('lizardSkin', [v3(-0.3, 0, z - 0.08), v3(0, 0.15, z - 0.03), v3(0.3, 0, z - 0.08), v3(0, 0.12, z + 0.06)], { uvs: [[8, 2], [16, 8], [24, 2], [16, 4]], normals: v3(0, 1, 0), shade: 0.75 }));
});

/** Morcego: três faces de corpo, a cara, e uma asa de cada lado, de uma tábua só. O recorte faz os dedos. */
const bat = buildModel('small', (b) => {
  loft(b, 'batBody', [[0.1, 0.02, 0.03, 0.07, 1], [-0.09, 0.045, 0, 0.1, 15]], 3);
  b.quad('batBody', [v3(-0.04, 0.03, -0.09), v3(0.04, 0.03, -0.09), v3(0.045, 0.15, -0.085), v3(-0.045, 0.15, -0.085)], { uvs: [[9, 5], [16, 5], [16, 16], [9, 16]], normals: v3(0, 0.3, -1) });
  for (const side of [-1, 1]) {
    b.jointed(side > 0 ? 'wingRight' : 'wingLeft', v3(side * 0.03, 0.07, 0), () =>
      b.quad('batWing', [v3(side * 0.02, 0.06, 0.16), v3(side * 0.52, 0.09, 0.16), v3(side * 0.52, 0.1, -0.1), v3(side * 0.02, 0.07, -0.1)], { normals: v3(0, 1, 0) }),
    );
  }
});

/** Fragata: asa comprida e quebrada no cotovelo, bico de gancho e a cauda em forquilha. */
const frigate = buildModel('small', (b) => {
  loft(b, 'frigateBody', [[0.36, 0.03, 0.06, 0.12, 0], [-0.04, 0.085, 0, 0.16, 8], [-0.34, 0.04, 0.09, 0.17, 16]], 3);
  // Um quad côncavo, dobrado no meio: são as duas pontas da cauda.
  b.quad('frigateBody', [v3(0, 0.1, 0.24), v3(-0.13, 0.09, 0.78), v3(0, 0.1, 0.48), v3(0.13, 0.09, 0.78)], { uvs: [[2, 13], [0, 11], [3, 12], [6, 11]], normals: v3(0, 1, 0) });
  b.quad('beak', [v3(-0.02, 0.13, -0.33), v3(0.02, 0.13, -0.33), v3(0, 0.12, -0.52), v3(0, 0.09, -0.5)], { normals: v3(0, 1, 0), shade: 0.8 });
  for (const side of [-1, 1]) {
    b.jointed(side > 0 ? 'wingRight' : 'wingLeft', v3(side * 0.06, 0.14, -0.05), () => {
      const wing = (x0: number, x1: number, y0: number, y1: number, u0: number, u1: number): void =>
        b.quad('frigateWing', [v3(side * x0, y0, 0.24), v3(side * x1, y1, 0.24), v3(side * x1, y1, -0.24), v3(side * x0, y0, -0.24)], { uvs: [[u0, 0], [u1, 0], [u1, 16], [u0, 16]], normals: v3(0, 1, 0) });
      wing(0.03, 0.46, 0.13, 0.23, 0, 13);
      wing(0.46, 1.12, 0.23, 0.11, 13, 32);
    });
  }
});

// ---------------------------------------------------------------------------
// Mar dos Rochedos
// ---------------------------------------------------------------------------

/** O que `fn` constrói, erguido pela frente em `angle` radianos, com a origem em `at`. */
function reared(b: ModelBuilder, angle: number, at: Vector3, fn: () => void): void {
  const from = b.quads.length;
  fn();
  for (const { corners } of b.quads.slice(from)) {
    for (const corner of corners) {
      corner.at.applyAxisAngle(X, angle).add(at);
      corner.normal.applyAxisAngle(X, angle);
    }
  }
}

/** Corvo-marinho em pé, de bico erguido e asas abertas para secar, com as penas pendentes. */
const cormorant = buildModel('small', (b) => {
  reared(b, 0.82, v3(0, 0.3, 0.02), () => loft(b, 'cormorantBody', [[0.24, 0.03, -0.03, 0.05, 2], [0.02, 0.092, -0.1, 0.08, 16], [-0.23, 0.045, -0.02, 0.07, 32]], 3));
  // Pescoço e cabeça: uma cunha de dois lados, que acaba no bico.
  for (const side of [-1, 1]) b.quad('cormorantHead', [v3(side * 0.05, 0.4, -0.02), v3(side * 0.03, 0.4, -0.15), v3(0, 0.73, -0.37), v3(side * 0.028, 0.75, -0.19)], { uvs: [[0, 0], [9, 0], [16, 8], [5, 15]], normals: v3(side, 0.4, -0.2) });
  strip(b, 'cormorantBody', v3(0, 0.17, 0.15), v3(0, 0.03, 0.34), [0.07, 0.15], X, 0.8);
  strip(b, 'cormorantBody', v3(0, 0.2, 0.02), v3(0, 0, -0.03), [0.09, 0.13], X, 0.45);
  for (const side of [-1, 1]) {
    b.jointed(side > 0 ? 'wingRight' : 'wingLeft', v3(side * 0.05, 0.46, -0.08), () =>
      b.quad('cormorantWing', [v3(side * 0.05, 0.21, -0.02), v3(side * 0.6, 0.07, 0), v3(side * 0.6, 0.33, -0.07), v3(side * 0.05, 0.47, -0.08)], { normals: v3(0, 0.6, -0.8) }),
    );
  }
});

/** Foca estendida na laje, de cabeça erguida: a barriga no chão, gorda no meio e fina atrás. */
const sealNear = buildModel('large', (b) => {
  loft(b, 'sealBody', [[0.86, 0.05, 0.04, 0.15, 2], [0.5, 0.16, 0.01, 0.3, 17], [0.05, 0.27, 0, 0.44, 34], [-0.35, 0.25, 0, 0.47, 50], [-0.6, 0.18, 0.08, 0.49, 63]], 6);
  b.jointed('head', v3(0, 0.27, -0.5), () => {
    loft(b, 'sealBody', [[-0.5, 0.185, 0.05, 0.49, 50], [-0.7, 0.135, 0.24, 0.58, 63]], 6);
    loft(b, 'sealHead', [[-0.7, 0.135, 0.24, 0.58, 0], [-0.84, 0.115, 0.29, 0.565, 8], [-0.96, 0.05, 0.33, 0.45, 15]], 4);
    b.quad('sealHead', [v3(-0.05, 0.39, -0.96), v3(0, 0.33, -0.96), v3(0.05, 0.39, -0.96), v3(0, 0.45, -0.96)], { uvs: [[14, 7], [15, 6], [16, 7], [15, 9]], normals: v3(0, 0.3, -1) });
  });
  for (const side of [-1, 1]) {
    b.jointed(side > 0 ? 'sweepA' : 'sweepB', v3(side * 0.2, 0.12, -0.28), () =>
      b.quad('sealFlipper', [v3(side * 0.19, 0.12, -0.18), v3(side * 0.47, 0.015, -0.04), v3(side * 0.5, 0.015, -0.24), v3(side * 0.19, 0.12, -0.38)], { normals: v3(side * 0.4, 1, 0) }),
    );
    b.jointed('tail', v3(0, 0.1, 0.76), () =>
      b.quad('sealFlipper', [v3(side * 0.005, 0.07, 0.8), v3(side * 0.03, 0.04, 1.12), v3(side * 0.24, 0.05, 1.08), v3(side * 0.06, 0.13, 0.8)], { normals: v3(side * 0.3, 1, 0) }),
    );
  }
});
const sealMiddle = buildModel('small', (b) => {
  loft(b, 'sealBody', [[0.88, 0.05, 0.02, 0.15, 2], [0.02, 0.275, 0, 0.45, 34], [-0.6, 0.18, 0.05, 0.49, 63]], 4);
  b.jointed('head', v3(0, 0.27, -0.5), () => loft(b, 'sealHead', [[-0.52, 0.175, 0.06, 0.52, 0], [-0.94, 0.06, 0.32, 0.5, 15]], 3));
  b.quad('sealFlipper', [v3(-0.46, 0.015, -0.1), v3(0, 0.16, -0.32), v3(0.46, 0.015, -0.1), v3(0, 0.12, -0.05)], { uvs: [[15, 8], [2, 13], [15, 8], [2, 3]], normals: v3(0, 1, 0) });
});

export const ANIMAL_MODELS = {
  pigNear, pigMiddle, henNear, henMiddle, gull, crab, reefFish: fish('reefFish', 0.5), slimFish: fish('slimFish', 0.42),
  lizardNear, lizardMiddle, bat, frigate,
  cormorant, sealNear, sealMiddle,
} as const satisfies Record<string, Model>;
export type AnimalModelName = keyof typeof ANIMAL_MODELS;
