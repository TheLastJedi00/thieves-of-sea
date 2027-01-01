import { Float32BufferAttribute, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintRunsOf, SURFACE_UV_ATTRIBUTE, type PaintRun } from '../core/mesh-builder';
import { PART_ATTRIBUTE } from './part-poses';
import { buildBow } from './parts/bow';
import { FURLED_ATTRIBUTE, FURLED_NORMAL_ATTRIBUTE, FURLED_UV_ATTRIBUTE, PartContext } from './parts/context';
import { buildFarCannons, paintOpenings, thinHull } from './parts/far';
import { buildStern } from './parts/fittings';
import { buildHull, buildMainDeck } from './parts/hull';
import { buildRig } from './parts/rig';
import { buildCastles } from './parts/superstructure';
import { buildVanes } from './parts/vanes';
import { NO_EMBLEM, SAIL_BULGE_ATTRIBUTE, SAIL_EMBLEM_ATTRIBUTE, SAIL_FLAT_ATTRIBUTE } from './sail-shape';
import type { ShipLevel } from './ship-level';
import { share, shipModel } from './ship-model';
import type { ShipConfig } from './types';

const outlines = new WeakMap<ShipConfig, Map<ShipLevel, BufferGeometry>>();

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
  const ctx = new PartContext(config, shape, { level, layout, partNames: [...partNames], hull: thinHull(shape, level) });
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
  return joined(ctx);
}

/** Tudo numa malha só, para o material das velas: o que não é pano fica parado na forma em que foi construído. */
function joined(ctx: PartContext): BufferGeometry {
  const still = (geometry: BufferGeometry): BufferGeometry => {
    const { position, normal } = geometry.attributes;
    const flat = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) flat.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 4);
    return geometry
      .setAttribute(FURLED_ATTRIBUTE, position.clone())
      .setAttribute(FURLED_NORMAL_ATTRIBUTE, normal.clone())
      .setAttribute(FURLED_UV_ATTRIBUTE, geometry.getAttribute(SURFACE_UV_ATTRIBUTE).clone())
      .setAttribute(SAIL_BULGE_ATTRIBUTE, new Float32BufferAttribute(new Float32Array(flat.length), 4))
      .setAttribute(SAIL_FLAT_ATTRIBUTE, new Float32BufferAttribute(flat, 4))
      .setAttribute(SAIL_EMBLEM_ATTRIBUTE, new Float32BufferAttribute(new Float32Array(position.count * 2).fill(NO_EMBLEM[0]), 2));
  };
  const fixed = ctx.solid.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(new Float32Array(ctx.solid.vertexCount), 1));
  const pieces = [still(fixed), still(ctx.movingGeometry()), ctx.sailGeometry()];
  const whole = mergeGeometries(pieces);
  let before = 0;
  const paintRuns = pieces.flatMap((piece) => {
    const from = before;
    before += piece.getAttribute('position').count;
    return paintRunsOf(piece).map((run): PaintRun => ({ ...run, start: run.start + from }));
  });
  whole.userData = { paintRuns };
  return whole;
}
