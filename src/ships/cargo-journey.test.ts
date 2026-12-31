import { describe, expect, it } from 'vitest';
import { carriedBy } from '../cargo/cargo';
import { LocalCargoDesk } from '../cargo/desk';
import { lie, type Surroundings as CargoSurroundings } from '../cargo/drop';
import { askCargo, cargoStations } from '../cargo/hands';
import { toWorld } from '../combat/flight';
import { NO_ACTIONS } from '../input/actions';
import { stepBody, type BodyInput, type Surroundings } from '../player/body';
import { createBody, WORLD, type Body, type Frame } from '../player/frames';
import type { Ladder } from '../player/ladder';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { supportAt, type ShipNav, type Vec3 } from '../player/nav';
import { reachable } from '../player/reach';
import { targetFor, type Target } from '../player/targets';
import { steadySea } from '../sea/sea-state';
import { shipPose, type ShipPose } from '../sea/ship-motion';
import { waterHeight } from '../sea/waves';
import { WorldFixtures } from '../world/fixtures';
import { landSpaceOf } from '../world/land-space';
import type { ShipUserData } from './build-ship';
import { SHIPS, buildShip } from './index';
import { shipHost } from './ship-host';

/** O caminho inteiro de um caixote, com os navios, o corpo, a mira e as mãos do jogo. */

const NOW = 31_400_000;
const SEA = steadySea('coast');
const waterAt = (x: number, z: number, t: number): number => waterHeight(SEA, x, z, t);
const PRESS = { held: true, pressed: true };
/** Uma praia que desce para o mar, para -x, longe de qualquer ilha. */
const [EAST, NORTH] = [9000, 9000];
const beachAt = (x: number): number => Math.min(Math.max((x - EAST) * 0.2, -30), 4);
const landOf = (terrainAt: (x: number) => number) => landSpaceOf({ terrainAt, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });

class Porter {
  t = NOW;
  readonly desk = new LocalCargoDesk(() => this.t);
  target: Target | null = null;
  readonly around: Surroundings;
  readonly cargo: CargoSurroundings;

  constructor(public body: Body, private readonly aboard: { data: ShipUserData; frame: Frame } | null, private readonly ladders: readonly Ladder[] = [], land = landOf(beachAt)) {
    const hosts = aboard ? [shipHost(aboard.data, aboard.frame)] : [];
    this.around = { land, waterAt, hosts, ladders };
    this.cargo = { land, waterAt, ships: aboard ? [{ frame: aboard.frame, spots: aboard.data.cargoSpots, beam: aboard.data.beam, holds: hosts[0].holds }] : [] };
  }

  get room(): string | null {
    return this.body.frame === WORLD.id || this.body.mode === 'ladder' ? null : this.aboard!.data.roomAt(this.body);
  }
  get held() {
    return carriedBy(this.desk.all, 'eu');
  }

  private step(input: Partial<BodyInput>): void {
    this.t += STEP_TIME;
    const burden = this.held ? 'cargo' : 'free';
    ({ body: this.body } = stepBody(this.body, { moveX: 0, moveY: 0, ...input, burden }, this.around, this.t));
    const posts = this.aboard ? [{ frame: this.aboard.frame, stations: this.aboard.data.stations, ladders: this.aboard.data.ladders }] : [];
    const loads = cargoStations(this.desk.all, { me: 'eu', body: this.body }, this.cargo, this.t);
    this.target = targetFor(this.body, this.room, posts, new WorldFixtures([{ ladders: this.ladders }]), this.t, loads, burden);
  }

  until(what: string, seconds: number, input: () => Partial<BodyInput>, done: () => boolean): void {
    for (let i = 0; !done(); i++) {
      if (i > seconds / STEP_TIME) throw new Error(`não ${what}: ${JSON.stringify(this.body)}`);
      this.step(input());
    }
  }

  /** Vira-se para um ponto do espaço em que está. */
  face({ x, y, z }: Vec3): void {
    const [dx, dy, dz] = [x - this.body.x, y - this.body.y - EYE_HEIGHT, z - this.body.z];
    this.body = { ...this.body, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }

  /** Anda ou nada em linha reta até `done`. `at` é no espaço do corpo. */
  go(what: string, at: () => Vec3, seconds: number, done: () => boolean, extra: Partial<BodyInput> = {}): void {
    this.until(what, seconds, () => {
      this.face(at());
      const { x, z } = at();
      return { moveY: Math.min(1, Math.hypot(x - this.body.x, z - this.body.z)), ...extra };
    }, done);
  }

  async press(key: 'interact' | 'interactAlt'): Promise<void> {
    const { order } = askCargo(this.desk.all, { me: 'eu', body: this.body, room: this.room }, this.target, { ...NO_ACTIONS, [key]: PRESS }, true, this.cargo, this.t);
    expect(order, `${key} em ${JSON.stringify(this.target)}`).not.toBeNull();
    expect(await this.desk.ask(order!)).toBe(true);
  }
}

/** O caminho a pé de um ponto até 1,2 m de outro, sem passar rente a buraco algum. */
function route(nav: ShipNav, from: Vec3, to: Vec3): Vec3[] {
  const sides = [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]];
  const open = ({ x, y, z }: Vec3): boolean => sides.every(([dx, dz]) => Math.abs((supportAt(nav, x + dx, z + dz, y, 0.3)?.y ?? -9) - y) < 0.35);
  const safe = reachable(nav, from, 0.2).positions.filter((p) => open(p));
  const seen = new Map<Vec3, Vec3 | null>([[{ ...from }, null]]);
  for (const [at] of seen) {
    if (Math.hypot(at.x - to.x, at.z - to.z) < 1.2 && Math.abs(at.y - to.y) < 0.3) {
      const path: Vec3[] = [];
      for (let p: Vec3 | null = at; p; p = seen.get(p)!) path.unshift(p);
      return path;
    }
    for (const next of safe) if (!seen.has(next) && Math.hypot(next.x - at.x, next.z - at.z) < 0.35 && Math.abs(next.y - at.y) < 0.3) seen.set(next, at);
  }
  throw new Error('sem caminho');
}

const onBeach = (): Body => createBody(WORLD.id, EAST + 12, 2.4, NORTH, 0);
const crateAhead = { id: 'a', kind: 'crate', at: { in: 'ground' as const, frame: WORLD.id, x: EAST + 11, y: 2.2, z: NORTH, since: NOW } };

/** Da areia, com o caixote nas mãos, até a escada, e degrau acima. */
async function shipIt(porter: Porter, ladder: Ladder, frame: Frame): Promise<void> {
  expect(porter.desk.add(crateAhead)).toBe(true);
  porter.go('vê o caixote', () => ({ x: EAST + 11, y: 2.5, z: NORTH }), 3, () => porter.target?.kind === 'cargo');
  await porter.press('interact');
  expect(porter.held?.id).toBe('a');
  const beside = (): Vec3 => toWorld({ ...frame.poseAt(porter.t), pitch: 0, roll: 0 }, { x: ladder.foot.x + ladder.out.x * 0.7, y: 0, z: ladder.foot.z + ladder.out.z * 0.7 });
  porter.go('entra na água', beside, 30, () => porter.body.mode === 'swim');
  const swims = porter.t;
  porter.go('chega à escada', beside, 90, () => porter.target?.kind === 'ladder');
  expect(porter.t - swims).toBeGreaterThan(10);
  porter.go('agarra', beside, 20, () => porter.body.mode === 'ladder', { use: true });
  porter.until('solta a tecla', 1, () => ({}), () => porter.body.grip === 'up');
  porter.until('sobe', 15, () => ({ moveY: 1 }), () => porter.body.mode === 'walk');
  expect(porter.held?.id).toBe('a');
}

describe.each(SHIPS.map((c) => [c.name, c] as const))('%s', (_name, config) => {
  const data = buildShip(config).userData as ShipUserData;
  const poses = new Map<number, ShipPose>();
  // Parado a 45 m da linha d'água, de lado para a praia, com o bordo da primeira escada virado para ela.
  const place = { x: EAST - 45, z: NORTH, heading: data.ladders[0].out.x > 0 ? 0 : Math.PI };
  const frame: Frame = {
    id: config.id,
    poseAt: (t) => {
      const known = poses.get(t) ?? shipPose({ length: config.hull.length, beam: config.hull.beam, lag: config.motion.lag }, { ...place, speed: 0 } as Parameters<typeof shipPose>[1], SEA, t);
      poses.set(t, known);
      return known;
    },
  };

  it('um caixote vai da praia a um lugar do convés, a nado e pela escada, e volta', async () => {
    const [ladder] = data.ladders;
    const porter = new Porter(onBeach(), { data, frame });
    await shipIt(porter, ladder, frame);
    expect(porter.body.frame).toBe(config.id);

    // Um dos lugares do convés mais próximos, pelo caminho mais curto.
    const deck = data.cargoSpots.map((spot, i) => ({ ...spot, i })).filter(({ room, position }) => room === null && Math.abs(position.y - porter.body.y) < 0.8).sort((a, b) => Math.hypot(a.position.x - ladder.landing.x, a.position.z - ladder.landing.z) - Math.hypot(b.position.x - ladder.landing.x, b.position.z - ladder.landing.z)).slice(0, 2);
    const { path, i: spot } = deck.map(({ position, i }) => ({ i, path: route(data.nav, ladder.landing, position) })).sort((a, b) => a.path.length - b.path.length)[0];
    const follow = (way: readonly Vec3[]): void => {
      for (const at of way) porter.go('segue o caminho', () => at, 8, () => Math.hypot(porter.body.x - at.x, porter.body.z - at.z) < 0.1, { moveY: 0.5 });
    };
    follow(path);
    const { position } = data.cargoSpots[spot];
    porter.go('vê o lugar', () => ({ ...position, y: position.y + 0.3 }), 1, () => porter.target?.kind === 'cargoSpot', { moveY: 0 });
    expect(porter.target?.index).toBe(spot);
    await porter.press('interact');
    expect(porter.desk.all[0].at).toEqual({ in: 'ship', ship: config.id, spot });
    expect(porter.held).toBeNull();

    // De volta: pega-o, desce pela escada e sai na praia.
    porter.until('vê o caixote', 1, () => ({}), () => porter.target?.kind === 'cargo');
    await porter.press('interact');
    follow([...path].reverse());
    porter.go('volta à borda', () => ladder.landing, 12, () => Math.hypot(porter.body.x - ladder.landing.x, porter.body.z - ladder.landing.z) < 0.1, { moveY: 0.3 });
    porter.face(ladder.top);
    porter.until('pega a escada', 2, () => ({ use: true }), () => porter.body.mode === 'ladder');
    porter.until('desce', 20, () => ({ moveY: -1 }), () => porter.body.rung === 0);
    porter.until('solta', 2, () => ({ use: true }), () => porter.body.mode !== 'ladder');
    expect(porter.held?.id).toBe('a');
    porter.until('boia', 4, () => ({}), () => porter.body.mode === 'swim');
    porter.go('sai na praia', () => ({ x: EAST + 14, y: 2.8, z: NORTH }), 90, () => porter.body.mode === 'walk' && porter.body.x > EAST + 10);
    await porter.press('interactAlt');
    expect(porter.desk.all).toHaveLength(1);
    expect(lie(porter.desk.all[0].at, porter.cargo, porter.t)?.y).toBeGreaterThan(1.5);
  }, 60_000);
});

it('uma escada fixa no mundo serve igual, do mar ao alto dela', async () => {
  const x = EAST - 30;
  const quay: Ladder = { id: 'cais', foot: { x, y: -1.2, z: NORTH }, top: { x, y: 2.2, z: NORTH }, out: { x: 1, y: 0, z: 0 }, landing: { x: x - 0.6, y: 1.4, z: NORTH } };
  // O cais é um aterro de seis metros, atrás da escada.
  const porter = new Porter(onBeach(), null, [quay], landOf((px) => (px < x && px > x - 6 ? 1.4 : beachAt(px))));
  await shipIt(porter, quay, WORLD);
  expect(porter.body).toMatchObject({ frame: WORLD.id, grounded: true });
  await porter.press('interactAlt');
  expect(porter.held).toBeNull();
});
