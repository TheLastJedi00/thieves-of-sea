import { Group, LineSegments, Mesh } from 'three';
import type { HullSolid } from '../player/hull-body';
import type { ShipNav, Vec3 } from '../player/nav';
import type { Station } from '../player/targeting';
import type { GlowPoint } from './glow-points';
import type { HullCutout } from './hull-cutout';
import type { HullProfile } from './hull-profile';
import type { ShipLadder } from './ladder';
import type { Gun, RoomId } from './layout';
import type { CoverSpan } from './rain-cover';
import { PartPoses } from './part-poses';
import { ShipLevels } from './ship-levels';
import { createShipMaterials } from './ship-materials';
import { shipModel } from './ship-model';
import { ShipParts } from './ship-parts';
import { buildShafts } from './parts/shafts';
import type { HandlingConfig, MastConfig, MotionConfig, ShipConfig, StoresConfig } from './types';

export interface BuildOptions {
  /** Navio que não é o do jogador: muda de detalhe com a distância e some de longe, conforme `userData.levels`. */
  foreign?: boolean;
}

/** O que se sabe de um navio pelo tipo dele. */
export interface ShipData {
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
}

export interface ShipUserData extends ShipData {
  /** Portas, velas, timão, cabrestante e âncora. */
  parts: ShipParts;
  /** O que se desenha dele conforme a distância. Só nos construídos com `foreign`. */
  levels: ShipLevels | null;
}

/**
 * Monta um navio a partir da configuração. As malhas são do tipo dele (`shipModel`); as poses, os materiais e as
 * luminárias são só deste. O grupo retornado contém:
 * - `hull`: mesh com todas as peças opacas;
 * - `sails`: mesh com velas e bandeira, que abre e recolhe no vertex shader;
 * - `rigging`: linhas do cordame;
 * - `glass`: vidraças translúcidas, fora dos renders extras da água;
 * - `moving`: portas, roda do timão, cabrestante e âncora, movidos por `userData.parts`;
 * - `shafts`: feixes de luz das janelas, visíveis só com o jogador num cômodo;
 * - `mid` e `far`, só com `foreign`: o navio visto de longe, cada um numa malha só;
 * - `anchors`: objetos vazios nomeados (timão, convés, topo dos mastros, canhões, cabrestante, âncoras,
 *   pontos de impacto nas ondas),
 *   cujo +Z local aponta para a direção do ponto (ex.: para fora, na boca do canhão).
 */
export function buildShip(config: ShipConfig, { foreign = false }: BuildOptions = {}): Group {
  const { shape, layout, partNames, data, geometries, shafts, anchors: spots } = shipModel(config);
  const poses = new PartPoses(partNames);
  const parts = new ShipParts(config, shape, layout, poses);
  const materials = createShipMaterials(poses.texture, parts.lamps.uniforms);

  const hull = new Mesh(geometries.hull, materials.hull);
  hull.name = 'hull';
  const sails = new Mesh(geometries.sails, materials.sails);
  sails.name = 'sails';
  sails.customDepthMaterial = materials.sailsDepth;
  sails.userData.mask = materials.sailsMask;
  const rigging = new LineSegments(geometries.rigging, materials.rigging);
  rigging.name = 'rigging';
  const glass = new Mesh(geometries.glass, materials.glass);
  glass.name = 'glass';
  const moving = new Mesh(geometries.moving, materials.moving);
  moving.name = 'moving';
  moving.customDepthMaterial = materials.movingDepth;
  moving.userData.mask = materials.movingMask;
  // Peças, velas e cabos saem do volume em que foram construídos, e estão sempre junto do navio.
  moving.frustumCulled = sails.frustumCulled = rigging.frustumCulled = false;

  const anchors = new Group();
  anchors.name = 'anchors';
  for (const spot of spots) {
    const anchor = spot.clone();
    // `clone` passa o `userData` por JSON, e a direção é um vetor.
    anchor.userData = { ...spot.userData };
    anchors.add(anchor);
  }

  const ship = new Group();
  ship.name = config.id;
  ship.add(hull, sails, rigging, glass, moving, buildShafts(shafts), anchors);
  const levels = foreign ? new ShipLevels(config, [hull, sails, rigging, glass, moving], poses.texture, parts.lamps.uniforms) : null;
  if (levels) ship.add(...levels.outlines);
  ship.userData = { ...data, parts, levels } satisfies ShipUserData;
  return ship;
}
