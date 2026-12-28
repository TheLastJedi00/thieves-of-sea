import { Color, Matrix4, Vector3 } from 'three';
import { isDegenerate, v3, type MeshBuilder, type Paint, type UV } from '../core/mesh-builder';
import type { ItemKind, MeatKind } from '../items/items';
import { DECALS, TEXELS_PER_METER, surfaceLayer } from '../textures/surfaces';
import { MEAT_STAGE_HEIGHT, MEAT_STAGES } from '../textures/items-art';

/**
 * Modelos dos itens que se carregam, ao longo de X e centrados na origem, com até 120 triângulos.
 * As carnes se distinguem pela silhueta; a cor do cozimento vem de correr a textura (`browningSlide`).
 */

const ITEMS: Paint = { layer: surfaceLayer('items'), tint: new Color('#ffffff') };
const ROPE: Paint = { layer: surfaceLayer('tackle'), tint: new Color('#ffffff') };
const meters = (pixels: number): number => pixels / TEXELS_PER_METER;

/** Quanto a textura corre para mostrar o ponto `browning` (0 a 3). */
export const browningSlide = (browning: number): number => meters(Math.round((browning / 3) * (MEAT_STAGES - 1)) * MEAT_STAGE_HEIGHT);

/** Seção do corpo de uma carne: posição ao longo dele, semialtura, semilargura e desvio do eixo. */
type Ring = readonly [x: number, height: number, width: number, y?: number, z?: number];

/** Corpo por seções elípticas com normais suaves. A pele vai do dorso ao ventre dos dois lados. */
function body(b: MeshBuilder, kind: MeatKind, rings: readonly Ring[], sides = 6): void {
  const { x: px, w } = DECALS[kind];
  const lengths = [0];
  for (let i = 1; i < rings.length; i++) {
    const [a, c] = [rings[i - 1], rings[i]];
    lengths.push(lengths[i - 1] + Math.hypot(c[0] - a[0], (c[3] ?? 0) - (a[3] ?? 0), (c[4] ?? 0) - (a[4] ?? 0)));
  }
  const usable = meters(MEAT_STAGE_HEIGHT - 1);
  const scale = Math.min(1, usable / lengths[lengths.length - 1]);
  const vertex = (i: number, k: number) => {
    const [x, h, r, y = 0, z = 0] = rings[i];
    const a = (k / sides) * Math.PI * 2;
    // Meia volta por bordo: a emenda fica no dorso e no ventre.
    const around = 1 - Math.abs(1 - (2 * k) / sides);
    return {
      p: v3(x, y + Math.cos(a) * h, z + Math.sin(a) * r),
      n: v3(0, Math.cos(a) / Math.max(h, 1e-3), Math.sin(a) / Math.max(r, 1e-3)).normalize(),
      uv: [meters(px + 0.5 + around * (w - 1)), lengths[i] * scale + meters(0.5)] as UV,
    };
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const [a, c, d, e] = [vertex(i, k), vertex(i + 1, k), vertex(i + 1, k + 1), vertex(i, k + 1)];
      for (const [p, q, r] of [[a, e, d], [a, d, c]]) if (!isDegenerate(p.p, q.p, r.p)) b.tri(p.p, q.p, r.p, ITEMS, { uvs: [p.uv, q.uv, r.uv], normals: [p.n, q.n, r.n] });
    }
  }
}

/** Lâmina fina (nadadeira, língua) com a pele da carne. */
function fin(b: MeshBuilder, kind: MeatKind, points: readonly [Vector3, Vector3, Vector3]): void {
  const { x, w } = DECALS[kind];
  const u = meters(x + 2);
  b.tri(...points, ITEMS, { uvs: [[u, 0.02], [u + meters(w - 6), 0.02], [u + meters(w / 2), 0.2]] });
}

function bone(b: MeshBuilder, from: Vector3, to: Vector3, radius: number): void {
  const { x, y } = DECALS.bone;
  // A UV do cilindro começa em zero: a do osso, no recorte dele.
  const axis = to.clone().sub(from).normalize();
  const side = new Vector3().crossVectors(axis, Math.abs(axis.y) > 0.9 ? v3(1, 0, 0) : v3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(axis, side);
  const corner = (p: Vector3, k: number) => p.clone().addScaledVector(side, Math.cos((k * Math.PI) / 2) * radius).addScaledVector(up, Math.sin((k * Math.PI) / 2) * radius);
  const [u0, v0, u1, v1] = [meters(x), meters(y), meters(x) + Math.min(from.distanceTo(to), meters(32)), meters(y + 6)];
  for (let k = 0; k < 4; k++) b.quad(corner(from, k), corner(from, k + 1), corner(to, k + 1), corner(to, k), ITEMS, { uvs: [[u0, v0], [u0, v1], [u1, v1], [u1, v0]] });
  b.quad(corner(to, 0), corner(to, 1), corner(to, 2), corner(to, 3), ITEMS, { uvs: [[u0, v0], [u0 + 0.05, v0], [u0 + 0.05, v1], [u0, v1]] });
}

/** Caixa com cada face numa janela do recorte, a 64 px/m, a partir de `row` pixels da base dele. */
function block(b: MeshBuilder, name: 'ball' | 'bomb' | 'pan', center: Vector3, size: Vector3, row = 0): void {
  const { x, y, w, h } = DECALS[name];
  const half = size.clone().multiplyScalar(0.5);
  const axes = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)];
  for (let k = 0; k < 3; k++) {
    for (const sign of [1, -1]) {
      const n = axes[k].clone().multiplyScalar(sign);
      const right = axes[(k + 1) % 3];
      const up = new Vector3().crossVectors(n, right);
      const [r, u] = [half.getComponent((k + 1) % 3), half.getComponent((k + 2) % 3)];
      const p = (a: number, c: number) => center.clone().addScaledVector(n, half.getComponent(k)).addScaledVector(right, a * r).addScaledVector(up, c * u);
      const [u0, v0] = [meters(x), meters(y + row)];
      const [u1, v1] = [u0 + Math.min(2 * r, meters(w)), v0 + Math.min(2 * u, meters(h - row))];
      b.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), ITEMS, { uvs: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
    }
  }
}

/** Esfera em blocos: quatro caixas cruzadas, com degraus visíveis. */
function shot(b: MeshBuilder, name: 'ball' | 'bomb', d: number): void {
  const [long, wide, core] = [d, d * 0.56, d * 0.8];
  const o = v3(0, 0, 0);
  block(b, name, o, v3(long, wide, wide));
  block(b, name, o, v3(wide, long, wide));
  block(b, name, o, v3(wide, wide, long));
  block(b, name, o, v3(core, core, core));
}

/** Diâmetro de balas e bombas. */
export const SHOT_SIZE = 0.17;
/** Ponta do pavio da bomba, de onde saem as faíscas. */
export const BOMB_FUSE_TIP = v3(0.03, 0.2, 0);

export function buildItem(b: MeshBuilder, kind: ItemKind): void {
  switch (kind) {
    case 'pork':
      // Pernil: grosso atrás, afinando até o osso.
      body(b, kind, [[-0.16, 0, 0], [-0.14, 0.07, 0.065], [-0.05, 0.1, 0.09], [0.05, 0.075, 0.07], [0.12, 0.035, 0.035], [0.13, 0, 0]]);
      bone(b, v3(0.12, 0, 0), v3(0.21, 0, 0), 0.018);
      return;
    case 'chicken':
      // Inteiro: peito alto e as duas coxas com a ponta do osso.
      body(b, kind, [[-0.12, 0, 0], [-0.1, 0.06, 0.07], [0, 0.09, 0.1], [0.09, 0.055, 0.06], [0.12, 0, 0]]);
      for (const side of [1, -1]) {
        body(b, kind, [[-0.13, 0, 0, 0.045, side * 0.075], [-0.12, 0.02, 0.02, 0.045, side * 0.075], [0, 0.045, 0.04, 0.01, side * 0.095], [0.03, 0, 0, 0.01, side * 0.085]], 4);
        bone(b, v3(-0.12, 0.045, side * 0.075), v3(-0.17, 0.06, side * 0.07), 0.012);
      }
      return;
    case 'fish':
      body(b, kind, [[0.2, 0, 0], [0.16, 0.035, 0.022], [0.06, 0.07, 0.035], [-0.06, 0.055, 0.028], [-0.15, 0.018, 0.01]]);
      fin(b, kind, [v3(-0.14, 0, 0), v3(-0.23, 0.075, 0.006), v3(-0.2, 0, 0)]);
      fin(b, kind, [v3(-0.14, 0, 0), v3(-0.2, 0, 0), v3(-0.23, -0.075, 0.006)]);
      fin(b, kind, [v3(0.08, 0.06, 0), v3(-0.03, 0.11, 0), v3(-0.05, 0.05, 0)]);
      fin(b, kind, [v3(0.04, -0.03, 0.03), v3(-0.03, -0.075, 0.05), v3(-0.02, -0.03, 0.03)]);
      return;
    case 'snake': {
      // Enrolada, com a cabeça erguida no meio.
      const rings: Ring[] = [];
      const coils = 11;
      for (let i = 0; i < coils; i++) {
        const u = i / (coils - 1);
        const a = u * Math.PI * 2.9;
        const reach = 0.135 - u * 0.085;
        const r = i === 0 ? 0.004 : 0.026;
        rings.push([Math.cos(a) * reach, r, r, -0.03 + u * 0.055, Math.sin(a) * reach]);
      }
      tube(b, kind, rings);
      body(b, kind, [[-0.04, 0.024, 0.024, 0.05], [0.02, 0.026, 0.034, 0.085], [0.08, 0.014, 0.018, 0.085], [0.085, 0, 0, 0.085]], 4);
      return;
    }
    case 'ball':
      shot(b, 'ball', SHOT_SIZE);
      return;
    case 'bomb':
      shot(b, 'ball', SHOT_SIZE);
      // Faixa de cor em volta e o bocal do pavio.
      block(b, 'bomb', v3(0, 0, 0), v3(SHOT_SIZE * 0.86, 0.04, SHOT_SIZE * 0.86), 12);
      block(b, 'ball', v3(0, SHOT_SIZE / 2 + 0.012, 0), v3(0.05, 0.03, 0.05));
      b.cylinder(v3(0, 0.11, 0), BOMB_FUSE_TIP, 0.01, 0.008, 4, ROPE);
      return;
  }
}

/** Corpo comprido e curvo: quatro lados em volta de uma linha que gira no plano horizontal. */
function tube(b: MeshBuilder, kind: MeatKind, rings: readonly Ring[]): void {
  const { x: px, w } = DECALS[kind];
  const at = (i: number) => v3(rings[i][0], rings[i][3] ?? 0, rings[i][4] ?? 0);
  const vertex = (i: number, k: number) => {
    const along = at(Math.min(i + 1, rings.length - 1)).sub(at(Math.max(i - 1, 0))).setY(0).normalize();
    const out = v3(along.z, 0, -along.x);
    const a = (k / 4) * Math.PI * 2;
    const n = v3(0, Math.cos(a), 0).addScaledVector(out, Math.sin(a));
    const around = 1 - Math.abs(1 - k / 2);
    return { p: at(i).addScaledVector(n, rings[i][1]), n, uv: [meters(px + 0.5 + around * (w - 1)), meters(0.5) + ((i % 3) / 3) * meters(MEAT_STAGE_HEIGHT - 1)] as UV };
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const [a, c, d, e] = [vertex(i, k), vertex(i + 1, k), vertex(i + 1, k + 1), vertex(i, k + 1)];
      // A textura recomeça a cada três seções, dentro do mesmo passo de cozimento.
      if (i % 3 === 2) for (const end of [c, d]) end.uv = [end.uv[0], meters(MEAT_STAGE_HEIGHT - 0.5)];
      b.quad(a.p, e.p, d.p, c.p, ITEMS, { uvs: [a.uv, e.uv, d.uv, c.uv], normals: [a.n, e.n, d.n, c.n] });
    }
  }
}

/** Panela rasa, com o cabo ao longo de +X. */
export function buildPan(b: MeshBuilder): void {
  const [hx, hz, depth] = [0.13, 0.15, 0.045];
  block(b, 'pan', v3(0, -0.006, 0), v3(2 * hx, 0.012, 2 * hz));
  for (const side of [1, -1]) {
    block(b, 'pan', v3(side * hx, depth / 2, 0), v3(0.015, depth, 2 * hz));
    block(b, 'pan', v3(0, depth / 2, side * hz), v3(2 * hx, depth, 0.015));
  }
  b.with(new Matrix4().makeRotationZ(0.18).setPosition(hx + 0.12, 0.055, 0), () => block(b, 'pan', v3(0, 0, 0), v3(0.24, 0.02, 0.035)));
}
