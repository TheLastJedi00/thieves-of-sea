import { Object3D, Vector3, type BufferGeometry } from 'three';
import { SURFACE_LAYER_ATTRIBUTE } from '../core/mesh-builder';
import { surfaceLayer } from '../textures/surfaces';
import { bakeAmbientOcclusion, clearOcclusion, joinOcclusion } from './ambient-occlusion';
import { stumpTop } from './mast-fall';
import { glowPoints } from './glow-points';
import { hullCutout } from './hull-cutout';
import { hullProfile } from './hull-profile';
import { HullShape } from './hull-shape';
import { hullSolid } from './hull-solid';
import { insideHull, touchesShip } from './hits';
import { roomAt, shipNav, windowRoom } from './nav';
import { rainCover } from './rain-cover';
import { rigTargets } from './rig-targets';
import { bakeLampZones } from './lamp-zones';
import { shipStations } from './stations';
import { buildGroundTackle } from './parts/anchor';
import { buildBow } from './parts/bow';
import { buildCannons } from './parts/cannons';
import { mastPart, PartContext } from './parts/context';
import { buildDoors } from './parts/doors';
import { buildGlass } from './parts/glass';
import { buildHatch, buildHelmAndRudder, buildStern } from './parts/fittings';
import { buildHoles } from './parts/holes';
import { buildHull, buildMainDeck } from './parts/hull';
import { buildRig } from './parts/rig';
import { buildVanes } from './parts/vanes';
import { buildRack } from './parts/rack';
import { buildCabin, buildCastleRooms, buildHold } from './parts/interior';
import { buildFrames } from './parts/openings';
import type { ShaftWindow } from './parts/shafts';
import { buildLadders } from './parts/ladder';
import { buildLamps } from './parts/lamps';
import { buildSlamPoints } from './parts/slam-points';
import { buildBraces, buildHalyards } from './parts/tackle';
import { buildStairs } from './parts/stairs';
import { buildCastles } from './parts/superstructure';
import type { ShipData } from './build-ship';
import type { ShipConfig } from './types';

const FORWARD = new Vector3(0, 0, 1);

/** O que todos os navios de um tipo dividem: as malhas e tudo o que só depende da configuração. */
export interface ShipModel {
  readonly shape: HullShape;
  readonly layout: PartContext['layout'];
  readonly partNames: readonly string[];
  readonly data: ShipData;
  readonly geometries: Readonly<Record<'hull' | 'sails' | 'rigging' | 'glass' | 'moving', BufferGeometry>>;
  /** Janelas de onde saem os feixes de luz. */
  readonly shafts: readonly ShaftWindow[];
  /** Pontos nomeados, a copiar para cada navio. */
  readonly anchors: readonly Object3D[];
}

const models = new WeakMap<ShipConfig, ShipModel>();

/** Malha que fica na memória para o próximo navio do mesmo tipo: `disposeModel` não a libera. */
export const share = <G extends BufferGeometry>(geometry: G): G => {
  geometry.userData.shared = true;
  return geometry;
};

/** O modelo inteiro de um tipo de navio, feito uma vez só. */
export function shipModel(config: ShipConfig): ShipModel {
  const known = models.get(config);
  if (known) return known;
  const model = createModel(config);
  models.set(config, model);
  return model;
}

function createModel(config: ShipConfig): ShipModel {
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
  buildRack(ctx);
  buildCastleRooms(ctx);
  buildFrames(ctx);
  buildDoors(ctx);
  buildRig(ctx);
  buildVanes(ctx);
  buildBraces(ctx);
  buildHalyards(ctx);
  buildLamps(ctx);
  buildHoles(ctx);
  buildSlamPoints(ctx);

  const hull = ctx.solid.toGeometry();
  const moving = ctx.movingGeometry();
  const glass = buildGlass(ctx.layout.wallOpenings).toGeometry();
  // Portas medidas fechadas: a face de fora fica clara, e a de dentro, com a sombra do cômodo.
  bakeAmbientOcclusion([...hull.getAttribute('position').array, ...ctx.partPositions(config.masts.map((_, i) => mastPart(i)))], [hull, moving]);
  const seams = config.masts.map((mast) => ({ y: stumpTop(shape, mast), z: shape.z(mast.s), radius: mast.radius }));
  const seamAt = (x: number, z: number) => seams.find((seam) => Math.hypot(x, z - seam.z) < seam.radius + 0.01);
  const near = (a: number, b = Infinity) => Math.abs(a - b) < 1e-3;
  joinOcclusion([hull, moving], (x, y, z) => near(y, seamAt(x, z)?.y));
  // As pontas do toco e a madeira partida, que o mastro inteiro esconde.
  const tops = (p: Vector3, normal: Vector3) => near(p.y, seamAt(p.x, p.z)?.y) && Math.abs(normal.y) > 0.9;
  const spikes = surfaceLayer('tackle');
  const layer = hull.getAttribute(SURFACE_LAYER_ATTRIBUTE);
  clearOcclusion(moving, tops);
  clearOcclusion(hull, (p, normal, i) => tops(p, normal) || (layer.getX(i) === spikes && p.y > (seamAt(p.x, p.z)?.y ?? Infinity) - 1e-3));
  bakeLampZones(ctx.layout, shape, [hull, moving, glass]);

  const nav = shipNav(config, shape, ctx.layout);
  return {
    shape,
    layout: ctx.layout,
    partNames: ctx.partNames,
    data: {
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
      guns: ctx.layout.guns,
      traverse: config.cannons.traverse,
      stores: config.stores,
      hit: (point) => insideHull(shape, point),
      touch: (point) => touchesShip(shape, nav, point),
      rig: rigTargets(config, shape),
      stations: shipStations(config, shape, ctx.layout),
      ladders: ctx.layout.ladders,
      cargoSpots: ctx.layout.cargoSpots,
    },
    geometries: { hull: share(hull), sails: share(ctx.sailGeometry()), rigging: share(ctx.riggingGeometry()), glass: share(glass), moving: share(moving) },
    shafts: ctx.layout.wallOpenings
      .filter(({ kind }) => kind === 'window')
      .flatMap((opening) => {
        const behind = windowRoom(ctx.layout, shape, opening);
        return behind ? [{ opening, floorY: behind.floorY }] : [];
      }),
    anchors: ctx.anchors.map(({ name, position, direction }) => {
      const anchor = new Object3D();
      anchor.name = name;
      anchor.position.copy(position);
      if (direction) {
        const toward = direction.clone().normalize();
        anchor.quaternion.setFromUnitVectors(FORWARD, toward);
        // A direção explícita distingue "olha para +Z" de "sem direção" (ambos com quaternion identidade).
        anchor.userData.direction = toward;
      }
      return anchor;
    }),
  };
}
