import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { Crew } from '../crew/crew';
import { NO_INPUT, NO_LOOK, NO_MOTION, type InputActions } from '../input/actions';
import { Fleet as Net, OPEN, type Sailor } from '../net/test-fleet';
import { LIVE_SEA } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { SHIPS, buildShip } from '../ships';
import { WorldFixtures } from '../world/fixtures';
import { toWorld } from '../combat/flight';
import { Fleet } from './fleet';
import { Strangers } from './strangers';
import { Seafarer } from './seafarer';
import { createVessel, floatVessel, placeOf, type Vessel } from './vessel';

/** O que a tela de um jogador faz com a sessão dele, sem WebGL: a frota, os outros e o próprio corpo. */
class Screen {
  readonly fleet = new Fleet(() => LIVE_SEA);
  readonly crew = new Crew();
  readonly player = new Seafarer(new PerspectiveCamera(), new WorldFixtures([]));
  private last: number;

  constructor(readonly sailor: Sailor) {
    const { slot, ship, posts: manned, controls, voyage, gear, chart } = sailor.shipOf();
    const config = SHIPS.find(({ id }) => id === ship)!;
    this.fleet.own = createVessel(buildShip(config), config, slot, false, { controls, voyage, gear, chart, manned }, () => LIVE_SEA);
    this.fleet.strangers = new Strangers(new Scene(), () => LIVE_SEA);
    this.last = sailor.t;
    const { x, y, z } = this.own.data.ladders[0].landing;
    this.sync();
    this.player.place({ ...this.player.body, ...sailor.body, x, y, z }, this.fleet.ships, sailor.t);
  }

  get own(): Vessel {
    return this.fleet.own!;
  }

  sync(): void {
    const { fleet, sailor } = this;
    fleet.sync(sailor.session.ships);
    floatVessel(this.own, sailor.t);
    fleet.float(sailor.t);
  }

  frame(input: Partial<InputActions> = {}): void {
    const { sailor, player, fleet } = this;
    this.sync();
    const [t, dt] = [sailor.t, sailor.t - this.last];
    this.last = t;
    player.update({ t, dt, read: { ...NO_INPUT, ...input }, look: NO_LOOK, post: null, burden: 'free', own: this.own, decks: fleet.ships, fought: false, waterAt: (x, z, at) => waterHeight(LIVE_SEA, x, z, at) });
    sailor.body = player.body;
    sailor.ship = fleet.ships.find((ship) => ship === player.deck)?.slot ?? null;
    this.crew.update({ mates: sailor.session.mates, shipAt: (slot) => fleet.at(slot), shaded: null, ladders: [], eye: player.view.eye!, atmosphere: noon(t), t, dt });
  }

  /** Os pés de outro jogador como se desenham, no mundo. */
  seen(seat: number): Vector3 | null {
    return this.crew.people.find(({ mate }) => mate.seat === seat)?.feet.clone() ?? null;
  }
}
const noon = (t: number) => atmosphereAt(shownDay(steadyHour('noon'), t), { coast: 1, open: 0, storm: 0 }, 0, 0);
const STEP = 1000 / 60;

describe('a mesma viagem em duas telas', () => {
  let net: Net;
  let screens: Screen[];
  beforeAll(async () => {
    net = await new Net([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'brigantine', crew: 1, place: { ...OPEN, x: OPEN.x + 80 } }]).open(() => ({ delay: 80 }));
    await net.run(2000);
    screens = net.sailors.map((sailor) => new Screen(sailor));
  }, 60_000);

  it('todos veem os dois navios no mesmo lugar, na mesma água', async () => {
    net.sailors[0].session.work({ post: 'sail', index: 0, dir: 1 });
    await net.run(6000);
    screens.forEach((screen) => screen.sync());
    const { t } = net.sailors[0];
    for (const slot of [0, 1] as const) {
      const [first, ...rest] = screens.map(({ fleet }) => fleet.at(slot)!.frame.poseAt(t));
      for (const pose of rest) for (const key of ['x', 'y', 'z', 'heading', 'pitch', 'roll'] as const) expect(pose[key], `${key} do navio ${slot}`).toBeCloseTo(first[key], 1);
    }
    expect(Math.hypot(placeOf(screens[2].fleet.at(0)!, t).x - OPEN.x, placeOf(screens[2].fleet.at(0)!, t).z - OPEN.z)).toBeGreaterThan(3);
    net.sailors[0].session.work(null);
  });

  it('o navio de outra tripulação só oferece as escadas e apaga as luzes que ela apagar', async () => {
    const theirs = () => screens[0].fleet.at(1)!;
    expect(theirs().posts.foreign).toBe(true);
    expect(theirs().controls.lamps[0]).toBe(true);
    expect(await net.wait(net.sailors[2].session.order({ kind: 'lamp', lamp: 0 }))).toMatchObject({ done: true });
    await net.run(500);
    screens[0].sync();
    expect(theirs().controls.lamps[0]).toBe(false);
  });

  it('quem salta ao mar passa do navio à água sem salto, na tela dele e na dos outros', async () => {
    const [jumper, crewmate, stranger] = screens;
    const out = Math.sign(jumper.own.data.ladders[0].out.x);
    jumper.player.place({ ...jumper.player.body, yaw: (-out * Math.PI) / 2 }, jumper.fleet.ships, jumper.sailor.t);
    const paces = { own: 0, crewmate: 0, stranger: 0 };
    let before: { own: Vector3; crewmate: Vector3 | null; stranger: Vector3 | null } | null = null;
    const spaces = new Set<number | null | undefined>();
    for (let i = 0; i < 6 * 60; i++) {
      // A chegada à posição inicial, que o teste impôs, não conta.
      const goes = i > 90;
      jumper.frame(goes && i < 240 ? { move: { x: 0, y: 1 }, motion: { ...NO_MOTION, jump: i < 200 } } : {});
      crewmate.frame();
      stranger.frame();
      const own = new Vector3().copy(jumper.player.view.eye!);
      const now = { own, crewmate: crewmate.seen(0), stranger: stranger.seen(0) };
      if (goes) {
        spaces.add(crewmate.sailor.session.mates.find(({ seat }) => seat === 0)?.place?.ship);
        for (const key of ['own', 'crewmate', 'stranger'] as const) {
          expect(now[key], `${key} no quadro ${i}`).not.toBeNull();
          paces[key] = Math.max(paces[key], now[key]!.distanceTo(before![key]!));
        }
      }
      before = now;
      await net.run(STEP, STEP);
    }
    expect(jumper.player.deck).toBeNull();
    expect(jumper.player.body.mode).toMatch(/swim|dive/);
    expect([...spaces]).toEqual([0, null]);
    // A 60 quadros por segundo, 0,35 m por quadro são 21 m/s: nada passa disso nem na queda.
    for (const [who, pace] of Object.entries(paces)) expect(pace, who).toBeLessThan(0.35);
    // Parado, os outros o veem onde ele está.
    const feet = toWorld({ x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 }, jumper.player.body);
    for (const screen of [crewmate, stranger]) expect(screen.seen(0)!.distanceTo(new Vector3(feet.x, feet.y, feet.z))).toBeLessThan(0.6);
  }, 60_000);
});
