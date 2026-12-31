import { Object3D, Vector3, type BufferGeometry } from 'three';
import { bakeAmbientOcclusion } from './ambient-occlusion';
import { glowPoints } from './glow-points';
import { hullCutout } from './hull-cutout';
import { hullProfile } from './hull-profile';
import { HullShape } from './hull-shape';
import { hullSolid } from './hull-solid';
import { insideHull, touchesShip } from './hits';
import { roomAt, shipNav, windowRoom } from './nav';
import { rainCover } from './rain-cover';
import { bakeLampZones } from './lamp-zones';
import { shipStations } from './stations';
import { buildGroundTackle } from './parts/anchor';
import { buildBow } from './parts/bow';
import { buildCannons, buildFarCannons } from './parts/cannons';
import { PartContext } from './parts/context';
import { buildDoors } from './parts/doors';
import { buildGlass } from './parts/glass';
import { buildHatch, buildHelmAndRudder, buildStern } from './parts/fittings';
import { buildHull, buildMainDeck } from './parts/hull';
import { buildRig } from './parts/rig';
import { buildVanes } from './parts/vanes';
import { buildCabin, buildCastleRooms, buildHold } from './parts/interior';
import { buildFrames, paintOpenings } from './parts/openings';
import type { ShaftWindow } from './parts/shafts';
import { buildLadders } from './parts/ladder';
import { buildLamps } from './parts/lamps';
import { buildSlamPoints } from './parts/slam-points';
import { buildBraces, buildHalyards } from './parts/tackle';
import { buildStairs } from './parts/stairs';
import { buildCastles } from './parts/superstructure';
import type { ShipData } from './build-ship';
import type { ShipLevel } from './ship-level';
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
const outlines = new WeakMap<ShipConfig, Map<ShipLevel, BufferGeometry>>();

/** Malha que fica na memória para o próximo navio do mesmo tipo: `disposeModel` não a libera. */
const share = <G extends BufferGeometry>(geometry: G): G => {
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

/** O navio visto de longe, numa malha só, com as mesmas peças móveis do inteiro. Feito uma vez por tipo. */
export function outlineOf(config: ShipConfig, level: Exclude<ShipLevel, 'full'>): BufferGeometry {
  const known = outlines.get(config)?.get(level);
  if (known) return known;
  const geometry = share(createOutline(config, level));
  outlines.set(config, (outlines.get(config) ?? new Map<ShipLevel, BufferGeometry>()).set(level, geometry));
  return geometry;
}

/** Faz as malhas dos navios em passos: quem chama os espalha pela espera, para nenhum navio travar o quadro ao chegar. */
export function* prepareModels(configs: readonly ShipConfig[]): Generator<void> {
  for (const config of configs) {
    shipModel(config);
    yield;
    for (const level of ['mid', 'far'] as const) {
      outlineOf(config, level);
      yield;
    }
  }
}

function createOutline(config: ShipConfig, level: Exclude<ShipLevel, 'full'>): BufferGeometry {
  const { shape, layout, partNames } = shipModel(config);
  const ctx = new PartContext(config, shape, level, { layout, partNames: [...partNames] });
  buildHull(ctx.solid, shape, config.colors, ctx.hull);
  buildBow(ctx);
  buildMainDeck(ctx.solid, shape, [], ctx.hull.stations);
  buildCastles(ctx);
  buildRig(ctx);
  buildVanes(ctx);
  if (level === 'mid') {
    buildFarCannons(ctx);
    buildStern(ctx);
    paintOpenings(ctx);
  }
  if (ctx.partNames.length > partNames.length) throw new Error(`Peças só do nível ${level}: ${ctx.partNames.slice(partNames.length)}`);
  return ctx.levelGeometry();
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
  buildCastleRooms(ctx);
  buildFrames(ctx);
  buildDoors(ctx);
  buildRig(ctx);
  buildVanes(ctx);
  buildBraces(ctx);
  buildHalyards(ctx);
  buildLamps(ctx);
  buildSlamPoints(ctx);

  const hull = ctx.solid.toGeometry();
  const moving = ctx.movingGeometry();
  const glass = buildGlass(ctx.layout.wallOpenings).toGeometry();
  // Portas medidas fechadas: a face de fora fica clara, e a de dentro, com a sombra do cômodo.
  bakeAmbientOcclusion(hull.getAttribute('position').array, [hull, moving]);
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
      stations: shipStations(config, shape, ctx.layout),
      ladders: ctx.layout.ladders,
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
