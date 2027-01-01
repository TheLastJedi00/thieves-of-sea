import { Vector3 } from 'three';
import { MeshBuilder, v3, type Paint } from '../../core/mesh-builder';
import { STRINGER_OFFSET, type Flight } from '../layout';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';

const UP = new Vector3(0, 1, 0);
/** Altura da braçola em volta da abertura da escada do porão. */
const COAMING = 0.12;
/** Corrimão: altura acima dos degraus e raio da barra. */
const RAIL_HEIGHT = 0.85;
const RAIL_RADIUS = 0.04;

/**
 * Lance de escada barato: cada degrau tem só o piso e o espelho (as faces laterais ficam
 * contra as zancas). As zancas são uma placa por lado, fechada até o chão, com o bico dos
 * degraus aparecendo acima dela.
 */
export function buildFlight(b: MeshBuilder, f: Flight, tread: Paint = PAINTS.deck, riser: Paint = PAINTS.darkWood): void {
  const right = new Vector3().crossVectors(f.dir, UP).normalize();
  const half = f.width / 2;
  const at = (d: number, y: number, side: number) => f.foot.clone().addScaledVector(f.dir, d).addScaledVector(right, side * half).setY(f.foot.y + y);
  for (let k = 1; k <= f.steps; k++) {
    const d = (k - 1) * f.tread;
    const y0 = (k - 1) * f.rise;
    const y1 = k * f.rise;
    // Espelho voltado para quem sobe (contra `dir`).
    if (k < f.steps || f.lastRiser) b.quad(at(d, y1, 1), at(d, y1, -1), at(d, y0, -1), at(d, y0, 1), riser);
    // Piso; o do último degrau é o próprio convés de cima.
    if (k < f.steps) b.quad(at(d + f.tread, y1, 1), at(d + f.tread, y1, -1), at(d, y1, -1), at(d, y1, 1), tread);
  }
  if (!f.stringers) return;
  const run = (f.steps - 1) * f.tread;
  const top = f.steps * f.rise;
  for (const side of [1, -1]) {
    const s = side * STRINGER_OFFSET;
    const corners = [at(0, 0, s), at(run, 0, s), at(run, top, s), at(0, f.rise, s)];
    // Face para fora do lance (sentido de `right` × lado).
    if (side > 0) b.quad(corners[0], corners[1], corners[2], corners[3], riser);
    else b.quad(corners[3], corners[2], corners[1], corners[0], riser);
  }
}

/**
 * Corrimão no lado aberto de um lance, por dentro da zanca: balaústres no primeiro e no último
 * degrau (e no meio, nos lances longos) e a barra inclinada até a borda do convés de cima.
 */
function buildHandrail(b: MeshBuilder, f: Flight, rail: Paint): void {
  if (f.openSide === 0) return;
  const right = new Vector3().crossVectors(f.dir, UP).normalize();
  const offset = f.openSide * ((STRINGER_OFFSET * f.width) / 2 - RAIL_RADIUS);
  const run = (f.steps - 1) * f.tread;
  const at = (d: number, y: number) => f.foot.clone().addScaledVector(f.dir, d).addScaledVector(right, offset).setY(f.foot.y + y);
  // Altura do piso no degrau `k` (1 a `steps - 1`) e da barra a `d` metros do pé.
  const railY = (d: number) => f.rise * (d / f.tread + 0.5) + RAIL_HEIGHT;
  const posts = [1, ...(f.steps > 7 ? [Math.round(f.steps / 2)] : []), f.steps - 1];
  for (const k of posts) {
    const d = (k - 0.5) * f.tread;
    b.cylinder(at(d, k * f.rise), at(d, railY(d)), 0.03, 0.03, 4, PAINTS.mastWood);
  }
  b.cylinder(at(0, railY(0)), at(run, railY(run)), RAIL_RADIUS, RAIL_RADIUS, 4, rail, true);
}

/** Escadas dos castelos, poço da porta da sala do capitão e escada do porão. */
export function buildStairs(ctx: PartContext): void {
  const { layout, solid } = ctx;
  const rail = paint('trim', ctx.config.colors.trim, 'trim');
  for (const flight of layout.flights) {
    buildFlight(solid, flight);
    buildHandrail(solid, flight, rail);
  }
  buildWell(ctx);
  buildCompanionway(ctx);
}

/**
 * Poço diante da porta da sala: patamar no nível do piso da sala, degraus subindo até o
 * convés principal e duas paredes laterais (o costado do poço).
 */
function buildWell(ctx: PartContext): void {
  const { layout, shape, solid } = ctx;
  const well = layout.well;
  if (!well) return;
  const { flight, floorY, opening } = well;
  buildFlight(solid, flight);
  const zDoor = shape.z(well.s);
  const zFoot = flight.foot.z;
  const half = flight.width / 2;
  solid.quad(v3(-half, floorY, zDoor), v3(half, floorY, zDoor), v3(half, floorY, zFoot), v3(-half, floorY, zFoot), PAINTS.deck);
  const zFront = shape.z(opening.s1);
  const deckAt = (z: number) => shape.mainDeckY((shape.length / 2 - z) / shape.length);
  for (const side of [1, -1]) {
    const x = side * half;
    const wall = [v3(x, floorY, zDoor), v3(x, floorY, zFront), v3(x, deckAt(zFront), zFront), v3(x, deckAt(zDoor), zDoor)];
    // Paredes voltadas para dentro do poço.
    if (side > 0) solid.quad(wall[3], wall[2], wall[1], wall[0], PAINTS.darkWood);
    else solid.quad(wall[0], wall[1], wall[2], wall[3], PAINTS.darkWood);
  }
}

/** Escada íngreme do porão com uma braçola baixa em volta da abertura do convés. */
function buildCompanionway(ctx: PartContext): void {
  const { layout, shape, solid } = ctx;
  const { flight, opening } = layout.companionway;
  buildFlight(solid, flight);
  const z0 = shape.z(opening.s1);
  const z1 = shape.z(opening.s0);
  const y = (z: number) => shape.mainDeckY((shape.length / 2 - z) / shape.length);
  const { x0, x1 } = opening;
  const t = 0.08;
  // Quatro lados da braçola: face externa, topo e face interna (vista por quem desce).
  const ring = [
    [v3(x0, 0, z1), v3(x1, 0, z1)],
    [v3(x1, 0, z1), v3(x1, 0, z0)],
    [v3(x1, 0, z0), v3(x0, 0, z0)],
    [v3(x0, 0, z0), v3(x0, 0, z1)],
  ];
  for (const [a, b] of ring) {
    const out = new Vector3().subVectors(b, a).cross(UP).normalize().multiplyScalar(t);
    const a0 = a.clone().setY(y(a.z));
    const b0 = b.clone().setY(y(b.z));
    const a1 = a0.clone().add(out);
    const b1 = b0.clone().add(out);
    const lift = (p: Vector3) => p.clone().setY(p.y + COAMING);
    solid.quad(a1, b1, lift(b1), lift(a1), PAINTS.darkWood);
    solid.quad(lift(a1), lift(b1), lift(b0), lift(a0), PAINTS.darkWood);
    solid.quad(lift(a0), lift(b0), b0, a0, PAINTS.darkWood);
  }
}
