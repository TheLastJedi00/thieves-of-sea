import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FULL_ARMS, GUNS } from '../combat/arms';
import { KIT_GRIP } from '../items/crew';
import { ARM_KINDS, type ArmKind } from '../items/items';
import { headingOf } from '../combat/arm-shot';
import type { ShotReport } from '../net/schema';
import { ArmsSounds } from './sounds/arms-sounds';
import type { SoundScene, Voice } from './sounds/scene';
import { Armory, type ArmoryPort } from './armory';
import { armMatrix } from './arm-view';
import { AT_REST } from '../combat/arm-motion';

const T = 30_000_000;
const OFF = { held: false, pressed: false, released: false };
const ON = { held: true, pressed: true, released: false };
const actions = (over: object = {}) => new Proxy(over, { get: (o, key) => (o as Record<string | symbol, unknown>)[key] ?? OFF }) as never;

/** Longe de ilhas, com a água em zero, num mundo sem navios. */
function bench(kind: ArmKind | null, auto = false) {
  const camera = new PerspectiveCamera(75, 1, 0.1, 6000);
  camera.position.set(4600, 3, 4600);
  const sent: ShotReport[] = [];
  const deckhand = {
    arms: null, fought: false, post: null, inHand: kind ? { kind } : null, grip: { ...KIT_GRIP, bag: { ...KIT_GRIP.bag, since: T - 9 } },
    session: { seat: 2, throwItem: (shot: ShotReport) => { sent.push(shot); return { id: `2-${sent.length}`, shot }; } },
  };
  const struck = vi.fn();
  const own = { frame: { id: 'ship-0' } };
  const battle = { victim: null, onBang: vi.fn(), effects: { emit: vi.fn() } };
  const player = { body: { running: false }, busy: false, deck: null, room: null, survival: { dead: false, struck } };
  const lowerAim = vi.fn();
  const port = { scene: new Scene(), camera, glass: { show: () => undefined }, battle, spray: { burst: vi.fn() }, player, deckhand, fleet: { own, ships: [], at: () => undefined }, waterAt: () => 0, people: () => [], lowerAim, auto };
  const armory = new Armory(port as unknown as ArmoryPort);
  let t = T;
  const frame = (over: object = {}, { free = true, pick = null as number | null, dt = 1 / 60 } = {}) => {
    t += dt;
    armory.update({ actions: actions(over), choice: { pick, step: 0 } as never, free, t, dt });
  };
  const wait = (s: number, over: object = {}) => { for (let i = 0; i < s * 60; i++) frame(over); };
  return { armory, battle, camera, deckhand, frame, lowerAim, player, port, sent, struck, wait, now: () => t };
}
const kinds = (armory: Armory) => armory.takeNoises().map(({ kind }) => kind);

describe('arsenal', () => {
  let b: ReturnType<typeof bench>;
  beforeEach(() => { b = bench('revolver'); });

  it('o revólver atira, gasta um tiro, faz fumaça e avisa a rede', () => {
    b.frame({ attack: ON });
    expect(b.sent).toHaveLength(1);
    expect(b.armory.loaded.revolver).toBe(GUNS.revolver.loads - 1);
    expect(b.battle.effects.emit).toHaveBeenCalled();
    expect(b.battle.onBang).toHaveBeenCalledOnce();
    expect(b.deckhand.fought).toBe(true);
    expect(kinds(b.armory)).toContain('shot');
  });

  it('a espada golpeia, soa e não gasta nada', () => {
    b = bench('sword');
    b.frame({ attack: ON });
    expect(kinds(b.armory)).toEqual(['swing']);
    expect(b.battle.onBang).not.toHaveBeenCalled();
    expect(b.armory.arms.guns).toEqual(FULL_ARMS.guns);
  });

  it('sem arma na mão, num posto ou com algo na frente, nada sai', () => {
    b.frame({ attack: ON }, { free: false });
    Object.assign(b.deckhand, { post: { station: 'helm' } });
    b.frame({ attack: ON });
    Object.assign(b.deckhand, { post: null, inHand: null });
    b.frame({ attack: ON });
    expect(b.sent).toHaveLength(0);
  });

  it('o rifle vazio estala; recarregado, atira outra vez', () => {
    b = bench('rifle');
    b.frame({ attack: ON });
    b.wait(1);
    b.armory.takeNoises();
    b.frame({ attack: ON });
    expect(kinds(b.armory)).toEqual(['reload', 'empty']);
    b.wait(GUNS.rifle.reload + 0.1);
    expect(kinds(b.armory).filter((kind) => kind === 'reload')).toHaveLength(1);
    b.frame({ attack: ON });
    expect(b.sent).toHaveLength(2);
  });

  it('no toque, a casa da arma recarrega', () => {
    b = bench('revolver', true);
    b.frame({ attack: ON });
    b.wait(1);
    b.frame({}, { pick: b.deckhand.grip.bag.at });
    expect(b.armory.arms.reload?.gun).toBe('revolver');
  });

  it('a caixa de munição do navio repõe a reserva', () => {
    b.deckhand.arms = { ...FULL_ARMS, guns: { ...FULL_ARMS.guns, rifle: { loaded: 0, spare: 0 } } } as never;
    Object.assign(b.player, { deck: b.port.fleet.own });
    Object.assign(b.deckhand.grip, { menu: { chest: 'ammo' } });
    b.frame();
    expect(b.armory.arms.guns.rifle.spare).toBe(FULL_ARMS.guns.rifle.spare);
  });

  it('pela luneta, o tiro vai exatamente ao centro; sem ela, desvia', () => {
    b = bench('rifle');
    b.wait(0.4, { aim: { held: true, pressed: false, released: false } });
    expect(b.armory.lens).not.toBeNull();
    b.frame({ aim: { held: true }, attack: ON });
    const { x, y, z } = headingOf(b.sent[0]);
    expect(Math.hypot(x, y, z + 1)).toBeLessThan(1e-6);
    b = bench('rifle');
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.9);
    b.frame({ attack: ON });
    random.mockRestore();
    expect(headingOf(b.sent[0]).z).toBeGreaterThan(-1);
  });

  it('correr, um posto ou a morte fecham a luneta', () => {
    b = bench('rifle');
    const aim = { aim: { held: true } };
    b.wait(0.4, aim);
    Object.assign(b.player.survival, { dead: true });
    b.frame(aim);
    expect(b.armory.lens).toBeNull();
    expect(b.camera.fov).toBe(75);
    expect(b.lowerAim).toHaveBeenCalled();
  });

  it('a bala de outra tripulação fere quem está na linha dela, uma vez só', () => {
    const at = b.camera.position;
    Object.assign(b.battle, { victim: { crew: 'ship-0', place: null, feet: { x: at.x, y: at.y - 1.7, z: at.z } } });
    b.frame();
    const mine = bench('rifle');
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    mine.camera.position.set(at.x, at.y, at.z + 20);
    mine.frame({ attack: ON });
    random.mockRestore();
    b.armory.hear({ kind: 'shot', id: '5-1', seat: 5, shot: { ...mine.sent[0], t: b.now() } } as never, 'ship-9');
    b.wait(0.5);
    expect(b.struck).toHaveBeenCalledOnce();
    expect(kinds(b.armory)).toContain('shot');
  });
});

describe('a arma na tela', () => {
  it('fica à frente dos olhos, dentro da tela, em pé e deitada', () => {
    for (const kind of ARM_KINDS) for (const aspect of [0.46, 1.78]) {
      const camera = new PerspectiveCamera(75, aspect, 0.1, 100);
      const grip = new Vector3().applyMatrix4(armMatrix(kind, AT_REST, aspect));
      expect(grip.z).toBeLessThan(-0.15);
      grip.project(camera);
      expect(Math.abs(grip.x), `${kind} ${aspect}`).toBeLessThan(1);
      expect(Math.abs(grip.y), `${kind} ${aspect}`).toBeLessThan(1);
      // As armas de fogo apontam para a frente.
      if (kind !== 'sword') expect(new Vector3(1, 0, 0).transformDirection(armMatrix(kind, AT_REST, aspect)).z).toBeLessThan(-0.95);
    }
  });
});

describe('sons das armas', () => {
  const heard = (noise: object) => {
    const out: string[] = [];
    new ArmsSounds().update({ arms: [{ position: { x: 0, y: 0, z: 0 }, t: T, ...noise }], t: T } as unknown as SoundScene, { at: (id: string) => out.push(id) } as unknown as Voice);
    return out;
  };
  it('cada ação tem o seu', () => {
    expect(heard({ kind: 'shot', arm: 'rifle' })).toEqual(['tiro-rifle']);
    expect(heard({ kind: 'shot', arm: 'revolver' })).toEqual(['tiro-revolver']);
    expect(heard({ kind: 'swing', arm: 'sword' })).toEqual(['espada-ar']);
    expect(heard({ kind: 'cut' })).toEqual(['espada-acerta']);
    expect(heard({ kind: 'empty' })).toEqual(['arma-vazia']);
    expect(heard({ kind: 'reload' })).toEqual(['recarga']);
  });
  it('o que chega tarde pela rede não soa', () => expect(heard({ kind: 'shot', arm: 'rifle', t: T - 2 })).toEqual([]));
});
