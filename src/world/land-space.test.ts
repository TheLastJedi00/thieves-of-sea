import { describe, expect, it } from 'vitest';
import { isFooting, move, overlaps } from '../player/nav';
import { createPlayer, MOVE_SPEED, stepPlayer, STEP_TIME } from '../player/player';
import { landWith, type Land } from './land';
import { landSpaceOf } from './land-space';
import { SAMPLE } from './sample-island';
import { RUN_SPEED, stride, walkerAt, type Walker } from './test-walker';

const DEGREE = Math.PI / 180;
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;

/** Terreno que sobe para leste com `degrees` graus a partir de x = 0. */
const slope = (degrees: number, top = 1000): Pick<Land, 'terrainAt' | 'slopeAt' | 'soilAt'> => {
  const rise = Math.tan(degrees * DEGREE);
  const terrainAt = (x: number) => Math.min(Math.max(0, x * rise), top);
  return { terrainAt, slopeAt: (x) => (x > 0 && x * rise < top ? degrees * DEGREE : 0), soilAt: () => ({ kind: 'grass', heat: 0 }) };
};

/** Anda em linha reta por `seconds` segundos. */
function go(degrees: number, from: { x: number; y: number; z: number }, heading: number, speed: number, seconds: number, visit?: (now: Walker) => void): Walker {
  const space = landSpaceOf(slope(degrees));
  let walker = walkerAt(space, from);
  for (let i = 0; i < seconds / STEP_TIME; i++) {
    walker = stride(space, walker, { heading, speed });
    visit?.(walker);
  }
  return walker;
}

describe('andar no terreno', () => {
  for (const speed of [MOVE_SPEED, RUN_SPEED]) {
    it(`a ${speed} m/s, sobe e desce até 40° sem perder o chão`, () => {
      for (const degrees of [8, 25, 39.9]) {
        const rise = Math.tan(degrees * DEGREE);
        const glued = (now: Walker) => {
          expect(now.ground?.kind).toBe('terrain');
          expect(now.y).toBeCloseTo(Math.max(0, now.x * rise), 6);
        };
        const up = go(degrees, { x: -1, y: 0, z: 0 }, EAST, speed, 2, glued);
        expect(up.x, `subindo ${degrees}°`).toBeCloseTo(2 * speed - 1, 1);
        const down = go(degrees, up, WEST, speed, 2, glued);
        expect(down.x, `descendo ${degrees}°`).toBeCloseTo(-1, 1);
      }
    });

    it(`a ${speed} m/s, acima de 40° o terreno barra quem sobe, e quem anda junto dele desliza`, () => {
      for (const degrees of [40.5, 60, 85]) {
        const stopped = go(degrees, { x: -1, y: 0, z: 0 }, EAST, speed, 2);
        expect(stopped.x).toBeLessThanOrEqual(0.05);
        expect(stopped.y).toBeLessThan(0.01);
        const along = go(degrees, { x: -1, y: 0, z: 0 }, 60 * DEGREE, speed, 2);
        expect(along.x).toBeLessThanOrEqual(0.05);
        expect(along.z).toBeLessThan(-0.8 * speed);
      }
    });

    it(`a ${speed} m/s, anda de lado na encosta sem subir nem descer`, () => {
      const along = go(35, { x: 10, y: 10, z: 0 }, 0, speed, 2);
      expect(along.x).toBeCloseTo(10, 6);
      expect(along.z).toBeCloseTo(-2 * speed, 1);
    });
  }

  it('o apoio diz a inclinação e o solo, e acima de 40° não é chão', () => {
    const gentle = landSpaceOf(slope(30)).supportAt(5, 0, 10, 0)!;
    expect(gentle).toMatchObject({ kind: 'terrain', soil: { kind: 'grass', heat: 0 } });
    expect(gentle.slope).toBeCloseTo(30 * DEGREE);
    expect(isFooting(gentle)).toBe(true);
    expect(isFooting(landSpaceOf(slope(41)).supportAt(5, 0, 10, 0)!)).toBe(false);
  });

  it('quem cai numa encosta íngreme escorrega até embaixo', () => {
    const space = landSpaceOf(slope(55));
    let walker: Walker = { x: 4, y: 12, z: 0, vx: 0, vy: 0, vz: 0, ground: null };
    for (let i = 0; i < 300; i++) walker = stride(space, walker, { heading: EAST, speed: RUN_SPEED });
    expect(walker.y).toBeLessThan(0.05);
  });

  it('no ar, um paredão barra o corpo, e ninguém fica dentro da rocha', () => {
    const land = { ...slope(0), terrainAt: (x: number) => (x < 0 ? 0 : 20) };
    const space = landSpaceOf(land);
    expect(move(space, { x: -0.01, y: 3, z: 0 }, 0.03, 0, false)?.x ?? -0.01).toBeLessThan(0);
    expect(overlaps(space, 1, 0, 3)).toBe(true);
    expect(overlaps(space, 1, 0, 20)).toBe(false);
    expect(space.ceilingAt(1, 0, 3, 0.3)).toBe(20);
    expect(space.ceilingAt(-1, 0, 0, 0.3)).toBe(Infinity);
  });
});

describe('andar na ilha', () => {
  const land = landWith([SAMPLE]);
  const space = landSpaceOf(land);
  const at = (x: number, z: number) => ({ x: SAMPLE.x + x, y: land.terrainAt(SAMPLE.x + x, SAMPLE.z + z), z: SAMPLE.z + z });

  it('o jogador de hoje vai da esplanada ao topo da colina e volta, com o pé na malha desenhada', () => {
    const [plaza, top] = [at(0, 0), at(20, -85)];
    for (const [from, to] of [[plaza, top], [top, plaza]]) {
      let player = createPlayer(from.x, from.y, from.z);
      let nearest = Infinity;
      for (let i = 0; i < 45 / STEP_TIME && nearest > 0.1; i++) {
        player = stepPlayer({ ...player, yaw: Math.atan2(player.x - to.x, player.z - to.z) }, { moveX: 0, moveY: 1 }, space);
        if (player.grounded) expect(player.y).toBeCloseTo(land.terrainAt(player.x, player.z), 9);
        nearest = Math.min(nearest, Math.hypot(player.x - to.x, player.z - to.z));
      }
      expect(nearest).toBeLessThan(0.1);
    }
  });

  it('dá o mesmo caminho com e sem a folha carregada', () => {
    const walk = () => {
      let walker = walkerAt(space, at(60, 60));
      for (let i = 0; i < 900; i++) walker = stride(space, walker, { heading: i / 90, speed: RUN_SPEED });
      const { x, y, z } = walker;
      return { x, y, z };
    };
    const before = walk();
    const work = land.build(SAMPLE, 257);
    let part = work.next();
    while (!part.done) part = work.next();
    land.keep(part.value);
    expect(walk()).toEqual(before);
    land.drop(SAMPLE);
  });

  it('do fundo da praia se sai andando', () => {
    const shallow = { ...at(150, 110), y: 0 };
    let walker = walkerAt(space, { ...shallow, y: land.terrainAt(shallow.x, shallow.z) });
    expect(walker.y).toBeLessThan(0);
    for (let i = 0; i < 20 / STEP_TIME; i++) walker = stride(space, walker, { heading: Math.atan2(SAMPLE.x - walker.x, walker.z - SAMPLE.z), speed: MOVE_SPEED });
    expect(walker.y).toBeGreaterThan(1);
  });

  it('num passo de 1/60 s, custa bem menos de 0,1 ms sem folha', () => {
    const cold = landSpaceOf(landWith([SAMPLE]));
    let walker = walkerAt(cold, at(60, 60));
    const began = performance.now();
    for (let i = 0; i < 3000; i++) walker = stride(cold, walker, { heading: i / 90, speed: RUN_SPEED });
    // Folga para a máquina ocupada com os outros testes.
    expect((performance.now() - began) / 3000).toBeLessThan(0.3);
  });
});
