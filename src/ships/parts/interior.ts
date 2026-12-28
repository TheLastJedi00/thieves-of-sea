import { Vector3 } from 'three';
import { v3, type Paint, type UV } from '../../core/mesh-builder';
import { LINING_INSET } from '../hull-shape';
import { HOLD } from '../layout';
import { paint } from '../paints';
import type { PartContext } from './context';
import { deckStrip, transomFacets } from './hull';
import { buildChimney, buildProp, INTERIOR_TINT } from './props';

/** Distância entre vaus (vigas sob o convés de cima). */
const BEAM_SPACING = 1.25;
const BEAM_DEPTH = 0.12;
const BEAM_WIDTH = 0.18;
/** Folga extra das janelas da popa à frente do forro, por dentro. */
const WINDOW_LIFT = 0.04;
/** Navios menores que isso não têm vaus aparentes (orçamento de triângulos). */
const BEAMS_MIN_LENGTH = 15;

const liningPaint = () => paint('hullLining', INTERIOR_TINT);
const floorPaint = () => paint('deck', INTERIOR_TINT);
const wallPaint = () => paint('darkWood', INTERIOR_TINT);

/** Distância horizontal entre dois pontos. */
const planDistance = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Cavernas entre `from` e `to`, incluindo as pontas. */
function stationsBetween(ctx: PartContext, from: number, to: number): number[] {
  return [from, ...ctx.shape.stations().filter((s) => s > from + 1e-4 && s < to - 1e-4), to];
}

/**
 * Forro interno dos dois bordos entre o piso e o teto: uma faixa por caverna, 6 cm para
 * dentro do costado, voltada para dentro. A diagonal de cada faixa é a mesma do costado
 * (`parts/hull.ts`), para as duas superfícies não se cruzarem onde o casco torce, nas alhetas.
 */
function liningWalls(ctx: PartContext, from: number, to: number, floor: (s: number) => number, ceiling: (s: number) => number): void {
  const { shape, solid } = ctx;
  const list = stationsBetween(ctx, from, to);
  const lining = liningPaint();
  const corner = (side: number, s: number, y: number) => {
    const { x, z } = shape.liningPoint(s, y);
    return v3(side * x, y, z);
  };
  for (const side of [1, -1]) {
    // u segue o comprimento da parede em planta: nas alhetas ela corre de través.
    let u: [number, number] = [0, 0];
    for (let i = 0; i < list.length - 1; i++) {
      const s0 = list[i];
      const s1 = list[i + 1];
      const quad = [corner(side, s0, floor(s0)), corner(side, s1, floor(s1)), corner(side, s1, ceiling(s1)), corner(side, s0, ceiling(s0))];
      const next: [number, number] = [u[0] + planDistance(quad[0], quad[1]), u[1] + planDistance(quad[3], quad[2])];
      const uvs: UV[] = [[u[0], quad[0].y], [next[0], quad[1].y], [next[1], quad[2].y], [u[1], quad[3].y]];
      u = next;
      if (side > 0) {
        // Inverte o sentido sem trocar a diagonal: o primeiro e o terceiro cantos ficam no lugar.
        for (const list of [quad, uvs] as unknown[][]) [list[1], list[3]] = [list[3], list[1]];
      }
      solid.quad(quad[0], quad[1], quad[2], quad[3], lining, { uvs });
    }
  }
}

/** Piso entre `from` e `to`, na altura dada por `floor` (acompanha o tosado). */
function floorStrips(ctx: PartContext, from: number, to: number, floor: (s: number) => number, paint: Paint): void {
  const list = stationsBetween(ctx, from, to);
  for (let i = 0; i < list.length - 1; i++) deckStrip(ctx.solid, ctx.shape, list[i], list[i + 1], floor(list[i]), floor(list[i + 1]), paint);
}

/**
 * Parede transversal em `s`, do piso ao teto, na largura útil do casco. `facing` é o sentido
 * em Z para onde ela olha (o lado do cômodo).
 */
function bulkhead(ctx: PartContext, s: number, bottom: number, top: number, facing: 1 | -1, paint: Paint): void {
  const { shape } = ctx;
  const mid = Math.min(Math.max(0, bottom + 0.3), top - 0.3);
  const w = (y: number) => shape.innerHalfWidth(s, y);
  // Acompanha a inclinação do costado, para encontrar o forro sem fresta perto da proa.
  const edge = (side: number, y: number) => v3(side * w(y), y, shape.zAt(s, y));
  const points = [edge(-1, bottom), edge(1, bottom), edge(1, mid), edge(1, top), edge(-1, top), edge(-1, mid)];
  ctx.solid.polygon(facing > 0 ? points : points.reverse(), paint);
}

/** Vaus sob o teto, a cada 1,25 m, fora das aberturas do convés. */
function beams(ctx: PartContext, from: number, to: number, ceiling: (s: number) => number): void {
  const { shape, solid, config, layout } = ctx;
  if (config.hull.length < BEAMS_MIN_LENGTH) return;
  const wood = wallPaint();
  const blocked = (s: number) => {
    const z = shape.z(s);
    const openings = [...layout.openings, { s0: layout.hatch.s - layout.hatch.size / 2 / shape.length, s1: layout.hatch.s + layout.hatch.size / 2 / shape.length }];
    return openings.some((o) => z - BEAM_WIDTH < shape.z(o.s0) && z + BEAM_WIDTH > shape.z(o.s1));
  };
  const count = Math.floor(((to - from) * shape.length) / BEAM_SPACING);
  for (let k = 1; k <= count; k++) {
    const s = from + (k * BEAM_SPACING) / shape.length;
    if (s > to - 0.3 / shape.length || blocked(s)) continue;
    const y1 = ceiling(s) - 0.01;
    const y0 = y1 - BEAM_DEPTH;
    const w = shape.innerHalfWidth(s, y0);
    const z = shape.z(s);
    const h = BEAM_WIDTH / 2;
    solid.quad(v3(w, y0, z + h), v3(-w, y0, z + h), v3(-w, y0, z - h), v3(w, y0, z - h), wood);
    solid.quad(v3(-w, y0, z + h), v3(w, y0, z + h), v3(w, y1, z + h), v3(-w, y1, z + h), wood);
    solid.quad(v3(w, y0, z - h), v3(-w, y0, z - h), v3(-w, y1, z - h), v3(w, y1, z - h), wood);
  }
}

/**
 * Posição x de um ponto de vista em `s`, olhando no sentido `dirZ` (±1): o eixo, ou o
 * primeiro desvio lateral cujo corredor de 3 m à frente não bate em mastro, escada ou
 * objeto do nível.
 */
function clearViewX(ctx: PartContext, level: number, s: number, floorY: number, dirZ: 1 | -1): number {
  const { shape, layout } = ctx;
  const z = shape.z(s);
  const [z0, z1] = dirZ > 0 ? [z + 0.3, z + 3] : [z - 3, z - 0.3];
  const room = shape.innerHalfWidth(s, floorY + 0.01) - 0.4;
  const candidates = [0, -0.8, 0.8, -1.2, 1.2].filter((x) => Math.abs(x) <= room);
  const free = (x: number) =>
    !layout.footprints.some((f) => f.level === level && f.x0 < x + 0.25 && f.x1 > x - 0.25 && f.z0 < z1 && f.z1 > z0);
  return candidates.find(free) ?? 0;
}

/**
 * Sala do capitão sob o castelo da popa: piso (rebaixado na Chalupa e no Bergantim), forro
 * nos bordos, forro do espelho com as janelas por dentro, parede da frente abaixo do convés
 * principal (quando o piso é rebaixado), vaus, móveis e lanterna.
 */
export function buildCabin(ctx: PartContext): void {
  const { shape, solid, config, layout } = ctx;
  const { from, to } = layout.cabinRange;
  const castle = config.castles[config.interior.cabin.castle];
  const floor = (s: number) => layout.cabinFloorY(s);
  const ceiling = (s: number) => shape.mainDeckY(s) + castle.height;

  floorStrips(ctx, from, to, floor, floorPaint());
  liningWalls(ctx, from, to, floor, ceiling);
  beams(ctx, from, to, ceiling);

  // Forro do espelho: uma grade com as mesmas facetas do espelho, voltada para dentro.
  const facets = transomFacets(shape);
  const columns = Array.from({ length: facets + 1 }, (_, k) => -1 + (2 * k) / facets);
  const rows = [floor(0), ceiling(0)];
  const point = (c: number, y: number) => v3(c * shape.halfWidthAt(0, y), y, shape.transomZ(c, y) - LINING_INSET);
  const u = [0, 0];
  for (let k = 0; k < facets; k++) {
    const [a, b] = [columns[k], columns[k + 1]];
    const quad = [point(b, rows[0]), point(a, rows[0]), point(a, rows[1]), point(b, rows[1])];
    const next = [u[0] - planDistance(quad[0], quad[1]), u[1] - planDistance(quad[2], quad[3])];
    solid.quad(quad[0], quad[1], quad[2], quad[3], liningPaint(), {
      uvs: [[next[0], rows[0]], [u[0], rows[0]], [u[1], rows[1]], [next[1], rows[1]]],
    });
    [u[0], u[1]] = next;
  }
  // As janelas são planas e o forro é uma quina vista por dentro: ficam um pouco à frente dele.
  for (const spot of ctx.sternWindows()) {
    const x = spot.c * shape.halfWidthAt(0, spot.y);
    ctx.decal(spot.name, v3(x, spot.y, shape.transomZ(spot.c, spot.y) - LINING_INSET - WINDOW_LIFT), shape.transomNormal(spot.c, spot.y).negate());
  }

  if (config.interior.cabin.floor < 0) bulkhead(ctx, to, floor(to), shape.mainDeckY(to), 1, wallPaint());

  for (const spot of layout.cabinProps) buildProp(solid, spot, config.colors.trim);
  const table = layout.cabinProps.find((p) => p.kind === 'mapTable');
  if (table) {
    // Lanterna pendurada sobre a borda de estibordo da mesa, fora da linha de visão da porta.
    const lantern = paint('iron', config.colors.trim);
    const s = (shape.length / 2 - table.position.z) / shape.length;
    solid.box(v3(0.45, ceiling(s) - 0.25, table.position.z), v3(0.2, 0.28, 0.2), lantern);
    ctx.anchor('map_table', table.position.clone().setY(table.position.y + 0.8));
  }
  // Ponto de vista junto à porta, olhando para a popa, num corredor livre de mastros e móveis.
  const sView = to - 0.5 / shape.length;
  const xView = clearViewX(ctx, layout.cabinLevel, sView, floor(sView), 1);
  ctx.anchor('captain_cabin', v3(xView, floor(sView), shape.z(sView)), v3(0, 0, 1));
}

/**
 * Porão sob o convés principal: piso, forro, anteparas nas pontas, vaus, portinholas por
 * dentro (bateria do Galeão) e os objetos de cozinha, comida, munição e suprimentos.
 */
export function buildHold(ctx: PartContext): void {
  const { shape, solid, config, layout } = ctx;
  const { from, to } = config.interior.hold;
  const floor = (s: number) => layout.holdFloorY(s);
  const ceiling = (s: number) => shape.mainDeckY(s);

  floorStrips(ctx, from, to, floor, floorPaint());
  liningWalls(ctx, from, to, floor, ceiling);
  beams(ctx, from, to, ceiling);
  bulkhead(ctx, from, floor(from), ceiling(from), -1, wallPaint());
  bulkhead(ctx, to, floor(to), ceiling(to), 1, wallPaint());

  if (config.cannons.style === 'port') {
    for (const cannon of layout.cannons) {
      for (const side of [1, -1]) {
        const x = side * shape.innerHalfWidth(cannon.s, cannon.y);
        ctx.decal('largeGunport', v3(x, cannon.y, cannon.z), v3(-side, 0, 0));
      }
    }
  }

  for (const spot of layout.holdProps) {
    buildProp(solid, spot, config.colors.trim);
    if (spot.kind === 'stove') {
      const s = (shape.length / 2 - spot.position.z) / shape.length;
      buildChimney(solid, spot, ceiling(s));
    }
  }
  const sView = from + 0.8 / shape.length;
  const xView = clearViewX(ctx, HOLD, sView, floor(sView), -1);
  ctx.anchor('hold', v3(xView, floor(sView), shape.z(sView)), v3(0, 0, -1));
  const named: [string, string][] = [['stove', 'stove'], ['ammo', 'ammo'], ['chest', 'supplies']];
  for (const [kind, name] of named) {
    const spot = layout.holdProps.find((p) => p.kind === kind);
    if (spot) ctx.anchor(name, spot.position.clone().add(new Vector3(0, 0.4, 0)));
  }
}
