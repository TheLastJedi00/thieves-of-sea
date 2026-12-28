import { Vector3 } from 'three';
import { cutBox } from '../../core/cut';
import { v3, type Paint, type UV } from '../../core/mesh-builder';
import { LINING_INSET } from '../hull-shape';
import { type Box2, type Room } from '../layout';
import { paint } from '../paints';
import type { PartContext } from './context';
import { deckStrip, transomFacets } from './hull';
import { RAILING_HEIGHT } from '../openings';
import { buildRailing } from './openings';
import { buildChimney, buildProp, INTERIOR_TINT } from './props';
import { buildFlight } from './stairs';

/** Distância entre vaus (vigas sob o convés de cima). */
const BEAM_SPACING = 1.25;
const BEAM_DEPTH = 0.12;
const BEAM_WIDTH = 0.18;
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
function liningWalls(
  ctx: PartContext,
  { from, to, floor, ceiling }: Pick<Room, 'from' | 'to' | 'floor' | 'ceiling'>,
  sides: readonly (1 | -1)[] = [1, -1],
): void {
  const { shape, solid } = ctx;
  const list = stationsBetween(ctx, from, to);
  const lining = liningPaint();
  const corner = (side: number, s: number, y: number) => {
    const { x, z } = shape.liningPoint(s, y);
    return v3(side * x, y, z);
  };
  for (const side of sides) {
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

/** Piso do cômodo (acompanha o tosado), montado em volta da abertura de uma escada, se houver. */
function floorStrips(ctx: PartContext, { from, to, floor }: Pick<Room, 'from' | 'to' | 'floor'>, hole?: Box2): void {
  const list = stationsBetween(ctx, from, to);
  const paint = floorPaint();
  const holes = hole ? [cutBox(v3(hole.x0, -100, hole.z0), v3(hole.x1, 100, hole.z1))] : [];
  ctx.solid.cutting(holes, () => {
    for (let i = 0; i < list.length - 1; i++) deckStrip(ctx.solid, ctx.shape, list[i], list[i + 1], floor(list[i]), floor(list[i + 1]), paint);
  });
}

/** Quanto as paredes descem abaixo do piso: ele é curvo (tosado), e a borda delas, reta. */
const WALL_SKIRT = 0.05;

/**
 * Parede transversal em `s`, do piso ao teto, na largura útil do casco. `facing` é o sentido
 * em Z para onde ela olha (o lado do cômodo).
 */
function bulkhead(ctx: PartContext, s: number, bottom: number, top: number, facing: 1 | -1, paint: Paint): void {
  const { shape } = ctx;
  const mid = Math.min(Math.max(0, bottom + 0.3), top - 0.3);
  // Nas pontas do próprio forro, que perto da proa recua também em z: não sobra fresta entre os dois.
  const edge = (side: number, y: number) => {
    const { x, z } = shape.liningPoint(s, y);
    return v3(side * x, y, z);
  };
  const foot = bottom - WALL_SKIRT;
  const points = [edge(-1, foot), edge(1, foot), edge(1, mid), edge(1, top), edge(-1, top), edge(-1, mid)];
  ctx.withOpenings(['bulkhead'], () => ctx.solid.polygon(facing > 0 ? points : points.reverse(), paint));
}

/** Vaus sob o teto, a cada 1,25 m, fora das aberturas do convés. */
function beams(ctx: PartContext, { id, from, to, ceiling }: Room): void {
  const { shape, solid, config, layout } = ctx;
  if (config.hull.length < BEAMS_MIN_LENGTH) return;
  const wood = wallPaint();
  const blocked = (s: number) => {
    const z = shape.z(s);
    const hole = layout.cabinStair?.hole;
    if (id === 'hold' && hole && z + BEAM_WIDTH > hole.z0 && z - BEAM_WIDTH < hole.z1) return true;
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
    !layout.footprints.some((f) => f.kind !== 'landing' && f.level === level && f.x0 < x + 0.25 && f.x1 > x - 0.25 && f.z0 < z1 && f.z1 > z0);
  return candidates.find(free) ?? 0;
}

/** Forro do espelho por dentro de um cômodo da popa: uma grade com as mesmas facetas, voltada para dentro. */
function transomLining(ctx: PartContext, { floor, ceiling }: Room): void {
  const { shape, solid } = ctx;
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
}

/** Lanterna pendurada do teto, acima da linha dos olhos. */
function buildLantern(ctx: PartContext, x: number, z: number, ceiling: (s: number) => number): void {
  const y = ceiling(0.5 - z / ctx.shape.length) - 0.25;
  ctx.solid.box(v3(x, y, z), v3(0.2, 0.28, 0.2), paint('iron', ctx.config.colors.trim));
}

/** Ponto de vista de um cômodo, `inset` metros à frente da parede em `s`, num corredor livre. */
function viewAnchor(ctx: PartContext, name: string, room: Room, s: number, dirZ: 1 | -1, inset: number): void {
  const sView = s - (dirZ * inset) / ctx.shape.length;
  const x = clearViewX(ctx, room.level, sView, room.floor(sView), dirZ);
  ctx.anchor(name, v3(x, room.floor(sView), ctx.shape.z(sView)), v3(0, 0, dirZ));
}

/**
 * Sala do capitão sob o castelo da popa: piso (rebaixado na Chalupa e no Bergantim), forro
 * nos bordos e no espelho, parede da frente abaixo do convés principal (quando o piso é
 * rebaixado), vaus, móveis e lanterna.
 */
export function buildCabin(ctx: PartContext): void {
  const { shape, solid, config, layout } = ctx;
  const room = layout.room('cabin')!;
  const { to, floor, ceiling } = room;

  floorStrips(ctx, room, layout.passage?.hole ?? layout.cabinStair?.hole);
  ctx.withOpenings(['side', 'transom'], () => {
    liningWalls(ctx, room);
    transomLining(ctx, room);
  });
  beams(ctx, room);
  if (config.interior.cabin.floor < 0) bulkhead(ctx, to, floor(to), shape.mainDeckY(to), 1, wallPaint());
  if (layout.passage) buildPassage(ctx);
  if (layout.cabinStair) buildCabinStair(ctx);

  for (const spot of layout.cabinProps) buildProp(solid, spot, config.colors.trim);
  const table = layout.cabinProps.find((p) => p.kind === 'mapTable');
  if (table) {
    // Sobre a borda de estibordo da mesa, fora da linha de visão da porta.
    buildLantern(ctx, 0.45, table.position.z, ceiling);
    ctx.anchor('map_table', table.position.clone().setY(table.position.y + 0.8));
  }
  viewAnchor(ctx, 'captain_cabin', room, to, 1, 0.5);
}

/** Descida da sala ao porão ao lado do poço, com as paredes dela e o corredor até a porta do porão. */
function buildPassage(ctx: PartContext): void {
  const { shape, solid, layout } = ctx;
  const { flight, hole, innerX, corridor } = layout.passage!;
  const wall = wallPaint();
  const cabin = layout.room('cabin')!;
  const sOf = (z: number) => 0.5 - z / shape.length;
  const footY = flight.foot.y;
  buildFlight(solid, flight, floorPaint(), wall);
  solid.quad(v3(hole.x0, footY, flight.foot.z), v3(hole.x1, footY, flight.foot.z), v3(hole.x1, footY, hole.z0), v3(hole.x0, footY, hole.z0), floorPaint());
  const [yFore, yAft] = [cabin.floor(sOf(hole.z0)), cabin.floor(sOf(hole.z1))];
  // Paredes laterais da descida, do piso do porão ao da sala, voltadas para ela.
  solid.quad(v3(hole.x0, footY, hole.z1), v3(hole.x0, footY, hole.z0), v3(hole.x0, yFore, hole.z0), v3(hole.x0, yAft, hole.z1), wall);
  solid.quad(v3(hole.x1, footY, hole.z0), v3(hole.x1, footY, hole.z1), v3(hole.x1, yAft, hole.z1), v3(hole.x1, yFore, hole.z0), wall);

  // Corredor: a antepara desce até o piso do porão, e a parede de dentro isola o poço.
  const { from, to } = corridor;
  const [z0, z1] = [shape.z(from), shape.z(to)];
  const floor = (s: number) => layout.holdFloorY(s);
  // Por baixo do forro, até quase o costado, como os outros pisos.
  const width = (s: number, y: number) => shape.halfWidthAt(s, y) - 0.02;
  const list = stationsBetween(ctx, from, to);
  for (let i = 0; i < list.length - 1; i++) {
    const [a, b] = [list[i], list[i + 1]];
    solid.quad(v3(innerX, floor(a), shape.z(a)), v3(width(a, floor(a)), floor(a), shape.z(a)), v3(width(b, floor(b)), floor(b), shape.z(b)), v3(innerX, floor(b), shape.z(b)), floorPaint());
  }
  solid.quad(v3(innerX, floor(from) - WALL_SKIRT, z0), v3(innerX, floor(to) - WALL_SKIRT, z1), v3(innerX, shape.mainDeckY(to), z1), v3(innerX, shape.mainDeckY(from), z0), wall);
  const top = cabin.floor(from);
  ctx.withOpenings(['bulkhead'], () =>
    solid.quad(v3(width(from, floor(from)), floor(from), z0), v3(innerX, floor(from), z0), v3(innerX, top, z0), v3(width(from, top), top, z0), wall),
  );
  liningWalls(ctx, { from, to, floor, ceiling: (s) => shape.mainDeckY(s) }, [1]);

  // Corrimãos nos dois lados da abertura do piso; a chegada fica livre.
  for (const x of [hole.x0, hole.x1]) buildRailing(ctx, [v3(x, yFore, hole.z0 + 0.15), v3(x, yAft, hole.z1)], RAILING_HEIGHT);
}

/** Escada do porão à sala do Galeão, com corrimão nos três lados da abertura sem chegada. */
function buildCabinStair(ctx: PartContext): void {
  const { shape, solid, layout } = ctx;
  const { flight, hole } = layout.cabinStair!;
  buildFlight(solid, flight, floorPaint(), wallPaint());
  const at = (x: number, z: number) => v3(x, layout.cabinFloorY(0.5 - z / shape.length), z);
  buildRailing(ctx, [at(hole.x0, hole.z0), at(hole.x0, hole.z1), at(hole.x1, hole.z1), at(hole.x1, hole.z0)], RAILING_HEIGHT);
}

/** Alojamento da proa e camarote da popa (Galeão), no nível de baixo dos castelos. */
export function buildCastleRooms(ctx: PartContext): void {
  const { layout, solid, config, shape } = ctx;
  const forecastle = layout.room('forecastle');
  if (forecastle) {
    const { from, to, floor, ceiling } = forecastle;
    floorStrips(ctx, forecastle);
    ctx.withOpenings(['side'], () => liningWalls(ctx, forecastle));
    bulkhead(ctx, to, floor(to), ceiling(to), 1, wallPaint());
    beams(ctx, forecastle);
    buildLantern(ctx, 0.5, shape.z((from + to) / 2), ceiling);
    viewAnchor(ctx, 'forecastle', forecastle, from, -1, 0.5);
  }
  const upper = layout.room('upper_cabin');
  if (upper) {
    ctx.withOpenings(['side', 'transom'], () => {
      liningWalls(ctx, upper);
      transomLining(ctx, upper);
    });
    beams(ctx, upper);
    buildLantern(ctx, 0.5, shape.z(upper.to / 2), upper.ceiling);
    viewAnchor(ctx, 'upper_cabin', upper, upper.to, 1, 0.5);
  }
  for (const spot of layout.castleProps) buildProp(solid, spot, config.colors.trim);
}

/**
 * Porão sob o convés principal: piso, forro, anteparas nas pontas, vaus e os objetos de cozinha, comida, munição e suprimentos.
 */
export function buildHold(ctx: PartContext): void {
  const { shape, solid, config, layout } = ctx;
  const room = layout.room('hold')!;
  const { from, to, floor, ceiling } = room;

  floorStrips(ctx, room);
  ctx.withOpenings(['side'], () => liningWalls(ctx, room));
  beams(ctx, room);
  bulkhead(ctx, from, floor(from), ceiling(from), -1, wallPaint());
  bulkhead(ctx, to, floor(to), ceiling(to), 1, wallPaint());

  for (const spot of layout.holdProps) {
    buildProp(solid, spot, config.colors.trim);
    if (spot.kind === 'stove') {
      const s = (shape.length / 2 - spot.position.z) / shape.length;
      buildChimney(solid, spot, ceiling(s));
    }
  }
  viewAnchor(ctx, 'hold', room, from, -1, 0.8);
  const named: [string, string][] = [['stove', 'stove'], ['ammo', 'ammo'], ['chest', 'supplies']];
  for (const [kind, name] of named) {
    const spot = layout.holdProps.find((p) => p.kind === kind);
    if (spot) ctx.anchor(name, spot.position.clone().add(new Vector3(0, 0.4, 0)));
  }
}
