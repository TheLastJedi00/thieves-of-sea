import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  Vector3,
} from 'three';
import { HullShape } from './hull-shape';
import { PALETTE } from './palette';
import { PartContext } from './parts/context';
import { buildCannons, buildHatch, buildHelmAndRudder, buildStern } from './parts/fittings';
import { buildHull, buildMainDeck } from './parts/hull';
import { buildRig } from './parts/rig';
import { buildCastles } from './parts/superstructure';
import type { ShipConfig } from './types';

// Materiais compartilhados entre todos os navios. Dupla face: a amurada é uma superfície
// sem espessura, vista por fora e por dentro; o flat shading ilumina as duas faces.
const solidMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide });
const sailMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide });
const riggingMaterial = new LineBasicMaterial({ color: PALETTE.rope });

const FORWARD = new Vector3(0, 0, 1);

export interface ShipUserData {
  id: string;
  name: string;
  length: number;
  beam: number;
}

/**
 * Gera o modelo de um navio a partir da configuração. O grupo retornado contém:
 * - `hull`: mesh com todas as peças opacas;
 * - `sails`: mesh com velas e bandeira;
 * - `rigging`: linhas do cordame;
 * - `anchors`: objetos vazios nomeados (timão, convés, topo dos mastros, canhões),
 *   cujo +Z local aponta para a direção do ponto (ex.: para fora, na boca do canhão).
 */
export function buildShip(config: ShipConfig): Group {
  const shape = new HullShape(config);
  const ctx = new PartContext(config, shape);

  buildHull(ctx.solid, shape, config.colors);
  buildMainDeck(ctx.solid, shape);
  buildCastles(ctx);
  buildHatch(ctx);
  buildCannons(ctx);
  buildHelmAndRudder(ctx);
  buildStern(ctx);
  buildRig(ctx);

  const ship = new Group();
  ship.name = config.id;
  ship.userData = { id: config.id, name: config.name, length: config.hull.length, beam: config.hull.beam } satisfies ShipUserData;

  const hull = new Mesh(ctx.solid.toGeometry(), solidMaterial);
  hull.name = 'hull';
  const sails = new Mesh(ctx.sails.toGeometry(), sailMaterial);
  sails.name = 'sails';
  const riggingGeometry = new BufferGeometry();
  riggingGeometry.setAttribute('position', new Float32BufferAttribute(ctx.rigging, 3));
  const rigging = new LineSegments(riggingGeometry, riggingMaterial);
  rigging.name = 'rigging';

  const anchors = new Group();
  anchors.name = 'anchors';
  for (const spec of ctx.anchors) {
    const anchor = new Object3D();
    anchor.name = spec.name;
    anchor.position.copy(spec.position);
    if (spec.direction) anchor.quaternion.setFromUnitVectors(FORWARD, spec.direction.clone().normalize());
    anchors.add(anchor);
  }

  ship.add(hull, sails, rigging, anchors);
  return ship;
}
