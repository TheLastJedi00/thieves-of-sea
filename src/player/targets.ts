import { toShip, toWorld } from '../combat/flight';
import type { WorldFixtures } from '../world/fixtures';
import { WORLD, type Body, type Frame, type FrameId } from './frames';
import { ladderInReach, type Ladder } from './ladder';
import { EYE_HEIGHT } from './player';
import { accepts, aimAt, lookDirection, type Station } from './targeting';
import type { Burden } from './water';

/** Até onde se procuram postos do mundo, em metros. */
const WORLD_REACH = 5;

/** O que um navio oferece às mãos. */
export interface ShipPosts {
  readonly frame: Frame;
  /** Mudam com o dano: os furos abertos, o toco no lugar da adriça. */
  stations: readonly Station[];
  readonly ladders: readonly Ladder[];
  /** De outra tripulação: só as escadas respondem. */
  readonly foreign?: boolean;
}

/** O posto na mira e de quem ele é. */
export type Target = Station & { readonly frame: FrameId };

/**
 * O que está na mira do corpo no instante `t`: os postos do espaço em que ele está e os do mundo por perto, com as
 * mesmas regras. Sem nenhum, a escada ao alcance das mãos, a mesma que `use` agarra em `stepBody`. `loads`: a carga e
 * os lugares dela, no espaço de cada um; quem leva um volume só acha o que o aceita.
 */
export function targetFor(body: Body, room: string | null, posts: readonly ShipPosts[], fixtures: WorldFixtures, t: number, loads: readonly Station[] = [], burden: Burden = 'free'): Target | null {
  if (body.mode === 'ladder' || body.vault) return null;
  const eye = { x: body.x, y: body.y + EYE_HEIGHT, z: body.z };
  const own = posts.find(({ frame }) => frame.id === body.frame) ?? null;
  const pose = own?.frame.poseAt(t);
  const inWorld = pose ? toWorld(pose, eye) : eye;

  const near = fixtures.stationsNear(inWorld, WORLD_REACH).map((station) => ({ station, frame: WORLD.id, position: pose ? toShip(pose, station.position) : station.position }));
  const aboard = own && !own.foreign ? own.stations.map((station) => ({ station, frame: own.frame.id, position: station.position })) : [];
  const cargo = loads.flatMap((station) => {
    const frame = station.frame ?? WORLD.id;
    if (frame === body.frame) return [{ station, frame, position: station.position }];
    return pose && frame === WORLD.id ? [{ station, frame, position: toShip(pose, station.position) }] : [];
  });
  const candidates = [...aboard, ...near, ...cargo].filter(({ station }) => burden !== 'cargo' || accepts(station.kind, burden)).map((c) => ({ ...c, kind: c.station.kind, index: c.station.index, room: c.station.room }));
  const aimed = aimAt(candidates, eye, lookDirection(body.yaw, body.pitch), room);
  if (aimed) return { ...aimed.station, frame: aimed.frame };

  if (room !== null) return null;
  const world = fixtures.laddersNear(inWorld, WORLD_REACH);
  const grip = ladderInReach(body, own?.frame ?? WORLD, posts, world, t);
  if (!grip) return null;
  const list = grip.frame.id === WORLD.id ? fixtures.ladders : posts.find(({ frame }) => frame.id === grip.frame.id)!.ladders;
  return { kind: 'ladder', index: list.indexOf(grip.ladder), position: grip.ladder.top, room: null, frame: grip.frame.id };
}
