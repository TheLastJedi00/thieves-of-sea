import { Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { EMPTY_CHART, handleChart } from '../controls/chart-table';
import { IDLE_OPERATOR } from '../controls/operator';
import { DRAG_LOOK_SPEED, lookFromDrag, NO_ACTIONS, NO_CHOICE, NO_MOVE } from '../input/actions';
import { MAP_HALF } from '../world/map';
import { FIRST_PERSON_FOV } from './first-person';
import { CHART_SIZE } from '../controls/chart';
import { READING_TIME, ReadingCamera } from './reading-camera';

const TABLE = new Vector3(0, 1.3, 5);
const EYE = new Vector3(0.3, 2.2, 4);
const FRAME = 1 / 60;

function setup(aspect = 16 / 9) {
  const camera = new PerspectiveCamera(FIRST_PERSON_FOV, aspect, 0.1, 1000);
  const ship = new Object3D();
  const reader = new ReadingCamera(camera);
  /** Cada quadro parte dos olhos do jogador, como no jogo. */
  const frame = (reading: boolean, seconds = 0) => {
    for (let t = 0; t <= seconds + 1e-9; t += FRAME) {
      ship.updateMatrixWorld(true);
      camera.position.copy(ship.localToWorld(EYE.clone()));
      camera.quaternion.copy(ship.quaternion);
      reader.update(FRAME, reading, ship, TABLE);
    }
    camera.updateMatrixWorld(true);
  };
  /** Ponto do mapa na tela, de -1 a 1: `east` e `north` de -1 a 1 da beira. */
  const onScreen = (east: number, north: number) =>
    ship.localToWorld(new Vector3(TABLE.x - (east * CHART_SIZE.x) / 2, TABLE.y, TABLE.z + (north * CHART_SIZE.z) / 2)).project(camera);
  return { camera, ship, reader, frame, onScreen };
}

describe('câmera de leitura', () => {
  it.each([['1280 × 720', 16 / 9], ['390 × 844', 390 / 844], ['844 × 390', 844 / 390], ['quadrada', 1]])('%s: o mapa inteiro cabe na tela e a enche, com o norte no alto', (_name, aspect) => {
    const { frame, onScreen } = setup(aspect);
    frame(true, READING_TIME);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([east, north]) => onScreen(east, north));
    for (const { x, y } of corners) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(1);
    expect(Math.max(...corners.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)]))).toBeGreaterThan(0.9);
    expect(onScreen(0, 0).x).toBeCloseTo(0);
    expect(onScreen(0, 0).y).toBeCloseTo(0);
    expect(onScreen(0, 1).y).toBeGreaterThan(0.2);
    expect(onScreen(1, 0).x).toBeGreaterThan(0.2);
  });

  it('entra e sai em 0,4 s, sem salto, e devolve os olhos e o campo de visão', () => {
    const { camera, reader, frame } = setup();
    let last = EYE.clone();
    const travel = (reading: boolean) => {
      for (let i = 0; i < Math.round(READING_TIME / FRAME); i++) {
        frame(reading);
        expect(camera.position.distanceTo(last)).toBeLessThan(0.15);
        last = camera.position.clone();
      }
    };
    expect(READING_TIME).toBe(0.4);
    travel(true);
    expect(reader.amount).toBeCloseTo(1);
    travel(false);
    expect(reader.amount).toBeCloseTo(0);
    expect(camera.position.distanceTo(EYE)).toBeLessThan(1e-6);
    expect(camera.fov).toBeCloseTo(FIRST_PERSON_FOV);
  });

  it.each([[16 / 9, 720], [390 / 844, 844]])('arrastar leva o mapa junto com o dedo (tela %f)', (aspect, height) => {
    const { reader, frame, onScreen } = setup(aspect);
    frame(true, READING_TIME);
    const place = { x: 0, z: 0, heading: 0 };
    const operator = { ...IDLE_OPERATOR, reading: true };
    const chart = { ...EMPTY_CHART, view: { ...place, zoom: 1 as const } };
    const hands = { actions: NO_ACTIONS, move: NO_MOVE, choice: NO_CHOICE, people: 1, look: reader.drag(lookFromDrag(0, 20, DRAG_LOOK_SPEED), height) };
    const { z } = handleChart(chart, operator, operator, hands, place, 0).chart.view!;
    // O ponto que estava na mira, 20 pixels de tela abaixo dela.
    const north = z / MAP_HALF;
    expect((-onScreen(0, north).y * height) / 2).toBeCloseTo(20, 0);
  });

  it('acompanha o navio e o balanço dele', () => {
    const { ship, frame, onScreen } = setup();
    ship.position.set(4000, 1.5, -3000);
    ship.quaternion.setFromAxisAngle(new Vector3(1, 0, 1).normalize(), 0.2).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 2));
    frame(true, READING_TIME);
    expect(onScreen(0, 0).length()).toBeLessThan(1.01);
    expect(Math.abs(onScreen(0, 1).x)).toBeLessThan(1e-3);
    expect(onScreen(0, 1).y).toBeGreaterThan(0.2);
  });

  it('fora da mesa, não mexe na câmera', () => {
    const { camera, frame } = setup();
    camera.fov = 50;
    frame(false);
    expect(camera.fov).toBe(50);
    expect(camera.position).toEqual(EYE);
  });
});
