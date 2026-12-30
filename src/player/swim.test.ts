import { describe, expect, it } from 'vitest';
import { landSpaceOf } from '../world/land-space';
import { LANDMARK_ISLE } from '../world/sample-landmarks';
import { landWith } from '../world/land';
import { steadySea } from '../sea/sea-state';
import { waterHeight, type SeaStateId } from '../sea/waves';
import { stepBody, type BodyInput, type Contact, type Surroundings } from './body';
import { createBody, type Body } from './frames';
import { EYE_HEIGHT, STEP_TIME } from './player';
import { BUOYANCY, CARGO_SWIM_SPEED, DIVE_KEEL, DIVE_SPEED, EYE_AFLOAT, EYE_DIPPED, RISE_SPEED, SWIM_SPEED } from './water';

const STILL: BodyInput = { moveX: 0, moveY: 0 };
const FORWARD: BodyInput = { moveX: 0, moveY: 1 };
/** Mar parado e fundo plano a `depth` metros. */
const pool = (depth = 12): Surroundings => ({ land: landSpaceOf({ terrainAt: () => -depth, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) }), waterAt: () => 0 });
const afloat: Body = { ...createBody('world', 0, EYE_AFLOAT - EYE_HEIGHT, 0), mode: 'swim', grounded: false };
const under = (eye: number, pitch = 0): Body => ({ ...afloat, y: eye - EYE_HEIGHT, mode: 'dive', pitch });
const eye = (body: Body): number => body.y + EYE_HEIGHT;

function run(body: Body, input: BodyInput, around: Surroundings, seconds: number, visit?: (now: Body, before: Body, t: number) => void, from = 0): Body {
  for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
    const next = stepBody(body, input, around, from + i * STEP_TIME).body;
    visit?.(next, body, from + i * STEP_TIME);
    body = next;
  }
  return body;
}

describe('nado na superfície', () => {
  it('chega a 2,2 m/s em meio segundo e para em 0,8 s, em qualquer direção e com um item', () => {
    for (const input of [FORWARD, { moveX: 1, moveY: 1 }, { moveX: 0, moveY: -1 }, { ...FORWARD, burden: 'item' as const }]) {
      const speed = (b: Body) => Math.hypot(b.vx, b.vz);
      expect(speed(run(afloat, input, pool(), 0.25))).toBeCloseTo(SWIM_SPEED / 2, 1);
      const moving = run(afloat, input, pool(), 0.55);
      expect(speed(moving)).toBeCloseTo(SWIM_SPEED, 5);
      expect(speed(run(moving, STILL, pool(), 0.4))).toBeCloseTo(SWIM_SPEED / 2, 1);
      expect(speed(run(moving, STILL, pool(), 0.85))).toBe(0);
    }
  });

  it('o olhar para baixo não afunda quem está na superfície', () => {
    expect(eye(run({ ...afloat, pitch: -1.2 }, FORWARD, pool(), 2))).toBeCloseTo(EYE_AFLOAT);
  });

  it.each(['coast', 'open', 'storm'] as SeaStateId[])('no mar %s, os olhos seguem a onda e nunca ficam a menos de 0,12 m dela', (id) => {
    const sea = steadySea(id);
    const around: Surroundings = { ...pool(60), waterAt: (x, z, t) => waterHeight(sea, x, z, t) };
    const start = 31_400_000;
    const body = { ...afloat, x: 3000, z: 2000, y: waterHeight(sea, 3000, 2000, start) + EYE_AFLOAT - EYE_HEIGHT };
    run(body, { moveX: 0.4, moveY: 1 }, around, 30, (now, _, t) => {
      expect(eye(now) - waterHeight(sea, now.x, now.z, t)).toBeGreaterThan(0.12);
      expect(now.mode).toBe('swim');
    }, start);
  });

  it('empurrando uma carga, nada a 1,2 m/s e não mergulha', () => {
    const end = run(afloat, { ...FORWARD, dive: true, burden: 'cargo' }, pool(), 2);
    expect(-end.vz).toBeCloseTo(CARGO_SWIM_SPEED);
    expect(end.mode).toBe('swim');
    expect(run(under(-3), { ...STILL, burden: 'cargo' }, pool(), 2).mode).toBe('swim');
  });

  it('a água freia em cerca de 1 s quem entra depressa', () => {
    expect(-run({ ...afloat, vz: -10 }, FORWARD, pool(), 1).vz).toBeLessThan(SWIM_SPEED + 0.5);
  });
});

describe('mergulho', () => {
  it('leva 0,15 s até 0,3 m abaixo da superfície, e a volta também', () => {
    const down = run(afloat, { ...STILL, dive: true }, pool(), 0.15);
    expect(down.mode).toBe('dive');
    expect(eye(down)).toBeCloseTo(EYE_DIPPED, 1);
    const up = run(under(EYE_DIPPED - 0.01), { ...STILL, jump: true }, pool(), 0.4);
    expect(up.mode).toBe('swim');
    expect(eye(up)).toBeCloseTo(EYE_AFLOAT);
    let crossing = 0;
    run(under(-0.6), { ...STILL, jump: true }, pool(), 2, (now) => void (crossing += Math.abs(eye(now)) < 0.29 && eye(now) < EYE_AFLOAT - 0.01 ? 1 : 0));
    expect(crossing * STEP_TIME).toBeLessThan(0.17);
  });

  it('vai na direção do olhar a 1,8 m/s, com 1,2 m/s das teclas', () => {
    const level = run(under(-5), FORWARD, pool(), 1);
    expect([level.vx, level.vy, level.vz]).toEqual([expect.closeTo(0), expect.closeTo(BUOYANCY), expect.closeTo(-DIVE_SPEED)]);
    const steep = run(under(-3, -1), FORWARD, pool(20), 1);
    expect(steep.vy).toBeCloseTo(-DIVE_SPEED * Math.sin(1));
    expect(run(under(-3), { ...STILL, dive: true }, pool(), 1).vy).toBeCloseTo(-RISE_SPEED);
    expect(run(under(-8), { ...STILL, jump: true }, pool(), 1).vy).toBeCloseTo(RISE_SPEED);
    expect(run(under(-3), { ...FORWARD, dive: true }, pool(), 1).vy).toBeCloseTo(-RISE_SPEED);
  });

  it('sem entrada, sobe a 0,3 m/s até a superfície', () => {
    expect(run(under(-3), STILL, pool(), 1).vy).toBeCloseTo(BUOYANCY);
    expect(run(under(-1), STILL, pool(), 5)).toMatchObject({ mode: 'swim', y: expect.closeTo(EYE_AFLOAT - EYE_HEIGHT) });
  });

  it('quem não pediu para mergulhar volta à superfície também nadando; olhando para baixo ou com a tecla, não', () => {
    // Entrou na água de um convés, com o olhar no horizonte e a tecla de andar apertada.
    const surfaced = run(under(-2), FORWARD, pool(), 9);
    expect(surfaced.mode).toBe('swim');
    expect(eye(surfaced)).toBeCloseTo(EYE_AFLOAT);
    expect(run(under(-2, 0.1), FORWARD, pool(), 9).mode).toBe('swim');
    expect(eye(run(under(-2, -0.2), FORWARD, pool(), 9))).toBeLessThan(-4);
    expect(eye(run(under(-2), { ...FORWARD, dive: true }, pool(), 3))).toBeLessThan(-4);
  });

  it('não entra no fundo, e sobe com ele', () => {
    expect(eye(run(under(-3), { ...STILL, dive: true }, pool(6), 8))).toBeCloseTo(DIVE_KEEL - 6);
    const slope = landSpaceOf({ terrainAt: (_, z) => -8 - z * 0.4, slopeAt: () => Math.atan(0.4), soilAt: () => ({ kind: 'sand', heat: 0 }) });
    run(under(-7), { ...FORWARD, dive: true }, { ...pool(), land: slope }, 12, (now) => expect(eye(now)).toBeGreaterThan(-8 - now.z * 0.4 + DIVE_KEEL - 0.05));
  });

  it('nada em volta e por baixo das pedras de uma ilha sem entrar nelas nem ficar preso', () => {
    const land = landWith([LANDMARK_ISLE]);
    const space = landSpaceOf(land);
    let seed = 7;
    const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let body: Body = { ...afloat, x: LANDMARK_ISLE.x + 188, z: LANDMARK_ISLE.z };
    let travelled = 0;
    let input: BodyInput = FORWARD;
    for (let i = 0; i < 10_000; i++) {
      if (i % 60 === 0) {
        input = { moveX: next() - 0.5, moveY: 1, dive: next() < 0.4, jump: next() < 0.3 };
        const home = Math.atan2(body.x - LANDMARK_ISLE.x, body.z - LANDMARK_ISLE.z);
        body = { ...body, yaw: home + (next() - 0.5) * 5, pitch: next() * 2 - 1.2 };
      }
      const before = body;
      ({ body } = stepBody(body, input, { land: space, waterAt: () => 0 }, i * STEP_TIME));
      travelled += Math.hypot(body.x - before.x, body.z - before.z);
      if (eye(body) < land.terrainAt(body.x, body.z) + 0.3) throw new Error(`dentro da rocha no passo ${i}, ${JSON.stringify(body)}`);
    }
    expect(travelled).toBeGreaterThan(100);
  });
});

describe('queda na água', () => {
  const fall = (height: number, depth: number) => {
    const contacts: Contact[] = [];
    let body: Body = { ...createBody('world', 0, height, 0), mode: 'air', grounded: false, vz: -3 };
    let deepest = 0;
    for (let i = 1; i < 60 * 8; i++) {
      const step = stepBody(body, STILL, pool(depth), i * STEP_TIME);
      body = step.body;
      deepest = Math.min(deepest, eye(body));
      if (step.contact) contacts.push(step.contact);
    }
    return { body, contacts, deepest };
  };

  it('avisa um toque só, com a velocidade da queda e o fundo, e o corpo afunda e volta', () => {
    for (const height of [2, 5, 10]) {
      const { body, contacts, deepest } = fall(height, 20);
      expect(contacts).toEqual([{ kind: 'splash', t: expect.any(Number), speed: expect.any(Number), depth: 20 }]);
      expect(contacts[0].speed ** 2 / 19.62, `${height} m`).toBeCloseTo(height, 0);
      expect(deepest).toBeLessThan(-1);
      expect(deepest).toBeGreaterThan(-9);
      expect(body.mode).toMatch(/swim|dive/);
    }
  });

  it('no raso, toca a água e depois o chão', () => {
    const { body, contacts } = fall(4, 0.8);
    expect(contacts.map(({ kind }) => kind)).toEqual(['splash', 'land']);
    expect(body).toMatchObject({ mode: 'walk', y: -0.8 });
  });
});
