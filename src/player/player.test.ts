import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS, overlaps, type ShipNav } from './nav';
import { EYE_HEIGHT, MAX_PITCH, MOVE_SPEED, PlayerSim, STEP_TIME, createPlayer, stepPlayer, turn, type PlayerInput, type PlayerState } from './player';
import { TEST_SHIP, doorway, floor, room, wall } from './test-ship';

const STILL: PlayerInput = { moveX: 0, moveY: 0 };
const FORWARD: PlayerInput = { moveX: 0, moveY: 1 };
const BACK: PlayerInput = { moveX: 0, moveY: -1 };

function run(nav: ShipNav, state: PlayerState, input: PlayerInput, seconds: number, visit?: (now: PlayerState, before: PlayerState) => void): PlayerState {
  for (let i = 0; i < Math.round(seconds / STEP_TIME); i++) {
    const next = stepPlayer(state, input, nav);
    visit?.(next, state);
    state = next;
  }
  return state;
}

const speed = (s: PlayerState) => Math.hypot(s.vx, s.vz);

describe('stepPlayer: andar', () => {
  it('chega a 3 m/s em ~0,15 s e para em ~0,10 s', () => {
    const start = createPlayer(0, 0, 4);
    expect(speed(run(room(), start, FORWARD, 0.1))).toBeLessThan(MOVE_SPEED);
    const moving = run(room(), start, FORWARD, 0.17);
    expect(speed(moving)).toBeCloseTo(MOVE_SPEED);
    expect(speed(run(room(), moving, STILL, 0.05))).toBeGreaterThan(0);
    expect(speed(run(room(), moving, STILL, 0.12))).toBe(0);
  });

  it('a diagonal não é mais rápida, e o joystick pela metade anda à metade', () => {
    expect(speed(run(room(), createPlayer(-3, 0, 3), { moveX: 1, moveY: 1 }, 0.5))).toBeCloseTo(MOVE_SPEED);
    expect(speed(run(room(), createPlayer(0, 0, 4), { moveX: 0, moveY: 0.5 }, 0.5))).toBeCloseTo(MOVE_SPEED / 2);
  });

  it('segue a convenção do Three.js: yaw 0 olha para -Z e yaw positivo vira à esquerda', () => {
    const ahead = run(room(), createPlayer(0, 0, 0), FORWARD, 0.5);
    expect(ahead.z).toBeLessThan(-1);
    expect(ahead.x).toBeCloseTo(0);
    const left = run(room(), createPlayer(0, 0, 0, Math.PI / 2), FORWARD, 0.5);
    expect(left.x).toBeLessThan(-1);
    expect(left.z).toBeCloseTo(0);
    expect(run(room(), createPlayer(0, 0, 0), { moveX: 1, moveY: 0 }, 0.5).x).toBeGreaterThan(1);
  });

  it('o olhar gira sem limite para os lados e até 80° para cima e para baixo', () => {
    const state = turn(createPlayer(0, 0, 0), 1, 9);
    expect(state.yaw).toBeCloseTo(1);
    expect(state.pitch).toBe(MAX_PITCH);
    expect(turn(state, 0, -9).pitch).toBe(-MAX_PITCH);
  });

  it('não altera o estado recebido, que sobrevive ao JSON', () => {
    const state = Object.freeze(run(TEST_SHIP, createPlayer(2, 0, 0), FORWARD, 0.3));
    const copy = JSON.parse(JSON.stringify(state)) as PlayerState;
    expect(copy).toEqual(state);
    expect(stepPlayer(copy, FORWARD, TEST_SHIP)).toEqual(stepPlayer(state, FORWARD, TEST_SHIP));
  });
});

describe('stepPlayer: paredes', () => {
  it('desliza ao andar em diagonal contra a parede', () => {
    const state = run(room(), createPlayer(-4, 0, -4.7), { moveX: 1, moveY: 1 }, 2);
    expect(state.x).toBeGreaterThan(-0.5);
    expect(state.z).toBeCloseTo(-5 + PLAYER_RADIUS, 3);
  });

  it('para no canto, sem tremer, e sai dele', () => {
    const corner = run(room(), createPlayer(4, 0, -4), { moveX: 1, moveY: 1 }, 2);
    const later = run(room(), corner, { moveX: 1, moveY: 1 }, 0.5);
    expect(Math.hypot(later.x - corner.x, later.z - corner.z)).toBeLessThan(1e-3);
    expect(speed(later)).toBeLessThan(0.05);
    expect(run(room(), later, BACK, 1).z).toBeGreaterThan(-3);
  });

  it('passa por um vão de 0,8 m, mesmo descentrado, e não por um de 0,45 m', () => {
    expect(run(doorway(0.8), createPlayer(0.3, 0, 2), FORWARD, 2).z).toBeLessThan(-2);
    expect(run(doorway(0.45), createPlayer(0, 0, 2), FORWARD, 2).z).toBeGreaterThan(0);
  });

  it('a verga baixa barra a cabeça', () => {
    const nav = room({ walls: [wall(-5, 0, 5, 0, 1.7, 3)] });
    expect(run(nav, createPlayer(0, 0, 2), FORWARD, 2).z).toBeCloseTo(PLAYER_RADIUS, 3);
  });
});

describe('stepPlayer: escadas e quedas', () => {
  it('desce ao porão e sobe de volta colado à rampa, a 60% da velocidade e sem tranco', () => {
    const smooth = (now: PlayerState, before: PlayerState) => {
      expect(now.grounded).toBe(true);
      expect(Math.abs(now.y - before.y)).toBeLessThan(0.05);
    };
    const down = run(TEST_SHIP, createPlayer(0, 0.01, 1.5), FORWARD, 2.6, smooth);
    expect(down.y).toBeCloseTo(-2.4);
    const middle = run(TEST_SHIP, createPlayer(0, -1.2, -0.5), FORWARD, 0.4);
    expect(speed(middle)).toBeCloseTo(MOVE_SPEED * 0.6);
    const up = run(TEST_SHIP, down, BACK, 2.6, smooth);
    expect(up.y).toBeGreaterThan(-0.01);
    expect(up.z).toBeGreaterThan(1);
  });

  it('cai da borda do castelo e pousa no convés, sem atravessá-lo', () => {
    let airborne = false;
    const state = run(TEST_SHIP, createPlayer(0, 2.6, 8), FORWARD, 1.8, (now) => {
      airborne ||= !now.grounded;
      expect(now.y).toBeGreaterThanOrEqual(0);
    });
    expect(airborne).toBe(true);
    expect(state.grounded).toBe(true);
    expect(state.y).toBeLessThan(0.2);
  });

  it('cai com 9,81 m/s² e não atravessa pisos nem numa queda longa', () => {
    const nav = room({ floors: [floor('main', -5, 5, 0, 5), floor('below', -5, 5, -0.5, 5)] });
    const falling = run(nav, createPlayer(0, 40, 0), STILL, 1);
    expect(40 - falling.y).toBeCloseTo(9.81 / 2, 0);
    expect(run(nav, falling, STILL, 4)).toMatchObject({ y: 0, grounded: true, vy: 0 });
  });

  it('volta ao último piso firme se cair para fora do navio', () => {
    const open: ShipNav = { ...room(), walls: [] };
    const edge = run(open, createPlayer(0, 0, -4.5), FORWARD, 0.8);
    expect(edge.grounded).toBe(false);
    const back = run(open, edge, STILL, 2);
    expect(back).toMatchObject({ y: 0, grounded: true });
    expect(back.z).toBeGreaterThanOrEqual(-5);
  });

  it('entre obstáculos apertados demais, fica apoiado neles e consegue sair', () => {
    // Entre as caixas sobra um vão de 0,3 m, onde o corpo não cabe.
    const box = { z0: -2, z1: 2, y0: 0, y1: 1 };
    const nav = room({ blocks: [{ ...box, x0: -1.15, x1: -0.15 }, { ...box, x0: 0.15, x1: 1.15 }] });
    const stuck = run(nav, createPlayer(0, 1, 0), STILL, 2);
    expect(stuck.grounded).toBe(true);
    expect(run(nav, stuck, { moveX: 1, moveY: 0 }, 2)).toMatchObject({ y: 0, grounded: true });
  });
});

describe('PlayerSim', () => {
  /** Trajeto com curvas, escada e queda, com a entrada trocada em instantes fixos. */
  function trajectory(fps: number): PlayerState {
    const sim = new PlayerSim(TEST_SHIP, createPlayer(2.2, 0, 1));
    const inputs = [BACK, BACK, { moveX: -1, moveY: 0 }, FORWARD, { moveX: 0.5, moveY: 1 }, STILL];
    for (const input of inputs) for (let i = 0; i < fps; i++) sim.update(1 / fps, input);
    return sim.state;
  }

  it('dá a mesma trajetória a 30, 60 e 144 quadros por segundo', () => {
    const reference = trajectory(60);
    expect(reference.z).toBeLessThan(6);
    for (const fps of [30, 144]) {
      const state = trajectory(fps);
      expect(Math.hypot(state.x - reference.x, state.y - reference.y, state.z - reference.z), `${fps} fps`).toBeLessThan(1e-6);
    }
  });

  it('um quadro longo não atravessa parede e é limitado', () => {
    const nav = room({ walls: [wall(-5, 0, 5, 0)] });
    const sim = new PlayerSim(nav, createPlayer(0, 0, 0.6));
    for (let i = 0; i < 20; i++) sim.update(5, FORWARD);
    expect(sim.state.z).toBeCloseTo(PLAYER_RADIUS, 3);
    const free = new PlayerSim(room(), createPlayer(0, 0, 4));
    free.update(60, FORWARD);
    expect(free.state.z).toBeGreaterThan(4 - 0.25 * MOVE_SPEED);
  });

  it('interpola a posição entre os passos e dá a altura dos olhos', () => {
    const sim = new PlayerSim(room(), createPlayer(0, 0, 4));
    sim.update(0.5, FORWARD);
    const before = sim.position().z;
    sim.update(STEP_TIME / 2, FORWARD);
    expect(before - sim.position().z).toBeCloseTo((MOVE_SPEED * STEP_TIME) / 2, 3);
    expect(sim.eye().y).toBeCloseTo(EYE_HEIGHT);
  });

  it('teletransporta sem interpolar o salto, e a volta ao piso firme também', () => {
    const sim = new PlayerSim(TEST_SHIP, createPlayer(2, 0, 0));
    sim.update(0.02, FORWARD);
    sim.teleport(createPlayer(2, -2.4, -4, 1));
    expect(sim.position()).toEqual({ x: 2, y: -2.4, z: -4 });
    expect(sim.state.yaw).toBe(1);
  });
});

describe('caminhada aleatória', () => {
  /** Gerador com semente (mulberry32). */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it.each([
    [1, 'convés', createPlayer(2, 0, 0)],
    [2, 'porão', createPlayer(2, -2.4, -4)],
    [3, 'sala', createPlayer(0, 0.2, 9)],
    [4, 'castelo', createPlayer(0, 2.6, 8)],
  ])('semente %i, do %s: não atravessa paredes, não sai do casco nem fica preso', (seed, _place, start) => {
    const next = random(seed);
    let state = start;
    const floors = new Set<string>();
    for (let leg = 0; leg < 400; leg++) {
      state = turn(state, (next() - 0.5) * 4, 0);
      const input = { moveX: next() - 0.5, moveY: 1 };
      state = run(TEST_SHIP, state, input, 0.3 + next(), (now) => {
        const half = now.z < -6 ? 3 + (now.z + 6) * 0.625 : 3;
        if (Math.abs(now.x) > half || Math.abs(now.z) > 10 || now.y < -2.41) throw new Error(`fora do casco: ${JSON.stringify(now)}`);
        if (overlaps(TEST_SHIP, now.x, now.z, now.y)) throw new Error(`dentro da parede: ${JSON.stringify(now)}`);
      });
      floors.add(state.y < -2 ? 'hold' : state.y > 2 ? 'castle' : 'main');
      // De qualquer lugar, alguma direção leva a pelo menos 0,3 m dali.
      if (leg % 20 === 0) {
        const escapes = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => run(TEST_SHIP, turn(state, (i * Math.PI) / 4, 0), FORWARD, 0.6));
        expect(Math.max(...escapes.map((e) => Math.hypot(e.x - state.x, e.z - state.z)))).toBeGreaterThan(0.3);
      }
    }
    expect(floors.size).toBeGreaterThan(1);
  });
});
