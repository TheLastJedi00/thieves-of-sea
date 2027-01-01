import { Color, Float32BufferAttribute, Matrix4, Vector3, type BufferGeometry } from 'three';
import { clamp } from '../core/math';
import { isDegenerate, MeshBuilder, v3, type Paint, type UV } from '../core/mesh-builder';
import { PART_ATTRIBUTE } from '../ships/part-poses';
import { DECALS, surfaceLayer, TEXELS_PER_METER, type DecalDef, type DecalName } from '../textures/surfaces';
import type { Look } from './looks';
import type { Outfit } from './outfits';

/**
 * Corpo de um jogador: dez peças rígidas, cada uma com a origem na junta e no repouso de quem está de pé, de braços caídos,
 * olhando para -Z. `pose.ts` as põe no lugar.
 */
export const BODY_PARTS = ['torso', 'head', 'armR', 'foreR', 'armL', 'foreL', 'thighR', 'shinR', 'thighL', 'shinL'] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

/** Medidas do esqueleto, em metros, com o corpo de pé. */
export const BONES = {
  hip: 0.93,
  hipHalf: 0.1,
  thigh: 0.43,
  shin: 0.42,
  /** Do tornozelo à sola, e da sola à ponta e ao calcanhar. */
  sole: 0.08,
  toe: 0.17,
  heel: 0.07,
  /** Do quadril ao meio dos ombros e à base do pescoço. */
  shoulder: 0.49,
  shoulderHalf: 0.21,
  neck: 0.55,
  arm: 0.28,
  /** Do cotovelo ao meio da palma. */
  fore: 0.31,
} as const;

export type Detail = 'near' | 'far';
export const DETAILS = ['near', 'far'] as const;

/** Uma volta do corpo de uma peça: altura, meias medidas e desvio do meio. */
export interface Ring {
  readonly y: number;
  readonly x: number;
  readonly z: number;
  readonly dx?: number;
  readonly dz?: number;
}
export const ring = (y: number, x: number, z: number, dz = 0, dx = 0): Ring => ({ y, x, z, dz, dx });

export const meters = (pixels: number): number => pixels / TEXELS_PER_METER;
/** Voltas a partir da frente, em graus, com um vértice em cada flanco. */
export const around = (sides: number): number[] => Array.from({ length: sides }, (_, k) => (360 * k) / sides);
/** A cabeça tem a face em três planos e um vértice na nuca. */
export const HEAD_TURNS = [-68, -24, 24, 68, 118, 180, 242];

export const pointOn = ({ y, x, z, dx = 0, dz = 0 }: Ring, degrees: number): Vector3 => {
  const a = (degrees * Math.PI) / 180;
  return v3(dx + Math.sin(a) * x, y, dz - Math.cos(a) * z);
};

export interface Skin {
  /** Recorte do catálogo ou, para o que se baixa à parte, o próprio retângulo. */
  readonly cell: DecalName | DecalDef;
  readonly tint: Color;
}
const cellOf = (cell: Skin['cell']): DecalDef => (typeof cell === 'string' ? DECALS[cell] : cell);
type Facet = (k: number) => Skin;

export class Sculptor {
  constructor(readonly b: MeshBuilder, private readonly turns: readonly number[]) {}

  /**
   * Faixa entre duas voltas, com normais suaves. `front`: a textura sai do meio da frente para os dois lados, e as costas a
   * espelham; sem ele, cada plano recebe a mesma janela, a `shift` metros do meio da célula. `rise` é a altura da faixa nela.
   */
  band(low: Ring, high: Ring, skin: Skin | Facet, { rise = 0, shift = 0, front = false, turns = this.turns, only = turns.map((_, k) => k) }: { rise?: number; shift?: number; front?: boolean; turns?: readonly number[]; only?: readonly number[] } = {}): void {
    const count = turns.length;
    const [bottom, top] = [low, high].map((r) => turns.map((a) => pointOn(r, a)));
    const spread = (points: readonly Vector3[]) => {
      // Distância pela volta, do meio da frente a cada vértice; além do flanco, ela volta.
      const quarter = turns.findIndex((a) => a >= 90);
      const steps = points.map((p, k) => p.distanceTo(points[(k + 1) % count]));
      return points.map((_, k) => {
        const side = k <= count / 2 ? 1 : -1;
        const n = side > 0 ? k : count - k;
        const length = (upTo: number) => steps.slice(0, upTo).reduce((sum, step) => sum + step, 0);
        return side * (n <= quarter ? length(n) : 2 * length(quarter) - length(n));
      });
    };
    const [across0, across1] = [spread(bottom), spread(top)];
    const slope = (low.x + low.z - high.x - high.z) / 2 / Math.max(high.y - low.y, 1e-3);
    const normal = (r: Ring, a: number) => {
      const angle = (a * Math.PI) / 180;
      return v3(Math.sin(angle) / Math.max(r.x, 1e-3), 0, -Math.cos(angle) / Math.max(r.z, 1e-3)).normalize().setY(slope).normalize();
    };
    for (const k of only) {
      const next = (k + 1) % count;
      const { cell, tint } = typeof skin === 'function' ? skin(k) : skin;
      const { x, y, w, h, surface } = cellOf(cell);
      const paint: Paint = { layer: surfaceLayer(surface), tint };
      const [a, b, c, d] = [bottom[k], bottom[next], top[next], top[k]];
      const tall = a.clone().add(b).sub(c).sub(d).multiplyScalar(0.5).length();
      const [middle, half0, half1] = [meters(x + w / 2) + shift, a.distanceTo(b) / 2, d.distanceTo(c) / 2];
      const [v0, v1] = [meters(y) + rise, meters(y) + Math.min(rise + tall, meters(h))];
      // A volta fecha no meio da frente, do lado esquerdo.
      const u = (at: readonly number[], i: number) => middle + clamp(at[i], -meters(w / 2), meters(w / 2));
      const uvs: UV[] = front ? [[u(across0, k), v0], [u(across0, next), v0], [u(across1, next), v1], [u(across1, k), v1]] : [[middle - half0, v0], [middle + half0, v0], [middle + half1, v1], [middle - half1, v1]];
      const corners = [a, b, c, d];
      const normals = [normal(low, turns[k]), normal(low, turns[next]), normal(high, turns[next]), normal(high, turns[k])];
      // Visto de fora, a volta corre para a direita de quem olha: a ordem se inverte para a normal sair do corpo.
      for (const [i, j, l] of [[0, 2, 1], [0, 3, 2]]) {
        if (!isDegenerate(corners[i], corners[j], corners[l])) this.b.tri(corners[i], corners[j], corners[l], paint, { uvs: [uvs[i], uvs[j], uvs[l]], normals: [normals[i], normals[j], normals[l]] });
      }
    }
  }

  /** Tampa plana de uma volta. */
  cap(r: Ring, { cell, tint }: Skin, up: boolean, turns = this.turns): void {
    const points = turns.map((a) => pointOn(r, a));
    const { x, y, w, h, surface } = cellOf(cell);
    const uv = (p: Vector3): UV => [meters(x + w / 2) + p.x - (r.dx ?? 0), meters(y + h / 2) + p.z - (r.dz ?? 0)];
    for (let k = 1; k < points.length - 1; k++) {
      const [a, b, c] = up ? [points[0], points[k + 1], points[k]] : [points[0], points[k], points[k + 1]];
      this.b.tri(a, b, c, { layer: surfaceLayer(surface), tint }, { uvs: [uv(a), uv(b), uv(c)] });
    }
  }
}

/** Constrói o corpo, de camisa ou com uma roupa do Ateliê: nela, a cor da tripulação fica na faixa da cintura e na gola. Devolve a geometria, com a peça de cada vértice em `PART_ATTRIBUTE`, na ordem de `BODY_PARTS`. */
export function buildBody(look: Look, detail: Detail, outfit: Outfit | null = null): BufferGeometry {
  const b = new MeshBuilder();
  const rows: number[] = [];
  const skins = {
    shirt: { cell: 'shirt', tint: new Color(look.shirt) },
    trousers: { cell: 'trousers', tint: new Color(look.trousers) },
    belt: { cell: 'belt', tint: new Color('#c89a70') },
    boots: { cell: 'boots', tint: new Color('#80563c') },
    skin: { cell: 'skin', tint: new Color(look.skin) },
    face: { cell: `face${look.face}`, tint: new Color(look.skin) },
    hair: { cell: 'hair', tint: new Color(look.hair) },
    beard: { cell: 'beard', tint: new Color(look.hair) },
    hat: { cell: look.headwear === 'kerchief' ? 'kerchief' : 'hat', tint: new Color(look.hat) },
  } satisfies Skins;
  const dressed: Skins = outfit
    ? {
        ...skins,
        shirt: { cell: outfit.torso, tint: new Color('#ffffff') },
        sleeves: outfit.sleeves ? { cell: 'shirt', tint: new Color(outfit.sleeves) } : undefined,
        trousers: { cell: outfit.legs, tint: new Color(outfit.trousers) },
        boots: { cell: 'boots', tint: new Color(outfit.boots) },
        crewBand: skins.shirt,
      }
    : skins;
  const build = detail === 'near' ? NEAR : FAR;
  for (const part of BODY_PARTS) {
    build[part.replace(/[RL]$/, '') as Limb](b, dressed, look, part.endsWith('L') ? -1 : 1);
    while (rows.length < b.vertexCount) rows.push(BODY_PARTS.indexOf(part));
  }
  return b.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(rows, 1));
}

export type Limb = 'torso' | 'head' | 'arm' | 'fore' | 'thigh' | 'shin';
export type Skins = Record<'shirt' | 'trousers' | 'belt' | 'boots' | 'skin' | 'face' | 'hair' | 'beard' | 'hat', Skin> & {
  /** As mangas, quando não são do pano do tronco. */
  sleeves?: Skin;
  /** O pano na cor da tripulação, na cintura e na gola, de quem não está com a camisa dela. */
  crewBand?: Skin;
};
export type Builder = (b: MeshBuilder, skins: Skins, look: Look, side: number) => void;

const { arm: ARM, fore: FORE, thigh: THIGH, shin: SHIN, sole: SOLE, toe: TOE, heel: HEEL } = BONES;

/** A manga usa o lado da camisa, sem a gola. */
const SLEEVE = -0.15;

/** As peças de perto. Os vendedores usam quase todas. */
export const NEAR: Record<Limb, Builder> = {
  torso: (b, { shirt, trousers, belt, crewBand }) => {
    const s = new Sculptor(b, around(8));
    const [seat, low, waist, chest, top, neck] = [ring(-0.09, 0.12, 0.1), ring(0.04, 0.172, 0.12), ring(0.12, 0.165, 0.115), ring(0.36, 0.205, 0.138, -0.01), ring(0.5, 0.19, 0.105), ring(0.57, 0.065, 0.065)];
    s.cap(seat, trousers, false);
    s.band(seat, low, trousers, { rise: 0.3, front: true });
    s.band(low, waist, crewBand ?? belt, { front: true });
    s.band(waist, chest, shirt, { front: true });
    s.band(chest, top, shirt, { rise: 0.24, front: true });
    s.band(top, neck, crewBand ?? shirt, { rise: 0.37, front: true });
  },
  head: (b, skins, look) => {
    const { skin, face, hair, beard, hat } = skins;
    const s = new Sculptor(b, HEAD_TURNS);
    // Das costas para os lados é cabelo; na frente, os três planos do rosto.
    const [neck, jaw, cheek, brow, crown] = [ring(-0.03, 0.055, 0.055, 0.01), ring(0.05, 0.072, 0.082, -0.012), ring(0.13, 0.1, 0.108), ring(0.24, 0.1, 0.108), ring(0.32, 0.06, 0.066, 0.01)];
    s.band(neck, jaw, skin);
    const wide = { face: [0, 1, 2], back: [3, 4, 5, 6] };
    for (const [low, high, rise] of [[jaw, cheek, 0], [cheek, brow, 0.09]] as const) {
      faceBand(b, low, high, face, rise);
      s.band(low, high, low === jaw ? skin : hair, { only: wide.back });
    }
    if (look.bearded) {
      const chin = ring(0.0, 0.05, 0.075, -0.035);
      s.band(chin, ring(0.075, 0.088, 0.112, -0.01), beard, { only: [0, 1, 2] });
    }
    if (look.headwear === 'hair') {
      const top = ring(0.32, 0.066, 0.072, 0.01);
      s.band(ring(0.21, 0.107, 0.116), top, hair);
      s.cap(top, hair, true);
      // Rabo de cavalo, preso na nuca.
      const tail = [0, 120, 240];
      s.band(ring(-0.1, 0.02, 0.016, 0.15), ring(0.16, 0.036, 0.03, 0.125), hair, { turns: tail });
      return;
    }
    if (look.headwear === 'kerchief') {
      const top = ring(0.325, 0.06, 0.068, 0.012);
      s.band(ring(0.2, 0.109, 0.118), top, hat);
      s.cap(top, hat, true);
      for (const side of [1, -1]) {
        const uv = ([x, y]: readonly number[]): UV => [meters(DECALS.kerchief.x + 8) + x, meters(DECALS.kerchief.y + 2) + y];
        b.tri(v3(0, 0.22, 0.112), v3(side * 0.07, 0.09, 0.16), v3(side * 0.015, 0.075, 0.165), { layer: surfaceLayer('folk'), tint: hat.tint }, { uvs: [uv([0, 0.15]), uv([side * 0.05, 0.02]), uv([-side * 0.01, 0])] });
      }
      return;
    }
    s.band(brow, crown, hair, { only: [0, 1, 2] });
    // Aba e copa. A do tricórnio sobe dos dois lados e atrás, e fica em bico na frente.
    const straw = look.headwear === 'straw';
    const turns = around(8);
    const [band, top] = straw ? [ring(0.235, 0.112, 0.12), ring(0.345, 0.075, 0.08)] : [ring(0.225, 0.112, 0.12), ring(0.335, 0.088, 0.094)];
    s.band(band, top, hat, { turns });
    s.cap(top, hat, true, turns);
    const [inner, outer] = [turns.map((a) => pointOn(band, a)), turns.map((a) => brim(a, straw))];
    const { x, y, w } = DECALS.hat;
    turns.forEach((_, k) => {
      const n = (k + 1) % 8;
      const deep = inner[k].distanceTo(outer[k]);
      const [half0, half1] = [inner[k].distanceTo(inner[n]) / 2, outer[k].distanceTo(outer[n]) / 2];
      const [u, v] = [meters(x + w / 2), meters(y + 4)];
      b.quad(outer[k], inner[k], inner[n], outer[n], { layer: surfaceLayer('folk'), tint: hat.tint }, { uvs: [[u - half1, v + deep], [u - half0, v], [u + half0, v], [u + half1, v + inner[n].distanceTo(outer[n])]] });
    });
  },
  arm: (b, { shirt, sleeves = shirt }) => {
    const s = new Sculptor(b, around(5));
    // O ombro se fecha acima da junta, na altura do alto do tronco.
    const [round, top] = [ring(0.015, 0.054, 0.062), ring(0.06, 0.026, 0.034)];
    s.band(ring(-ARM - 0.02, 0.05, 0.053), round, sleeves, { shift: SLEEVE });
    s.band(round, top, sleeves, { rise: 0.32, shift: SLEEVE });
    s.cap(top, sleeves, true);
  },
  fore: (b, { shirt, sleeves = shirt, skin }) => {
    const s = new Sculptor(b, around(5));
    const [cuff, elbow] = [ring(-0.1, 0.056, 0.058), ring(0.03, 0.05, 0.052)];
    // Manga arregaçada, antebraço e a mão fechada.
    s.band(cuff, elbow, sleeves, { rise: 0.05, shift: SLEEVE });
    s.band(ring(-FORE + 0.05, 0.03, 0.034), ring(-0.1, 0.042, 0.044), skin);
    const [tip, wrist] = [ring(-FORE - 0.055, 0.028, 0.034), ring(-FORE + 0.055, 0.036, 0.046)];
    const square = [45, 135, 225, 315];
    s.band(tip, wrist, skin, { rise: 0.1, turns: square });
    s.cap(tip, skin, false, square);
  },
  thigh: (b, { trousers }) => {
    const s = new Sculptor(b, around(5));
    s.band(ring(-THIGH - 0.035, 0.066, 0.07), ring(0.06, 0.09, 0.098), trousers, { shift: -0.12 });
  },
  shin: (b, { boots }, _, side) => {
    const s = new Sculptor(b, around(5));
    // Cano dobrado abaixo do joelho.
    const top = ring(-0.02, 0.082, 0.086);
    s.band(ring(-SHIN - 0.02, 0.05, 0.058), top, boots, { rise: 0.02 });
    s.cap(top, boots, true);
    foot(b, boots, side);
  },
};

const FAR: Record<Limb, Builder> = {
  torso: (b, { shirt, trousers, crewBand }) => {
    const s = new Sculptor(b, around(4));
    const [seat, waist, top, neck] = [ring(-0.09, 0.15, 0.13), ring(0.06, 0.18, 0.15), ring(0.46, 0.225, 0.16), ring(0.56, 0.06, 0.06)];
    s.band(seat, waist, crewBand ?? trousers, { front: true });
    s.band(waist, top, shirt, { front: true });
    s.band(top, neck, crewBand ?? shirt, { rise: 0.38 });
  },
  head: (b, { face, hair, hat }, look) => {
    const s = new Sculptor(b, [-50, 50, 130, 230]);
    const [jaw, brow] = [ring(-0.02, 0.09, 0.095), ring(0.24, 0.125, 0.135)];
    s.band(jaw, brow, (k) => (k === 0 ? face : hair));
    const crown = look.headwear === 'hair' ? hair : hat;
    const top = ring(0.32, 0.08, 0.09);
    s.band(brow, top, crown);
    s.cap(top, crown, true);
    if (look.headwear === 'hair' || look.headwear === 'kerchief') return;
    const straw = look.headwear === 'straw';
    const rim = [0, 60, 120, 180, 240, 300].map((a) => brim(a, straw));
    for (let k = 1; k < rim.length - 1; k++) b.tri(rim[0], rim[k + 1], rim[k], { layer: surfaceLayer('folk'), tint: crown.tint }, { uvs: [0, k + 1, k].map((i): UV => [meters(DECALS.hat.x + 8) + rim[i].x / 3, meters(DECALS.hat.y + 10) + rim[i].z / 3]) });
  },
  arm: (b, { shirt, sleeves = shirt }) => new Sculptor(b, around(3)).band(ring(-ARM, 0.06, 0.06), ring(0.05, 0.06, 0.06), sleeves, { shift: SLEEVE }),
  fore: (b, { skin }) => new Sculptor(b, around(3)).band(ring(-FORE - 0.05, 0.046, 0.05), ring(0.02, 0.058, 0.058), skin),
  thigh: (b, { trousers }) => new Sculptor(b, around(3)).band(ring(-THIGH, 0.082, 0.088), ring(0.03, 0.1, 0.105), trousers, { shift: -0.12 }),
  shin: (b, { boots }) => new Sculptor(b, around(3)).band(ring(-SHIN - SOLE, 0.075, 0.085), ring(0.02, 0.09, 0.095), boots),
};

/** Beira da aba, a tantos graus da frente. */
function brim(degrees: number, straw: boolean): Vector3 {
  const a = (degrees * Math.PI) / 180;
  if (straw) return pointOn(ring(0.215, 0.225, 0.235), degrees);
  // Três dobras: erguida nos lados e atrás, com os bicos entre elas.
  const lifted = Math.max(0, -Math.cos(1.5 * Math.abs(a > Math.PI ? 2 * Math.PI - a : a)));
  return pointOn(ring(0.215 + 0.12 * lifted, 0.215 - 0.05 * lifted, 0.235 - 0.05 * lifted), degrees);
}

/** O rosto é um desenho só nos três planos da frente: a célula vai de uma têmpora à outra. */
function faceBand(b: MeshBuilder, low: Ring, high: Ring, { cell, tint }: Skin, rise: number): void {
  const { x, y, w, surface } = cellOf(cell);
  const turns = HEAD_TURNS.slice(0, 4);
  const [bottom, top] = [low, high].map((r) => turns.map((a) => pointOn(r, a)));
  const along = (points: readonly Vector3[]) => {
    const at = [0];
    for (let k = 1; k < 4; k++) at.push(at[k - 1] + points[k].distanceTo(points[k - 1]));
    return at.map((d) => meters(x + w / 2) + d - at[3] / 2);
  };
  const [u0, u1] = [along(bottom), along(top)];
  const v0 = meters(y) + rise;
  const v1 = v0 + bottom[1].distanceTo(top[1]);
  const normal = (degrees: number) => v3(Math.sin((degrees * Math.PI) / 180), 0, -Math.cos((degrees * Math.PI) / 180));
  for (let k = 0; k < 3; k++) {
    const n = [normal(turns[k]), normal(turns[k + 1])];
    b.quad(bottom[k], top[k], top[k + 1], bottom[k + 1], { layer: surfaceLayer(surface), tint }, { uvs: [[u0[k], v0], [u1[k], v1], [u1[k + 1], v1], [u0[k + 1], v0]], normals: [n[0], n[0], n[1], n[1]] });
  }
}

/** Pé da bota: peito, lados, ponta e sola, sem a face que o cano esconde. */
function foot(b: MeshBuilder, { cell, tint }: Skin, side: number): void {
  const { x, y, surface } = cellOf(cell);
  const paint: Paint = { layer: surfaceLayer(surface), tint };
  const bottom = -SHIN - SOLE;
  const uv = (u: number, v: number): UV => [meters(x + 8) + u, meters(y) + v];
  // O pé abre um pouco para fora.
  b.with(new Matrix4().makeRotationY(-side * 0.12).setPosition(0, 0, 0), () => {
    const [w, t] = [0.048, 0.04];
    const at = (px: number, py: number, z: number) => v3(px, bottom + py, z);
    const [hl, hr, tl, tr] = [at(-w, 0, HEEL), at(w, 0, HEEL), at(-t, 0, -TOE), at(t, 0, -TOE)];
    const [HL, HR, TL, TR] = [at(-w, 0.12, HEEL - 0.01), at(w, 0.12, HEEL - 0.01), at(-t, 0.055, -TOE + 0.015), at(t, 0.055, -TOE + 0.015)];
    const long = TOE + HEEL;
    b.quad(hl, HL, TL, tl, paint, { uvs: [uv(0, 0), uv(0.01, 0.12), uv(long - 0.015, 0.055), uv(long, 0)] });
    b.quad(tr, TR, HR, hr, paint, { uvs: [uv(long, 0), uv(long - 0.015, 0.055), uv(0.01, 0.12), uv(0, 0)] });
    b.quad(tl, TL, TR, tr, paint, { uvs: [uv(0, 0), uv(0, 0.057), uv(2 * t, 0.057), uv(2 * t, 0)] });
    b.quad(TL, HL, HR, TR, paint, { uvs: [uv(0, 0.06), uv(0, 0.06 + long), uv(2 * w, 0.06 + long), uv(2 * t, 0.06)] });
    b.quad(hr, HR, HL, hl, paint, { uvs: [uv(2 * w, 0), uv(2 * w, 0.12), uv(0, 0.12), uv(0, 0)] });
  });
}
