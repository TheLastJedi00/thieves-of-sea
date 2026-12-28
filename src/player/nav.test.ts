import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS, STEP_HEIGHT, ceilingAt, move, overlaps, resolve, supportAt, type ShipNav } from './nav';
import { TEST_SHIP, doorway, floor, room, wall } from './test-ship';

describe('supportAt', () => {
  it('acha a superfície mais alta ao alcance do degrau, e não o piso de cima', () => {
    expect(supportAt(TEST_SHIP, 2, 0, 0, STEP_HEIGHT)).toMatchObject({ kind: 'floor', id: 'main', y: 0 });
    expect(supportAt(TEST_SHIP, 2, 0, -2.4, STEP_HEIGHT)).toMatchObject({ id: 'hold', y: -2.4 });
    expect(supportAt(TEST_SHIP, 2, 8, 0.3, STEP_HEIGHT)).toMatchObject({ id: 'main' });
    expect(supportAt(TEST_SHIP, 2, 8, 2.6, STEP_HEIGHT)).toMatchObject({ id: 'castle_0' });
  });

  it('dentro da abertura do convés, sustenta na rampa', () => {
    const support = supportAt(TEST_SHIP, 0, -0.5, 0, STEP_HEIGHT);
    expect(support).toMatchObject({ kind: 'ramp', id: 'hold_stairs' });
    expect(support!.y).toBeCloseTo((-2.4 + 0.004) / 2);
  });

  it('o topo de um bloco sustenta, e fora do casco não há piso', () => {
    expect(supportAt(TEST_SHIP, 1.4, 3.4, -1.6, STEP_HEIGHT)).toMatchObject({ kind: 'block', y: -2.4 + 0.8 });
    expect(supportAt(TEST_SHIP, 3.5, 0, 5, STEP_HEIGHT)).toBeNull();
    expect(supportAt(TEST_SHIP, 2.5, -9, 5, STEP_HEIGHT)).toBeNull();
  });
});

describe('ceilingAt', () => {
  it('devolve o piso, a rampa ou a base de bloco mais baixa acima do corpo', () => {
    const beam: ShipNav = room({ blocks: [{ x0: -1, x1: 1, z0: -1, z1: 1, y0: 2.2, y1: 2.4 }] });
    expect(ceilingAt(beam, 0, 0, 0, STEP_HEIGHT)).toBe(2.2);
    expect(ceilingAt(beam, 3, 0, 0, STEP_HEIGHT)).toBe(Infinity);
    expect(ceilingAt(TEST_SHIP, 2, 8, 0.3, STEP_HEIGHT)).toBe(2.6);
    expect(ceilingAt(TEST_SHIP, 2.2, 5, 0.1, STEP_HEIGHT)).toBeCloseTo(0.036 + (2 / 3) * (2.6 - 0.036));
    // Pela abertura do convés não há teto.
    expect(ceilingAt(TEST_SHIP, 0, -1.9, -2.3, STEP_HEIGHT)).toBe(Infinity);
  });
});

describe('resolve', () => {
  it('empurra pelo menor caminho para fora da parede e do bloco, dos dois lados', () => {
    const nav = room({ walls: [wall(-2, 0, 2, 0)], blocks: [{ x0: 3, x1: 4, z0: 3, z1: 4, y0: 0, y1: 1 }] });
    expect(resolve(nav, 0, 0.1, 0)).toMatchObject({ x: 0, z: PLAYER_RADIUS, clear: true });
    expect(resolve(nav, 0, -0.1, 0)).toMatchObject({ x: 0, z: -PLAYER_RADIUS, clear: true });
    expect(resolve(nav, 2.9, 3.5, 0).x).toBeCloseTo(3 - PLAYER_RADIUS);
    expect(resolve(nav, 3.1, 3.5, 0).x).toBeCloseTo(3 - PLAYER_RADIUS);
  });

  it('sai de cantos encostado nas duas paredes', () => {
    const p = resolve(room(), 4.95, -4.95, 0);
    expect(p.clear).toBe(true);
    expect(p.x).toBeCloseTo(4.75, 3);
    expect(p.z).toBeCloseTo(-4.75, 3);
  });

  it('ignora o que está abaixo do degrau e acima da cabeça', () => {
    const nav = room({ walls: [wall(-2, 0, 2, 0, 0, 0.3), wall(-2, 0, 2, 0, 1.8, 3)], blocks: [{ x0: 2, x1: 3, z0: 2, z1: 3, y0: 0, y1: 0.3 }] });
    expect(overlaps(nav, 0, 0, 0)).toBe(false);
    expect(overlaps(nav, 2, 2.5, 0)).toBe(false);
    expect(overlaps(nav, 0, 0, 0.1)).toBe(true); // a verga pega a cabeça
  });

  it('avisa quando o corpo não cabe', () => {
    expect(resolve(doorway(0.45), 0, 0, 0).clear).toBe(false);
    expect(resolve(doorway(0.6), 0, 0, 0).clear).toBe(true);
  });
});

describe('move', () => {
  it('não troca de lado de uma parede sem espessura', () => {
    const nav = room({ walls: [wall(-5, 0, 5, 0)] });
    expect(move(nav, { x: 0, y: 0, z: 0.26 }, 0, -0.01, true)?.z ?? 0.26).toBeGreaterThan(0.2);
  });

  it('não entra onde o teto é baixo, e desliza pelo eixo livre', () => {
    const nav = room({ floors: [floor('main', -5, 5, 0, 5), floor('low', -5, 0, 1.6, 5)] });
    const next = move(nav, { x: 0, y: 0, z: 0.01 }, 0.04, -0.03, true)!;
    expect(next.x).toBeCloseTo(0.04);
    expect(next.z).toBeCloseTo(0.01);
  });

  it('sobe degraus de até 0,30 m e desce colado ao chão', () => {
    const nav = room({ blocks: [{ x0: -5, x1: 5, z0: -5, z1: 0, y0: 0, y1: 0.3 }] });
    expect(move(nav, { x: 0, y: 0, z: 0.02 }, 0, -0.02, true)).toMatchObject({ y: 0.3, ground: { kind: 'block' } });
    expect(move(nav, { x: 0, y: 0.3, z: -0.02 }, 0, 0.02, true)).toMatchObject({ y: 0, ground: { kind: 'floor' } });
  });
});
