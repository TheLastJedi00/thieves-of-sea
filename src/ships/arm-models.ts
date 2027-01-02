import { Color } from 'three';
import { v3, type MeshBuilder, type Paint } from '../core/mesh-builder';
import type { ArmKind } from '../items/items';
import { paint, PAINTS } from './paints';

/**
 * As três armas de mão: a empunhadura na origem e a ponta para +X, com o alto em +Y. Madeira escura, ferro e latão gasto,
 * do catálogo. `near` é a da própria mão; `far`, a dos outros, com até 120 triângulos.
 */

export type ArmDetail = 'near' | 'far';

const WOOD = PAINTS.darkWood;
const IRON = paint('iron', '#d8d4cc');
const STEEL = paint('iron', new Color(1.9, 1.9, 1.85));
const BRASS = paint('trim', '#c08f3a');
const SOOT = paint('iron', '#3a3532');
const LENS = paint('iron', '#9fc4c8');

/** Uma seção de uma barra: o meio dela, o rumo em radianos, meia altura e meia largura. */
type Section = readonly [x: number, y: number, angle: number, tall: number, wide: number];

/** Barra de seção retangular ao longo de uma linha no plano XY, com as duas pontas fechadas. */
function bar(b: MeshBuilder, sections: readonly Section[], paint: Paint): void {
  const corner = ([x, y, a, tall, wide]: Section, up: number, side: number) => v3(x - Math.sin(a) * tall * up, y + Math.cos(a) * tall * up, wide * side);
  for (let i = 0; i + 1 < sections.length; i++) {
    const [p, q] = [sections[i], sections[i + 1]];
    b.quad(corner(p, 1, 1), corner(q, 1, 1), corner(q, 1, -1), corner(p, 1, -1), paint);
    b.quad(corner(p, -1, -1), corner(q, -1, -1), corner(q, -1, 1), corner(p, -1, 1), paint);
    b.quad(corner(p, -1, 1), corner(q, -1, 1), corner(q, 1, 1), corner(p, 1, 1), paint);
    b.quad(corner(p, 1, -1), corner(q, 1, -1), corner(q, -1, -1), corner(p, -1, -1), paint);
  }
  const [first, last] = [sections[0], sections[sections.length - 1]];
  b.quad(corner(first, -1, -1), corner(first, -1, 1), corner(first, 1, 1), corner(first, 1, -1), paint);
  b.quad(corner(last, -1, 1), corner(last, -1, -1), corner(last, 1, -1), corner(last, 1, 1), paint);
}

/** Lâmina: o dorso em cima, o fio embaixo e uma nervura no meio dos dois lados. */
function blade(b: MeshBuilder, sections: readonly (readonly [x: number, back: number, edge: number])[]): void {
  const THICK = 0.007;
  const at = (i: number) => {
    const [x, back, edge] = sections[i];
    return { back: v3(x, back, 0), edge: v3(x, edge, 0), rib: (side: number) => v3(x, back + (edge - back) * 0.35, side * THICK) };
  };
  for (let i = 0; i + 1 < sections.length; i++) {
    const [p, q] = [at(i), at(i + 1)];
    b.quad(p.rib(1), q.rib(1), q.back, p.back, STEEL);
    b.quad(p.edge, q.edge, q.rib(1), p.rib(1), STEEL);
    b.quad(p.back, q.back, q.rib(-1), p.rib(-1), STEEL);
    b.quad(p.rib(-1), q.rib(-1), q.edge, p.edge, STEEL);
  }
}

/** Larga, um pouco curva, com a guarda de ferro em concha e o arco que protege os dedos. */
function sword(b: MeshBuilder, detail: ArmDetail): void {
  const near = detail === 'near';
  const long = [[0.07, 0.022, -0.026], [0.28, 0.028, -0.026], [0.48, 0.046, -0.014], [0.64, 0.074, 0.008], [0.76, 0.106, 0.06]] as const;
  blade(b, near ? long : [long[0], long[2], long[4]]);
  // A ponta.
  const [x, back, edge] = long[4];
  for (const side of [1, -1]) {
    const [p, q, r] = [v3(x, edge, 0), v3(x + 0.06, 0.128, 0), v3(x, back, 0)];
    if (side > 0) b.tri(p, q, r, STEEL);
    else b.tri(r, q, p, STEEL);
  }
  b.cylinder(v3(-0.07, 0, 0), v3(0.05, 0, 0), 0.015, 0.017, near ? 8 : 5, WOOD);
  b.cylinder(v3(-0.1, 0, 0), v3(-0.07, 0, 0), 0.02, 0.024, near ? 8 : 5, IRON, 'from');
  // A concha, aberta para a mão.
  const sides = near ? 10 : 6;
  b.cylinder(v3(0.035, -0.012, 0), v3(0.07, -0.012, 0), 0.066, 0.045, sides, IRON);
  b.cylinder(v3(0.07, -0.012, 0), v3(0.082, -0.006, 0), 0.045, 0.012, sides, IRON);
  bar(b, near ? [[-0.088, -0.018, -1.2, 0.004, 0.009], [-0.05, -0.062, -0.5, 0.004, 0.011], [0.0, -0.075, 0.05, 0.004, 0.012], [0.042, -0.07, 0.2, 0.004, 0.014]] : [[-0.088, -0.018, -0.9, 0.004, 0.011], [0.042, -0.072, 0, 0.004, 0.013]], IRON);
}

/** Tambor de ferro grosso, cabo de madeira curvo e cano que se abre na ponta como um alto-falante. */
function revolver(b: MeshBuilder, detail: ArmDetail): void {
  const near = detail === 'near';
  const sides = near ? 8 : 6;
  bar(b, near ? [[-0.018, 0.022, -2.0, 0.019, 0.015], [-0.032, -0.022, -1.85, 0.02, 0.016], [-0.05, -0.066, -2.1, 0.022, 0.017], [-0.085, -0.104, -2.5, 0.026, 0.019]] : [[-0.018, 0.022, -2.0, 0.019, 0.016], [-0.085, -0.104, -2.3, 0.026, 0.019]], WOOD);
  b.box(v3(0.05, 0.034, 0), v3(0.15, 0.03, 0.026), IRON);
  b.cylinder(v3(0.008, 0.044, 0), v3(0.098, 0.044, 0), 0.037, 0.037, sides, IRON, near ? true : 'from');
  b.cylinder(v3(0.098, 0.056, 0), v3(0.19, 0.056, 0), 0.017, 0.015, sides, IRON);
  const bell = near ? [[0.19, 0.015], [0.238, 0.028], [0.268, 0.052], [0.282, 0.068]] : [[0.19, 0.015], [0.25, 0.032], [0.282, 0.068]];
  for (let i = 0; i + 1 < bell.length; i++) b.cylinder(v3(bell[i][0], 0.056, 0), v3(bell[i + 1][0], 0.056, 0), bell[i][1], bell[i + 1][1], sides, BRASS);
  // Por dentro da boca, a fuligem.
  b.cylinder(v3(0.281, 0.056, 0), v3(0.2, 0.056, 0), 0.062, 0.006, sides, SOOT);
  if (!near) return;
  b.cylinder(v3(0.1, 0.03, 0), v3(0.2, 0.034, 0), 0.007, 0.007, 5, IRON, 'to');
  bar(b, [[-0.012, 0.038, 1.9, 0.008, 0.007], [-0.042, 0.088, 2.3, 0.009, 0.008]], IRON);
  bar(b, [[0.064, 0.02, -1.7, 0.003, 0.006], [0.04, -0.018, -2.9, 0.003, 0.006], [-0.006, -0.012, -4, 0.003, 0.006]], BRASS);
  bar(b, [[0.03, 0.02, -1.4, 0.003, 0.003], [0.022, -0.006, -1.9, 0.003, 0.003]], IRON);
}

/** Coronha longa, cano fino, fecho de pederneira e a luneta de latão. */
function rifle(b: MeshBuilder, detail: ArmDetail): void {
  const near = detail === 'near';
  const sides = near ? 8 : 5;
  bar(b, near
    ? [[-0.4, -0.066, 0.12, 0.062, 0.021], [-0.2, -0.034, 0.14, 0.04, 0.02], [-0.06, -0.006, 0.2, 0.023, 0.017], [0.07, 0.004, 0.04, 0.03, 0.023], [0.42, 0.012, 0, 0.018, 0.017], [0.6, 0.016, 0, 0.012, 0.013]]
    : [[-0.4, -0.066, 0.12, 0.062, 0.021], [-0.06, -0.006, 0.16, 0.024, 0.018], [0.07, 0.004, 0.02, 0.029, 0.022], [0.6, 0.016, 0, 0.013, 0.014]], WOOD);
  b.cylinder(v3(0.05, 0.036, 0), v3(0.86, 0.036, 0), 0.015, 0.011, sides, IRON, 'to');
  // A luneta: a ocular, o tubo e a objetiva.
  const y = 0.096;
  const tube = near ? [[-0.1, 0.027], [-0.055, 0.019], [0.16, 0.019], [0.215, 0.031], [0.25, 0.031]] : [[-0.1, 0.022], [0.16, 0.02], [0.25, 0.032]];
  for (let i = 0; i + 1 < tube.length; i++) b.cylinder(v3(tube[i][0], y, 0), v3(tube[i + 1][0], y, 0), tube[i][1], tube[i + 1][1], sides, BRASS);
  for (const [x, r, out] of [[-0.099, 0.022, -1], [0.249, 0.027, 1]] as const) b.cylinder(v3(x - 0.001 * out, y, 0), v3(x, y, 0), 0.0001, r, near ? 6 : 4, LENS);
  for (const x of near ? [0, 0.13] : [0.06]) b.quad(v3(x - 0.012, 0.03, 0), v3(x + 0.012, 0.03, 0), v3(x + 0.012, y, 0), v3(x - 0.012, y, 0), IRON);
  // O fecho, do lado direito: a chapa e o cão com a pederneira.
  bar(b, [[0.0, 0.012, 0, 0.016, 0.026], [0.1, 0.014, 0, 0.012, 0.026]], IRON);
  if (!near) return;
  const side = 0.032;
  b.quad(v3(0.012, 0.014, side), v3(0.03, 0.014, side), v3(0.022, 0.058, side), v3(0.002, 0.056, side), IRON);
  b.quad(v3(0.002, 0.048, side), v3(0.04, 0.046, side), v3(0.04, 0.058, side), v3(0.002, 0.062, side), IRON);
  b.quad(v3(0.072, 0.02, side), v3(0.084, 0.02, side), v3(0.092, 0.06, side), v3(0.076, 0.06, side), STEEL);
  bar(b, [[-0.05, -0.022, -0.9, 0.003, 0.007], [-0.018, -0.052, 0, 0.003, 0.007], [0.03, -0.05, 0.4, 0.003, 0.007], [0.05, -0.024, 1.1, 0.003, 0.007]], BRASS);
  for (const x of [0.38, 0.57]) b.cylinder(v3(x, 0.03, 0), v3(x + 0.02, 0.03, 0), 0.024, 0.024, 6, BRASS);
  bar(b, [[-0.415, -0.068, 0.12, 0.065, 0.023], [-0.4, -0.066, 0.12, 0.065, 0.023]], IRON);
}

const MODELS: Readonly<Record<ArmKind, (b: MeshBuilder, detail: ArmDetail) => void>> = { sword, revolver, rifle };
export const buildArm = (b: MeshBuilder, kind: ArmKind, detail: ArmDetail): void => MODELS[kind](b, detail);
