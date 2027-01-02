import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { windAt } from '../../climate/climate';
import { LIVE_SEA } from '../../sea/sea-state';
import { dropAnchor, haulSail, steer } from '../../controls/ship-controls';
import { intact, patch, settle, type ShipDamage } from '../../damage/damage';
import { floodOf } from '../../damage/flood';
import { atRest } from '../../controls/work';
import { FUSE_TIME } from '../../combat/cannon';
import type { Ammo, Item } from '../../items/items';
import { EMPTY_GRIP } from '../../items/crew';
import { floorOf, hullOf } from '../../ships/damage-model';
import { buildShip, SHIPS } from '../../ships';
import type { ShipUserData } from '../../ships/build-ship';
import { ISLANDS } from '../../world/islands';
import { createVessel, floatVessel, freshState, type Vessel } from '../vessel';
import { BattleSounds } from './battle-sounds';
import { DamageSounds } from './damage-sounds';
import { HandSounds } from './hand-sounds';
import { HelmSounds } from './helm-sounds';
import { HullSounds } from './hull-sounds';
import { IslandSounds } from './island-sounds';
import { RigSounds } from './rig-sounds';
import type { SoundPart, SoundScene, Voice } from './scene';

const T = 31_400_000;
const [config] = SHIPS;
const hull = hullOf(config);
const object = buildShip(config);
const data = object.userData as ShipUserData;

/** Uma Chalupa de verdade, parada em alto-mar. */
function sloop(): Vessel {
  const ship = createVessel(object, config, 0, false, freshState(config, { lamps: data.parts.lamps.spots, guns: data.guns }, { x: 1500, z: 300, heading: 0 }, T), () => LIVE_SEA);
  floatVessel(ship, T);
  return ship;
}
interface Sound {
  readonly id: string;
  readonly t: number;
  readonly at?: { x: number; y: number; z: number };
}

/** Passa `seconds` de jogo pelo assunto. `act` mexe no jogo antes de cada quadro. */
class Stage {
  t = T;
  readonly shots: Sound[] = [];
  /** Sons contínuos do último quadro, e a força deles. */
  loops = new Map<string, readonly [x: number, y: number]>();
  scene: Record<string, unknown>;
  constructor(readonly part: SoundPart, readonly ship = sloop()) {
    const { x, y, z } = ship.object.position;
    this.scene = {
      eye: { x, y: y + 3, z }, ships: [ship], own: ship, deck: ship, room: null, feet: { x: 0, y: 1, z: 0 }, body: { frame: ship.frame.id, mode: 'walk' }, mix: { coast: 0, open: 1, storm: 0 }, depth: null,
      atmosphere: { night: 0, rain: 0 }, storms: [], enclosure: 0, grip: EMPTY_GRIP, hand: null, carrying: false, reading: false, gold: null, mates: [], people: [], asleep: 'clock', beaconLit: null,
      battle: { onBoom: null, landings: [], projectiles: { count: 0, at: () => [] } },
    };
  }
  run(seconds: number, dt = 1 / 30): this {
    const add = (id: string, at?: Sound['at']) => void this.shots.push({ id, t: this.t, at });
    const voice = {
      at: add, here: (id: string) => add(id), aboard: (id: string, _: Vessel, at: Sound['at']) => add(id, at), echo: (amount: number) => void this.loops.set('eco', [amount, 0]),
      keep: (key: string, _: string, x: number, y: number) => void this.loops.set(key, [x, y]), around: (id: string, x: number, y: number) => void this.loops.set(id, [x, y]),
    } as unknown as Voice;
    for (const end = this.t + seconds; this.t < end - 1e-6; this.t += dt) {
      this.loops = new Map();
      this.part.update({ ...this.scene, t: this.t } as unknown as SoundScene, voice);
    }
    return this;
  }
  times = (id: string): number => this.shots.filter((it) => it.id === id).length;
  when = (id: string): number => this.shots.find((it) => it.id === id)!.t;
}
const damaged = (ship: Vessel, change: Partial<ShipDamage>, t: number): void => {
  ship.flood = floodOf({ ...(ship.flood?.damage ?? intact(hull, t)), ...change }, hull, floorOf(config), ship.flood);
};

describe('velas, lampiões e portas', () => {
  it('a vela soa ao abrir, a corda range enquanto se puxa e trava no fim', () => {
    const stage = new Stage(new RigSounds()).run(0.2);
    expect(stage.shots).toEqual([]);
    stage.ship.controls = haulSail(stage.ship.controls, config.handling, 0, 1, 1, stage.t);
    stage.run(20);
    expect([stage.times('vela-abre'), stage.times('vela-recolhe')]).toEqual([1, 0]);
    expect(stage.times('corda-rangido')).toBeGreaterThan(2);
    expect(stage.times('corda-trava')).toBeGreaterThan(0);
    const creaks = stage.times('corda-rangido');
    stage.run(3);
    expect(stage.times('corda-rangido')).toBe(creaks);
    stage.ship.controls = haulSail(stage.ship.controls, config.handling, 0, -1, 1, stage.t);
    expect(stage.run(1).times('vela-recolhe')).toBe(1);
  });

  it('cada lampião soa no lugar dele, uma vez', () => {
    const stage = new Stage(new RigSounds()).run(0.2);
    const { controls } = stage.ship;
    stage.ship.controls = { ...controls, lamps: controls.lamps.map((lit, i) => (i === 1 ? false : lit)) };
    stage.run(1);
    expect(stage.shots.map(({ id, at }) => [id, at])).toEqual([['lampiao-apaga', data.stations.find(({ kind, index }) => kind === 'lamp' && index === 1)!.position]]);
  });

  it('a vela solta tremula ao pé do mastro, sem nenhuma batida, e a recolhida se cala', () => {
    const stage = new Stage(new RigSounds());
    // Proa ao vento: o pano não enche.
    const { dirX, dirZ } = windAt(1500, 300, T);
    const { ship } = stage;
    const sails = (value: number) => (ship.controls = { ...ship.controls, sails: ship.controls.sails.map(() => atRest(value)) });
    ship.voyage = { ...ship.voyage, course: { ...ship.voyage.course, heading: Math.atan2(-dirX, dirZ) } };
    sails(1);
    const force = stage.run(0.3).loops.get('pano-ship-0-0')?.[0] ?? 0;
    expect(force).toBeGreaterThan(0.3);
    expect(force).toBeLessThanOrEqual(1);
    expect(stage.shots).toEqual([]);
    sails(0);
    expect(stage.run(0.3).loops.size).toBe(0);
  });

  it('a porta abre e fecha', () => {
    const ship = sloop();
    const swings = [0];
    const fake = { ...ship, data: { ...ship.data, parts: { doors: { get swings() { return [...swings]; }, sills: [new Vector3()] } } } } as unknown as Vessel;
    const stage = new Stage(new RigSounds(), fake).run(0.2);
    for (const swing of [0.5, 1, 1, 0.5, 0]) {
      swings[0] = swing;
      stage.run(0.1);
    }
    expect(stage.shots.map(({ id }) => id)).toEqual(['porta-abre', 'porta-fecha']);
  });
});

describe('timão, âncora e casco', () => {
  it('a roda marca os punhos e o meio', () => {
    const stage = new Stage(new HelmSounds()).run(0.1);
    stage.ship.controls = steer(stage.ship.controls, 1, stage.t);
    expect(stage.run(6).times('timao-malagueta')).toBeGreaterThan(4);
    stage.ship.controls = steer(stage.ship.controls, -1, stage.t);
    expect(stage.run(12).times('timao-centro')).toBe(1);
  });

  it('a água corre no casco de todo navio perto, e de nenhum longe', () => {
    const stage = new Stage(new HullSounds()).run(0.2);
    expect(stage.loops.get('marcha-ship-0')).toEqual([0, 0]);
    expect(stage.run(60).times('casco-range')).toBeGreaterThan(3);
    stage.scene.eye = { x: 0, y: 2, z: 0 };
    expect(stage.run(0.2).loops.size).toBe(0);
  });

  it('a âncora entra na água uma vez', () => {
    const stage = new Stage(new HullSounds());
    stage.ship.controls = { ...stage.ship.controls, anchor: atRest(0) };
    stage.run(0.2);
    stage.ship.controls = dropAnchor(stage.ship.controls, stage.t);
    expect(stage.run(10).times('mergulho')).toBe(1);
  });
});

describe('dano', () => {
  const hole = (slot: number): ShipDamage['holes'][number] => ({ slot, source: 'ball', mend: atRest(0) });

  it('o furo quebra uma vez, a água entra até o remendo', () => {
    const stage = new Stage(new DamageSounds()).run(0.2);
    damaged(stage.ship, { holes: [hole(0)] }, stage.t);
    stage.run(1);
    expect(stage.shots.map(({ id, at }) => [id, at])).toEqual([['casco-quebra', hull.slots[0].position]]);
    expect(stage.loops.has('furo-ship-0-0')).toBe(true);
    const { flood } = stage.ship;
    stage.ship.flood = floodOf(patch(settle(flood!.damage, hull, stage.t), hull, 0, stage.t), hull, floorOf(config), flood);
    expect(stage.run(0.2).loops.has('furo-ship-0-0')).toBe(false);
  });

  it('quem chega depois não ouve o furo se abrir, mas ouve a água', () => {
    const stage = new Stage(new DamageSounds());
    damaged(stage.ship, { holes: [hole(0)] }, stage.t);
    expect(stage.run(1).shots).toEqual([]);
    expect(stage.loops.has('furo-ship-0-0')).toBe(true);
  });

  it('o mastro estala, cai 0,6 s depois e bate aos 2,6 s', () => {
    const stage = new Stage(new DamageSounds()).run(0.2);
    const at = stage.t + 0.05;
    damaged(stage.ship, { masts: intact(hull, T).masts.map((mast) => ({ ...mast, hits: 2, fell: { at, side: 1 } })) }, stage.t);
    stage.run(4);
    expect(stage.shots.map(({ id }) => id)).toEqual(['mastro-estala', 'mastro-cai', 'mastro-baque']);
    expect(stage.when('mastro-cai') - at).toBeCloseTo(0.6, 1);
    expect(stage.when('mastro-baque') - at).toBeCloseTo(2.6, 1);
  });

  it('afundando, o navio geme e a água já não jorra', () => {
    const stage = new Stage(new DamageSounds());
    damaged(stage.ship, { holes: [hole(0)], water: { amount: hull.capacity, since: T } }, T);
    stage.run(13);
    expect(stage.times('naufragio-gemido')).toBe(3);
    expect(stage.loops.has('furo-ship-0-0')).toBe(false);
  });
});

describe('combate', () => {
  type Boom = (kind: 'shot' | 'explosion', position: object, t: number) => void;
  const near = (stage: Stage, away: number) => ({ ...(stage.scene.eye as object), x: (stage.scene.eye as { x: number }).x + away });
  const boom = (stage: Stage, kind: 'shot' | 'explosion', away: number, late = 0) => (stage.scene.battle as { onBoom: Boom }).onBoom(kind, near(stage, away), stage.t - late);

  it('o tiro soa no quadro em que sai; de longe, com o outro som; velho, não soa', () => {
    const stage = new Stage(new BattleSounds()).run(0.1);
    boom(stage, 'shot', 3);
    expect(stage.run(0.03).shots.map(({ id }) => id)).toEqual(['canhao']);
    boom(stage, 'explosion', 900);
    boom(stage, 'shot', 3, 5);
    expect(stage.run(0.5).shots.map(({ id }) => id)).toEqual(['canhao', 'explosao-longe']);
  });

  it('cada impacto tem o seu som, conforme onde bate', () => {
    const stage = new Stage(new BattleSounds()).run(0.1);
    const end = (kind: string, soil: string | null = null) => ({ thrown: false, impact: { kind, soil, position: near(stage, 20) } });
    (stage.scene.battle as { landings: unknown }).landings = [end('hull'), end('water'), end('ground', 'basalt'), end('ground', 'sand'), end('air')];
    expect(stage.run(0.03).shots.map(({ id }) => id)).toEqual(['impacto-madeira', 'impacto-agua', 'impacto-pedra', 'impacto-areia']);
  });

  it('a bala que passa perto assobia uma vez, e a do próprio cano, ao sair, não', () => {
    const stage = new Stage(new BattleSounds());
    const fly = (away: number, age: number) => ((stage.scene.battle as { projectiles: unknown }).projectiles = { count: 1, at: () => [{ position: near(stage, away), age, shot: { id: 'a-1' } }] });
    fly(3, 0.1);
    expect(stage.run(0.1).shots).toEqual([]);
    fly(5, 1);
    expect(stage.run(0.3).times('bala-passa')).toBe(1);
  });

  it('recarga, pavio, e o pavio se cala no tiro', () => {
    const stage = new Stage(new BattleSounds()).run(0.1);
    const load = { ammo: { kind: 'ball', litAt: null } as unknown as Ammo, since: stage.t };
    const set = (change: object) => (stage.ship.gear = { ...stage.ship.gear, cannons: stage.ship.gear.cannons.map((it, i) => (i === 0 ? { ...it, ...change } : it)) });
    set({ load });
    expect(stage.run(1).times('recarga')).toBe(1);
    expect(stage.loops.size).toBe(0);
    set({ fuseAt: stage.t });
    expect([...stage.run(FUSE_TIME - 0.1).loops.keys()]).toEqual(['pavio-ship-0-0']);
    expect(stage.run(0.5).loops.size).toBe(0);
  });

  it('a carne chia no fogão, e cala quando a água o apaga', () => {
    const stage = new Stage(new HandSounds());
    stage.ship.gear = { ...stage.ship.gear, stove: { meat: { kind: 'pork', cooked: 0 } as unknown as Item & { cooked: number }, since: T } as unknown as Vessel['gear']['stove'] };
    expect(stage.run(0.2).loops.has('fogao-ship-0')).toBe(true);
    damaged(stage.ship, { water: { amount: hull.capacity * 0.9, since: T } }, T);
    expect(stage.run(0.2).loops.has('fogao-ship-0')).toBe(false);
  });
});

describe('ilhas', () => {
  const ashore = (id: string): Stage => {
    const stage = new Stage(new IslandSounds());
    const { x, z } = ISLANDS.find((it) => it.id === id)!;
    Object.assign(stage.scene, { deck: null, eye: { x, y: 8, z }, feet: { x, y: 6, z }, body: { frame: 'world', mode: 'walk', x, y: 6, z } });
    return stage;
  };

  it('ouvem-se os animais da ilha', () => expect(ashore('papagaio-rei').run(60, 0.1).shots.length).toBeGreaterThan(3));

  it('o sino toca na troca de período: uma vez a cada 6 min', () => expect(ashore('porto-do-meio').run(720, 0.25).times('sino-posto')).toBe(2));

  it('o vulcão ronca de perto, e a gruta tem eco e gotas', () => {
    const stage = ashore('monte-trovao').run(1);
    expect(stage.loops.has('vulcao-monte-trovao')).toBe(true);
    expect(stage.loops.get('eco')).toEqual([0, 0]);
    stage.scene.enclosure = 0.9;
    stage.run(30);
    expect(stage.loops.get('eco')).toEqual([0.5, 0]);
    expect(stage.times('gota')).toBeGreaterThan(8);
  });

  it('o farol só soa quando se acende agora', () => {
    const stage = ashore('porto-do-meio').run(0.1);
    stage.scene.beaconLit = T - 200;
    expect(stage.run(0.1).times('farol-acende')).toBe(0);
    stage.scene.beaconLit = null;
    stage.run(0.1);
    stage.scene.beaconLit = stage.t;
    expect(stage.run(1).times('farol-acende')).toBe(1);
  });
});
