import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS, STEP_HEIGHT, ceilingAt, fall, move, overlaps, resolve, rise, shipSpace, spaceOf, supportAt, type NavSpace, type ShipNav } from './nav';
import { createPlayer, stepPlayer, type PlayerState } from './player';
import { reachable } from './reach';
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

describe('topo sem apoio', () => {
  it('um bloco com `perch: false` barra o corpo, mas não o sustenta', () => {
    const post = { x0: -0.5, x1: 0.5, z0: -0.5, z1: 0.5, y0: 0, y1: 1, perch: false };
    const nav = room({ blocks: [post] });
    expect(supportAt(nav, 0, 0, 1, STEP_HEIGHT)).toMatchObject({ kind: 'floor', y: 0 });
    expect(overlaps(nav, 0.6, 0, 0)).toBe(true);
    // Quem cai em cima dele vai para o lado livre.
    const landed = fall(shipSpace(nav), { x: 0.2, y: 0.75, z: 0 }, 0.1)!;
    expect(landed.x).toBeCloseTo(0.5 + PLAYER_RADIUS);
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
    expect(move(shipSpace(nav), { x: 0, y: 0, z: 0.26 }, 0, -0.01, true)?.z ?? 0.26).toBeGreaterThan(0.2);
  });

  it('não entra onde o teto é baixo, e desliza pelo eixo livre', () => {
    const nav = room({ floors: [floor('main', -5, 5, 0, 5), floor('low', -5, 0, 1.6, 5)] });
    const next = move(shipSpace(nav), { x: 0, y: 0, z: 0.01 }, 0.04, -0.03, true)!;
    expect(next.x).toBeCloseTo(0.04);
    expect(next.z).toBeCloseTo(0.01);
  });

  it('sobe degraus de até 0,30 m e desce colado ao chão', () => {
    const nav = room({ blocks: [{ x0: -5, x1: 5, z0: -5, z1: 0, y0: 0, y1: 0.3 }] });
    expect(move(shipSpace(nav), { x: 0, y: 0, z: 0.02 }, 0, -0.02, true)).toMatchObject({ y: 0.3, ground: { kind: 'block' } });
    expect(move(shipSpace(nav), { x: 0, y: 0.3, z: -0.02 }, 0, 0.02, true)).toMatchObject({ y: 0, ground: { kind: 'floor' } });
  });
});

describe('rise', () => {
  it('sobe até a cabeça tocar o teto, e não entra debaixo do que está acima', () => {
    const nav = room({ blocks: [{ x0: 0, x1: 2, z0: -2, z1: 2, y0: 2.2, y1: 2.4 }] });
    const space = shipSpace(nav);
    expect(rise(space, { x: -3, y: 0, z: 0 }, 0.07)).toMatchObject({ y: 0.07, ground: null });
    const top = rise(space, { x: 1, y: 0.38, z: 0 }, 0.07)!;
    expect(top.y).toBeCloseTo(0.4);
    expect(rise(space, top, 0.07)).toBeNull();
    // Ao lado da viga, a cabeça a empurra para o lado livre.
    expect(rise(space, { x: -0.2, y: 0.38, z: 0 }, 0.07)).toMatchObject({ x: -PLAYER_RADIUS, y: 0.45 });
  });
});

describe('NavSpace', () => {
  /** O navio de teste em outro lugar, visto por quem está parado no mundo. */
  const AWAY = { x: 256, y: 4, z: -512 };
  const ship = shipSpace(TEST_SHIP);
  const moved: NavSpace = {
    supportAt(x, z, feetY, step) {
      const support = ship.supportAt(x - AWAY.x, z - AWAY.z, feetY - AWAY.y, step);
      return support && { ...support, y: support.y + AWAY.y };
    },
    ceilingAt: (x, z, feetY, step) => ship.ceilingAt(x - AWAY.x, z - AWAY.z, feetY - AWAY.y, step) + AWAY.y,
    resolve(x, z, feetY) {
      const p = ship.resolve(x - AWAY.x, z - AWAY.z, feetY - AWAY.y);
      return { x: p.x + AWAY.x, z: p.z + AWAY.z, clear: p.clear };
    },
    crosses: (from, to) => ship.crosses(back(from), back(to)),
  };
  const back = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x: x - AWAY.x, y: y - AWAY.y, z: z - AWAY.z });

  it('é um só por mapa, e um espaço já pronto passa direto', () => {
    expect(shipSpace(TEST_SHIP)).toBe(ship);
    expect(spaceOf(TEST_SHIP)).toBe(ship);
    expect(spaceOf(moved)).toBe(moved);
  });

  it('o jogador anda e se alcança o mesmo em qualquer espaço, não só no de um navio', () => {
    let here: PlayerState = createPlayer(0, 0.01, 1.5);
    let there: PlayerState = createPlayer(AWAY.x, AWAY.y + 0.01, AWAY.z + 1.5);
    for (let i = 0; i < 400; i++) {
      const input = { moveX: Math.sin(i / 50), moveY: i < 200 ? 1 : -1 };
      here = stepPlayer(here, input, TEST_SHIP);
      there = stepPlayer(there, input, moved);
      const p = back(there);
      expect(Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z)).toBeLessThan(1e-6);
    }
    const reach = reachable(moved, { x: AWAY.x + 2, y: AWAY.y, z: AWAY.z }, 0.25);
    expect(reach.has(AWAY.x + 2, AWAY.y - 2.4, AWAY.z - 4)).toBe(true);
    expect(reach.has(AWAY.x + 2, AWAY.y + 2.6, AWAY.z + 9)).toBe(true);
  });
});
