import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { FUSE_TIME, LOAD_TIME } from '../combat/cannon';
import { flightAt, launchFrom, MAX_FLIGHT, MUZZLE_SPEED, type Impact } from '../combat/flight';
import { freshItem, type Item } from '../items/items';
import { Fleet as Net, OPEN, type Sailor } from '../net/test-fleet';
import type { SessionEvent } from '../net/session';
import { Spray } from '../ocean/spray';
import { damageFrom, type DamageCause, type Victim } from '../player/damage';
import { createVitals, FULL_HEALTH, healthAt, hurt, hurtByShot, type Vitals } from '../player/vitals';
import { LIVE_SEA } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import { muzzleOf } from '../ships/cannon-geometry';
import { Battle } from './battle';
import { Company } from './company';
import { Fleet } from './fleet';
import { createVessel, fighting, floatVessel, type Vessel } from './vessel';

vi.mock('./crew-hud', () => ({ CrewHud: class { announce = vi.fn(); } }));

const noon = (t: number) => atmosphereAt(shownDay(steadyHour('noon'), t), { coast: 1, open: 0, storm: 0 }, 0, 0);

/** A tela de um jogador, sem WebGL, com o combate que ela mostra. */
class Screen {
  readonly fleet = new Fleet(() => LIVE_SEA);
  readonly camera = new PerspectiveCamera();
  readonly battle: Battle;
  readonly company: Company;
  readonly impacts = new Map<string, Impact>();
  /** O que assustaria um vendedor. */
  readonly bangs: { t: number; x: number }[] = [];

  /** `every`: um quadro a cada tantos passos da rede. */
  constructor(readonly sailor: Sailor, readonly every: number) {
    const { slot, ship, posts: manned, controls, voyage, gear, chart } = sailor.shipOf();
    const config = SHIPS.find(({ id }) => id === ship)!;
    this.fleet.own = createVessel(buildShip(config), config, slot, false, { controls, voyage, gear, chart, manned }, () => LIVE_SEA);
    const scene = new Scene();
    this.battle = new Battle(scene, new Spray(sailor.t), sailor.t);
    this.battle.onBang = ({ x }, t) => this.bangs.push({ t, x });
    this.company = new Company(this.fleet, this.battle, scene, () => LIVE_SEA, () => {});
    sailor.session.onEvent((event) => this.hear(event));
    const { projectiles } = this.battle;
    const advance = projectiles.advance.bind(projectiles);
    projectiles.advance = (t, world) => {
      const landings = advance(t, world);
      for (const { shot, impact } of landings) this.impacts.set(shot.id, impact);
      return landings;
    };
  }

  get own(): Vessel {
    return this.fleet.own!;
  }

  private hear(event: SessionEvent): void {
    const { session } = this.sailor;
    if (event.kind === 'died') this.company.mourn(event, session, this.sailor.t);
    if (event.kind !== 'shot') return;
    if (event.seat === session.seat) this.battle.shoot(fighting(this.own), event.id, event.shot, event.shot.by ?? event.seat);
    else this.company.hear(event, session.mates);
  }

  frame(): void {
    const { sailor: { session, t }, fleet, battle, company, camera } = this;
    fleet.sync(session.ships);
    floatVessel(this.own, t);
    fleet.float(t);
    camera.position.copy(this.own.object.position).add(new Vector3(0, 6, 0));
    battle.update(t, camera, noon(t), fighting(this.own), fleet.ships.map(fighting), fleet.worldOf, null);
    company.update({ mates: session.mates, shaded: null, ladders: [], eye: camera.position, atmosphere: noon(t), t, dt: 0.02 * this.every });
  }

  /** Arremessa do meio do próprio navio, para o alto e para `x`. */
  throw(item: Item, x = 6): string {
    const { session, t } = this.sailor;
    const { x: px, y: py, z: pz } = this.own.object.position;
    const { id, shot } = session.throwItem({ t, position: { x: px, y: py + 6, z: pz }, velocity: { x, y: 5, z: 0 }, item, explodesAt: null, from: this.own.slot, thrown: true });
    this.battle.toss(id, shot, { crew: this.own.frame.id, by: session.seat }, fighting(this.own), null);
    return id;
  }
}

describe('o mesmo combate em três telas', () => {
  let net: Net;
  let screens: Screen[];
  const play = async (ms: number): Promise<void> => {
    for (let i = 0; i < ms / 20; i++) {
      for (const screen of screens) if (i % screen.every === 0) screen.frame();
      await net.run(20, 20);
    }
  };
  beforeAll(async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    // Uma rede boa, uma ruim e uma péssima, cada uma com a sua taxa de quadros.
    net = await new Net([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'brigantine', crew: 1, place: { ...OPEN, x: OPEN.x + 70 } }]).open((seat) => [{ delay: 20 }, { delay: 150, jitter: 50, holdRate: 0.05, holdTime: 1000 }, { delay: 300 }][seat] ?? {});
    await net.run(3000);
    screens = net.sailors.map((sailor, i) => new Screen(sailor, [1, 3, 5][i]));
    await play(1000);
  }, 60_000);
  afterAll(() => vi.unstubAllGlobals());

  const agree = (id: string): Impact => {
    const [first, ...rest] = screens.map(({ impacts }) => impacts.get(id));
    expect(first, id).toBeDefined();
    for (const impact of rest) {
      expect({ kind: impact?.kind, ship: impact?.ship, explodes: impact?.explodes }).toEqual({ kind: first!.kind, ship: first!.ship, explodes: first!.explodes });
      expect(impact!.t).toBeCloseTo(first!.t, 2);
      for (const key of ['x', 'y', 'z'] as const) expect(Math.abs(impact!.position[key] - first!.position[key]), `${key} de ${id}`).toBeLessThan(0.1);
    }
    return first!;
  };

  it('o tiro de canhão tem um só impacto, e um só autor: quem estava no canhão, e não quem publicou', async () => {
    const [, gunner] = net.sailors;
    // Os canhões ímpares da Chalupa olham para um bordo, e o Bergantim está a estibordo.
    const { guns } = screens[1].own.data;
    const gun = guns.findIndex(({ side }) => side > 0);
    expect(await net.wait(gunner.session.takePost(`gun${gun}` as 'gun0'))).toBe(true);
    await net.wait(gunner.session.order({ kind: 'load', gun, item: freshItem('ball') }));
    await play(LOAD_TIME * 1000 + 500);
    const heard = screens[2].sailor.seen('shot').length;
    await net.wait(gunner.session.order({ kind: 'light', gun }));
    await play(FUSE_TIME * 1000 + MAX_FLIGHT * 1000);
    const [shot] = screens[2].sailor.seen('shot').slice(heard);
    expect([shot.seat, shot.shot.by]).toEqual([0, 1]);
    const { kind, t, position } = agree(shot.id);
    expect(kind).toMatch(/hull|water/);
    // O disparo e o fim dele se ouvem nas três telas, nos mesmos instantes e lugares.
    for (const { bangs } of screens) {
      expect(bangs).toHaveLength(2);
      for (const [i, at] of [{ t: shot.shot.t, x: shot.shot.position.x }, { t, x: position.x }].entries()) {
        expect(bangs[i].t).toBeCloseTo(at.t, 2);
        expect(Math.abs(bangs[i].x - at.x)).toBeLessThan(0.1);
      }
    }
  }, 60_000);

  it('o arremesso também, e quem o fez é visto fazê-lo', async () => {
    const threw = vi.spyOn(screens[2].company.crew, 'threw');
    const id = screens[0].throw(freshItem('pork'), 12);
    await play(4000);
    agree(id);
    expect(threw).toHaveBeenCalledWith(0, expect.any(Number));
  });
  /** Põe alguém da tela `who` a `ahead` metros da boca de um canhão da tela 2, dispara, e devolve o que ele sofreu. */
  const under = async (who: number, ahead: number, place: Victim['place']): Promise<Vitals> => {
    const [, , gunner] = screens;
    const screen = screens[who];
    const { t, session } = gunner.sailor;
    const gun = 0;
    const { position, direction } = muzzleOf(gunner.own.data.guns[gun], gunner.own.data.parts.gunPose(gunner.own.gear.cannons[gun], t));
    const start = launchFrom((at) => gunner.own.frame.poseAt(at), position, direction, MUZZLE_SPEED, t);
    const at = flightAt({ ...start }, t + ahead / MUZZLE_SPEED);
    screen.battle.takeHarms();
    screen.battle.victim = { crew: screen.own.frame.id, feet: { ...at, y: at.y - 1 }, place };
    // Publicado como o responsável o faria.
    const { id, shot } = session.throwItem({ ...start, item: freshItem('ball'), explodesAt: null, from: gunner.own.slot, thrown: false });
    gunner.battle.shoot(fighting(gunner.own), id, shot, session.seat);
    let vitals = createVitals();
    for (let i = 0; i < 40; i++) {
      await play(100);
      for (const blow of screen.battle.takeHarms()) vitals = hurtByShot(vitals, blow);
    }
    screen.battle.victim = null;
    return vitals;
  };

  it('a bala de outra tripulação tira 70, uma vez, com rede boa ou ruim, no convés, na água e em terra', async () => {
    for (const [who, place] of [[0, { ship: 'ship-0', room: null }], [1, { ship: null, room: null }]] as const) {
      const vitals = await under(who, 12, place);
      expect(healthAt(vitals, screens[who].sailor.t), `tela ${who}`).toBe(FULL_HEALTH - 70);
      expect(vitals.shots).toHaveLength(1);
    }
  });

  it('a da própria tripulação não fere, e a bomba que estoura na mão fere a todos', async () => {
    expect(healthAt(await under(2, 12, { ship: 'ship-1', room: null }), screens[2].sailor.t)).toBe(FULL_HEALTH);
    const [holder, crewmate] = screens;
    const { t, session } = holder.sailor;
    const { x, y, z } = holder.own.object.position;
    crewmate.battle.takeHarms();
    crewmate.battle.victim = { crew: 'ship-0', feet: { x: x + 1, y: y + 4, z }, place: { ship: 'ship-0', room: null } };
    session.throwItem({ t, position: { x, y: y + 5, z }, velocity: { x: 0, y: 0, z: 0 }, item: { kind: 'bomb', litAt: null }, explodesAt: t, from: 0, thrown: true });
    await play(1500);
    const [blow] = crewmate.battle.takeHarms();
    expect([damageFrom(blow), blow.by]).toEqual([80, 0]);
    expect(crewmate.battle.projectiles.count).toBe(0);
  });
  it('cada morte se conta uma vez, com a causa e o autor, à tripulação de quem caiu e à de quem o derrubou', async () => {
    const told = async (seat: number, cause: DamageCause, by: number | null) => {
      const { sailor } = screens[seat];
      for (const { company } of screens) vi.mocked(company.hud.announce).mockClear();
      sailor.vitals = hurt(createVitals(), FULL_HEALTH, cause, sailor.t);
      sailor.killedBy = by;
      await play(1500);
      const lines = screens.map(({ company }) => vi.mocked(company.hud.announce).mock.calls.map(([text]) => text));
      // Os outros o veem caído, e de pé quando volta.
      const seen = () => screens[(seat + 1) % 3].sailor.session.mates.find((mate) => mate.seat === seat)!;
      expect([seen().place?.posture, seen().vitals?.death?.cause]).toEqual(['down', cause]);
      sailor.vitals = createVitals();
      sailor.killedBy = null;
      await play(1500);
      expect([seen().place?.posture, seen().vitals?.death]).toEqual(['walk', null]);
      return lines;
    };
    const [ana, , rui] = net.sailors.map(({ session, seat }) => screens[(seat + 1) % 3].sailor.session.mates.find((mate) => mate.seat === session.seat)!.nickname);
    expect(await told(0, 'ball', 2)).toEqual([[`Você foi derrubado por ${rui}`], [`${ana} foi derrubado por ${rui}`], [`${ana} foi derrubado por você`]]);
    expect(await told(0, 'fall', null)).toEqual([['Você caiu do alto'], [`${ana} caiu do alto`], []]);
    expect(await told(0, 'lava', null)).toEqual([['Você caiu na lava'], [`${ana} caiu na lava`], []]);
    expect(await told(2, 'drown', null)).toEqual([[], [], ['Você se afogou']]);
  }, 60_000);
  it('a bomba acesa na mão dos outros solta faíscas, e o pé na lava, fumaça, em qualquer taxa de quadros', () => {
    const point = { x: 0, y: 5, z: 0 };
    const count = (fps: number, show: (battle: Battle, t: number) => void): number => {
      const screen = screens[0];
      const { t } = screen.sailor;
      const battle = new Battle(new Scene(), new Spray(t), t);
      const emit = vi.spyOn(battle.effects, 'emit');
      for (let i = 1; i <= fps; i++) {
        battle.update(t + i / fps, screen.camera, noon(t), fighting(screen.own), [], screen.fleet.worldOf, null);
        show(battle, t + i / fps);
      }
      return emit.mock.calls.length;
    };
    for (const fps of [20, 60, 144]) {
      expect(Math.abs(count(fps, (battle, t) => battle.fizz(point, t, 0)) - 40), `${fps} por segundo`).toBeLessThanOrEqual(1);
      expect(Math.abs(count(fps, (battle, t) => battle.scorch(point, t)) - 16)).toBeLessThanOrEqual(1);
    }
  });
});
