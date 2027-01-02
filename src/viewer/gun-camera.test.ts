import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { aim, aimOf, IDLE_CANNON, type Cannon } from '../combat/cannon';
import { NO_INPUT, NO_LOOK, type InputActions } from '../input/actions';
import type { CannonPlace } from '../ships/cannon-geometry';
import { FIRST_PERSON_FOV } from './first-person';
import { GUN_FOV, GUN_TIME, GunCamera, gunView, WATER_GAP, type Battery } from './gun-camera';

const PLACE: CannonPlace = { side: 1, hullX: 4.4, y: 1, z: 2, scale: 1 };
const EYE = new Vector3(2.4, 2.2, 2);
const TRAVERSE = 0.35;
const FRAME = 1 / 60;
const REST = { yaw: 0, pitch: 0, recoil: 0 };

function setup(style: 'deck' | 'port') {
  const camera = new PerspectiveCamera(FIRST_PERSON_FOV, 16 / 9, 0.1, 1000);
  const object = new Object3D();
  const cannons: Cannon[] = [IDLE_CANNON, IDLE_CANNON];
  const ship: Battery = {
    object, config: { cannons: { style } }, gear: { cannons },
    data: { guns: [PLACE, { ...PLACE, side: -1 }], traverse: TRAVERSE, parts: { gunPose: (cannon, t) => ({ ...aimOf(cannon, TRAVERSE, t), recoil: 0 }) } },
  };
  const marks = new Map<string, string>();
  const view = new GunCamera(camera, { setProperty: (name, value) => void marks.set(name, value) });
  let t = 100;
  /** Cada quadro parte dos olhos, como no jogo. */
  const frame = (gun: number | null, { input = NO_INPUT, water = -9 }: { input?: InputActions; water?: number } = {}): InputActions => {
    t += FRAME;
    const read = view.steer(input, ship, gun, t, FRAME);
    object.updateMatrixWorld(true);
    camera.position.copy(object.localToWorld(EYE.clone()));
    camera.quaternion.copy(object.quaternion);
    view.update(ship, gun, () => water, t, FRAME);
    if (gun !== null) cannons[gun] = aim(cannons[gun], TRAVERSE, Math.sign(read.move.x) as -1 | 0 | 1, Math.sign(read.move.y) as -1 | 0 | 1, t);
    return read;
  };
  const settle = (gun: number | null, options = {}) => {
    for (let i = 0; i <= GUN_TIME / FRAME; i++) frame(gun, options);
  };
  return { camera, object, view, frame, settle, aimed: (gun: number) => aimOf(cannons[gun], TRAVERSE, t), bore: () => marks.get('--bore') };
}

describe('câmera do canhão', () => {
  it.each(['deck', 'port'] as const)('%s: vai e volta em 0,35 s, sem salto, e devolve os olhos e o campo de visão', (style) => {
    const { camera, view, frame, bore } = setup(style);
    const target = gunView(PLACE, REST, style === 'port').position;
    let last = EYE.clone();
    const travel = (gun: number | null) => {
      for (let i = 0; i < Math.round(GUN_TIME / FRAME); i++) {
        frame(gun);
        expect(camera.position.distanceTo(last)).toBeLessThan(EYE.distanceTo(target) * 0.12);
        last = camera.position.clone();
      }
    };
    travel(0);
    expect(view.amount).toBeCloseTo(1);
    expect(camera.position.distanceTo(target)).toBeLessThan(1e-6);
    expect(camera.fov).toBeCloseTo(GUN_FOV);
    travel(null);
    expect(view.amount).toBeCloseTo(0);
    expect(camera.position.distanceTo(EYE)).toBeLessThan(1e-6);
    expect(camera.fov).toBeCloseTo(FIRST_PERSON_FOV);
    expect(parseFloat(bore()!)).toBeCloseTo(0);
  });

  it('só a câmera das portinholas vê o lado de fora, e só depois de passar o costado', () => {
    const port = setup('port');
    port.frame(0);
    expect(port.view.outside).toBe(false);
    port.settle(0);
    expect(port.view.outside).toBe(true);
    port.settle(null);
    expect(port.view.outside).toBe(false);
    const deck = setup('deck');
    deck.settle(0);
    expect(deck.view.outside).toBe(false);
  });

  it('a da portinhola nunca fica debaixo das ondas', () => {
    const { camera, settle } = setup('port');
    settle(0, { water: 2.5 });
    expect(camera.position.y).toBeCloseTo(2.5 + WATER_GAP);
  });

  it('acompanha o navio, o balanço dele e o bordo do canhão', () => {
    const { camera, object, settle } = setup('deck');
    object.position.set(4000, 1, -3000);
    object.rotation.set(0.1, 2, -0.2);
    settle(1);
    const { position } = gunView({ ...PLACE, side: -1 }, REST, false);
    expect(camera.position.distanceTo(object.localToWorld(position.clone()))).toBeLessThan(1e-3);
    expect(camera.getWorldDirection(new Vector3()).dot(new Vector3(-1, 0, 0).transformDirection(object.matrixWorld))).toBeGreaterThan(0.95);
  });

  it('trocar de navio devolve já os olhos', () => {
    const { camera, view, settle } = setup('port');
    settle(0);
    view.reset();
    expect([view.amount, view.outside, camera.fov]).toEqual([0, false, FIRST_PERSON_FOV]);
  });

  it('atrás do canhão, olhar para a direita o gira para a direita, e a cabeça fica parada', () => {
    const { frame, settle, aimed } = setup('deck');
    expect(frame(0, { input: { ...NO_INPUT, look: { yaw: -0.1, pitch: 0.05 } } }).look).toEqual(NO_LOOK);
    settle(0);
    settle(0);
    expect(aimed(0).yaw).toBeCloseTo(0.1, 1);
    expect(aimed(0).pitch).toBeCloseTo(0.05, 1);
    expect(frame(null, { input: { ...NO_INPUT, look: { yaw: 1, pitch: 0 } } }).look.yaw).toBe(1);
  });

  it('outro canhão não herda o rumo desejado do anterior', () => {
    const { frame, settle, aimed } = setup('deck');
    frame(0, { input: { ...NO_INPUT, look: { yaw: -1, pitch: 0 } } });
    settle(1);
    expect(aimed(1)).toEqual({ yaw: 0, pitch: 0 });
  });
});
