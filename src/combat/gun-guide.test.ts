import { describe, expect, it } from 'vitest';
import { Rng } from '../textures/pixel-art';
import { aim, aimOf, ELEVATION, IDLE_CANNON, type Cannon } from './cannon';
import { MAX_CHANGES, SLACK, startGuide, stepGuide, type Aim, type GuideInput } from './gun-guide';

const DEGREE = Math.PI / 180;
const TRAVERSE = 20 * DEGREE;
const STILL = { yaw: 0, pitch: 0 };

/** Um canhão guiado quadro a quadro, com as mudanças que foram à rede. */
function gunner(fps: number, start = 1000) {
  let cannon: Cannon = IDLE_CANNON;
  let t = start;
  let guide = startGuide(cannon, TRAVERSE, t);
  const sent: number[] = [];
  const frame = (turn: Aim = STILL, manual: GuideInput['manual'] = null, dt = 1 / fps) => {
    t += dt;
    guide = stepGuide(guide, cannon, TRAVERSE, { turn, manual, t, dt });
    const next = aim(cannon, TRAVERSE, guide.dirs.yaw, guide.dirs.pitch, t);
    if (next !== cannon) sent.push(t);
    cannon = next;
  };
  const wait = (seconds: number) => {
    for (let i = 0; i < seconds * fps; i++) frame();
  };
  return { frame, wait, sent, aimed: () => aimOf(cannon, TRAVERSE, t), want: () => guide.want };
}
const most = (sent: readonly number[]): number => Math.max(0, ...sent.map((t) => sent.filter((at) => at > t - 1 + 1e-6 && at <= t).length));

describe('olhar que guia o canhão', () => {
  it.each([30, 60, 120])('a %i quadros por segundo, chega ao rumo na velocidade de sempre e fica quieto', (fps) => {
    for (const [yaw, pitch] of [[12, 9], [-15, -4], [1, 0.8], [-0.7, 3], [19.5, 14.5]]) {
      const gun = gunner(fps);
      gun.frame({ yaw: yaw * DEGREE, pitch: pitch * DEGREE });
      gun.wait(Math.max(Math.abs(yaw), Math.abs(pitch)) / 15 + 0.1);
      expect(Math.abs(gun.aimed().yaw - yaw * DEGREE)).toBeLessThanOrEqual(SLACK);
      expect(Math.abs(gun.aimed().pitch - pitch * DEGREE)).toBeLessThanOrEqual(SLACK);
      const { length } = gun.sent;
      expect(length).toBeLessThanOrEqual(3);
      gun.wait(5);
      expect(gun.sent).toHaveLength(length);
    }
  });

  it('um tremor menor que a folga não move nada', () => {
    const gun = gunner(60);
    for (let i = 0; i < 300; i++) gun.frame({ yaw: (i % 2 ? 0.4 : -0.4) * DEGREE, pitch: 0 });
    expect(gun.sent).toEqual([]);
  });

  it('o rumo desejado para no limite da mira: voltar responde na hora', () => {
    const gun = gunner(60);
    gun.frame({ yaw: 3, pitch: 3 });
    expect(gun.want()).toEqual({ yaw: TRAVERSE, pitch: ELEVATION.max });
    gun.wait(2);
    expect(gun.aimed().yaw).toBeCloseTo(TRAVERSE, 9);
    expect(gun.aimed().pitch).toBeCloseTo(ELEVATION.max, 9);
    gun.frame({ yaw: -5 * DEGREE, pitch: 0 });
    gun.frame();
    expect(gun.aimed().yaw).toBeLessThan(TRAVERSE - 1e-4);
  });

  it.each([30, 120])('com o olhar sem parar, a %i quadros, são até 4 mudanças em qualquer segundo, e no fim ele chega', (fps) => {
    const rng = new Rng(7);
    const gun = gunner(fps);
    const drift = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 40 * fps; i++) {
      if (i % Math.round(fps / 5) === 0) Object.assign(drift, { yaw: (rng.next() - 0.5) * 60 * DEGREE, pitch: (rng.next() - 0.5) * 40 * DEGREE });
      gun.frame({ yaw: drift.yaw / fps, pitch: drift.pitch / fps });
    }
    expect(gun.sent.length).toBeGreaterThan(40);
    expect(most(gun.sent)).toBeLessThanOrEqual(MAX_CHANGES);
    gun.wait(4);
    expect(Math.abs(gun.aimed().yaw - gun.want().yaw)).toBeLessThanOrEqual(SLACK);
    expect(Math.abs(gun.aimed().pitch - gun.want().pitch)).toBeLessThanOrEqual(SLACK);
  });

  it('as teclas têm prioridade, e soltá-las deixa o canhão onde está', () => {
    const gun = gunner(60);
    gun.frame({ yaw: 15 * DEGREE, pitch: 0 });
    for (let i = 0; i < 60; i++) gun.frame({ yaw: 0.1, pitch: 0 }, { yaw: -1, pitch: 0 });
    gun.frame();
    const { yaw } = gun.aimed();
    expect(yaw).toBeLessThan(-13 * DEGREE);
    gun.wait(3);
    expect(gun.aimed().yaw).toBe(yaw);
  });

  it('um quadro travado no meio do giro não faz o canhão oscilar', () => {
    const gun = gunner(60);
    gun.frame({ yaw: 5 * DEGREE, pitch: 0 });
    gun.wait(0.2);
    gun.frame(STILL, null, 0.5);
    gun.wait(1.5);
    expect(Math.abs(gun.aimed().yaw - 5 * DEGREE)).toBeLessThanOrEqual(SLACK);
    const { length } = gun.sent;
    gun.wait(3);
    expect(gun.sent).toHaveLength(length);
  });
});
