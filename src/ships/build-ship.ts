import { Group, LineSegments, Mesh, Object3D, Vector3 } from 'three';
import type { HullSolid } from '../player/hull-body';
import type { ShipNav, Vec3 } from '../player/nav';
import type { Station } from '../player/targeting';
import { bakeAmbientOcclusion } from './ambient-occlusion';
import { ditherMaterial } from '../textures/surface-material';
import { glowPoints, type GlowPoint } from './glow-points';
import { hullCutout, type HullCutout } from './hull-cutout';
import { hullProfile, type HullProfile } from './hull-profile';
import { HullShape } from './hull-shape';
import { hullSolid } from './hull-solid';
import { insideHull, touchesShip } from './hits';
import type { ShipLadder } from './ladder';
import type { Gun, RoomId } from './layout';
import { roomAt, shipNav, windowRoom } from './nav';
import { rainCover, type CoverSpan } from './rain-cover';
import { bakeLampZones } from './lamp-zones';
import { PartPoses } from './part-poses';
import { createShipMaterials } from './ship-materials';
import { ShipParts } from './ship-parts';
import { shipStations } from './stations';
import { buildGroundTackle } from './parts/anchor';
import { buildBow } from './parts/bow';
import { buildCannons } from './parts/cannons';
import { PartContext } from './parts/context';
import { buildDoors } from './parts/doors';
import { buildGlass } from './parts/glass';
import { buildHatch, buildHelmAndRudder, buildStern } from './parts/fittings';
import { buildHull, buildMainDeck } from './parts/hull';
import { buildRig } from './parts/rig';
import { buildVanes } from './parts/vanes';
import { buildCabin, buildCastleRooms, buildHold } from './parts/interior';
import { buildFrames } from './parts/openings';
import { buildShafts } from './parts/shafts';
import { buildLadders } from './parts/ladder';
import { buildLamps } from './parts/lamps';
import { buildSlamPoints } from './parts/slam-points';
import { buildBraces, buildHalyards } from './parts/tackle';
import { buildStairs } from './parts/stairs';
import { buildCastles } from './parts/superstructure';
import type { HandlingConfig, MastConfig, MotionConfig, ShipConfig, StoresConfig } from './types';

const FORWARD = new Vector3(0, 0, 1);

export interface BuildOptions {
  /** Navio que não é o do jogador: some de longe, à noite, conforme `userData.sight`. */
  foreign?: boolean;
}

export interface ShipUserData {
  id: string;
  name: string;
  length: number;
  beam: number;
  motion: MotionConfig;
  handling: HandlingConfig;
  masts: readonly MastConfig[];
  /** Por onde o jogador anda. */
  nav: ShipNav;
  /** O casco por fora, contra quem nada ou cai. */
  solid: HullSolid;
  /** Cômodo coberto em que está um ponto do navio, ou `null` a céu aberto. */
  roomAt(point: Readonly<Vec3>): RoomId | null;
  /** Perfil do casco para tirar a água de dentro dele. */
  cutout: HullCutout;
  /** O casco como o fundo e os obstáculos o veem. */
  profile: HullProfile;
  /** Onde a chuva não cai: sob os conveses. */
  cover: readonly CoverSpan[];
  /** De onde saem as luzes vistas de longe. */
  glow: readonly GlowPoint[];
  /** Quanto do navio aparece, de 0 a 1. Só vale nos construídos com `foreign`. */
  sight: { value: number };
  /** Canhões, na ordem dos controles, e o giro máximo da mira. */
  guns: readonly Gun[];
  traverse: number;
  /** Quanto cabe nos baús. */
  stores: StoresConfig;
  /** Se uma bala neste ponto acertou o casco, e se um item arremessado do navio encosta nele. */
  hit(point: Vec3): boolean;
  touch(point: Vec3): boolean;
  /** O que se opera com as mãos. */
  stations: readonly Station[];
  /** Escadas de mão, por onde se sobe da água ao convés. */
  ladders: readonly ShipLadder[];
  /** Portas, velas, timão, cabrestante e âncora. */
  parts: ShipParts;
}

/**
 * Gera o modelo de um navio a partir da configuração. O grupo retornado contém:
 * - `hull`: mesh com todas as peças opacas;
 * - `sails`: mesh com velas e bandeira, que abre e recolhe no vertex shader;
 * - `rigging`: linhas do cordame;
 * - `glass`: vidraças translúcidas, fora dos renders extras da água;
 * - `moving`: portas, roda do timão, cabrestante e âncora, movidos por `userData.parts`;
 * - `shafts`: feixes de luz das janelas, visíveis só com o jogador num cômodo;
 * - `anchors`: objetos vazios nomeados (timão, convés, topo dos mastros, canhões, cabrestante, âncoras,
 *   pontos de impacto nas ondas),
 *   cujo +Z local aponta para a direção do ponto (ex.: para fora, na boca do canhão).
 */
export function buildShip(config: ShipConfig, { foreign = false }: BuildOptions = {}): Group {
  const shape = new HullShape(config);
  const ctx = new PartContext(config, shape);

  ctx.withOpenings(['side', 'transom'], () => buildHull(ctx.solid, shape, config.colors));
  buildBow(ctx);
  buildMainDeck(ctx.solid, shape, ctx.layout.openings);
  buildCastles(ctx);
  buildHatch(ctx);
  buildGroundTackle(ctx);
  buildCannons(ctx);
  buildHelmAndRudder(ctx);
  buildStern(ctx);
  buildStairs(ctx);
  buildLadders(ctx);
  buildCabin(ctx);
  buildHold(ctx);
  buildCastleRooms(ctx);
  buildFrames(ctx);
  buildDoors(ctx);
  buildRig(ctx);
  buildVanes(ctx);
  buildBraces(ctx);
  buildHalyards(ctx);
  buildLamps(ctx);
  buildSlamPoints(ctx);

  const poses = new PartPoses(ctx.partNames);
  const parts = new ShipParts(config, shape, ctx.layout, poses);
  const materials = createShipMaterials(poses.texture, parts.lamps.uniforms);
  const sight = { value: 1 };
  if (foreign) for (const material of [materials.hull, materials.sails, materials.glass, materials.moving, materials.rigging]) ditherMaterial(material, sight);
  const nav = shipNav(config, shape, ctx.layout);
  const ship = new Group();
  ship.name = config.id;
  ship.userData = {
    id: config.id,
    name: config.name,
    length: config.hull.length,
    beam: config.hull.beam,
    motion: config.motion,
    handling: config.handling,
    masts: config.masts,
    nav,
    solid: hullSolid(shape),
    roomAt: ({ x, y, z }) => roomAt(ctx.layout, shape, x, y, z)?.id ?? null,
    cutout: hullCutout(shape, config),
    profile: hullProfile(shape, config),
    cover: rainCover(config, shape, ctx.layout),
    glow: glowPoints(ctx.layout, shape),
    sight,
    guns: ctx.layout.guns,
    traverse: config.cannons.traverse,
    stores: config.stores,
    hit: (point) => insideHull(shape, point),
    touch: (point) => touchesShip(shape, nav, point),
    stations: shipStations(config, shape, ctx.layout),
    ladders: ctx.layout.ladders,
    parts,
  } satisfies ShipUserData;

  const hullGeometry = ctx.solid.toGeometry();
  const hull = new Mesh(hullGeometry, materials.hull);
  hull.name = 'hull';
  const sails = new Mesh(ctx.sailGeometry(), materials.sails);
  sails.name = 'sails';
  sails.customDepthMaterial = materials.sailsDepth;
  sails.userData.mask = materials.sailsMask;
  const rigging = new LineSegments(ctx.riggingGeometry(), materials.rigging);
  rigging.name = 'rigging';

  const glass = new Mesh(buildGlass(ctx.layout.wallOpenings).toGeometry(), materials.glass);
  glass.name = 'glass';
  const moving = new Mesh(ctx.movingGeometry(), materials.moving);
  moving.name = 'moving';
  moving.customDepthMaterial = materials.movingDepth;
  moving.userData.mask = materials.movingMask;
  // Peças, velas e cabos saem do volume em que foram construídos, e estão sempre junto do navio.
  moving.frustumCulled = sails.frustumCulled = rigging.frustumCulled = false;

  const shafts = buildShafts(
    ctx.layout.wallOpenings.filter((o) => o.kind === 'window').flatMap((opening) => {
      const behind = windowRoom(ctx.layout, shape, opening);
      return behind ? [{ opening, floorY: behind.floorY }] : [];
    }),
  );
  // Portas medidas fechadas: a face de fora fica clara, e a de dentro, com a sombra do cômodo.
  bakeAmbientOcclusion(hullGeometry.getAttribute('position').array, [hullGeometry, moving.geometry]);
  bakeLampZones(ctx.layout, shape, [hullGeometry, moving.geometry, glass.geometry]);

  const anchors = new Group();
  anchors.name = 'anchors';
  for (const spec of ctx.anchors) {
    const anchor = new Object3D();
    anchor.name = spec.name;
    anchor.position.copy(spec.position);
    if (spec.direction) {
      anchor.quaternion.setFromUnitVectors(FORWARD, spec.direction.clone().normalize());
      // A direção explícita distingue "olha para +Z" de "sem direção" (ambos com quaternion identidade).
      anchor.userData.direction = spec.direction.clone().normalize();
    }
    anchors.add(anchor);
  }

  ship.add(hull, sails, rigging, glass, moving, shafts, anchors);
  return ship;
}
