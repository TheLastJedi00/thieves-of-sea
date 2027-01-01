import { describe, expect, it } from 'vitest';
import type { Impact, Shot } from '../combat/flight';
import type { Landing } from '../combat/projectiles';
import { FULL_HEALTH } from './vitals';
import { ballHarm, blastHarm, bodyDistance, damageFrom, fallHeight, landingHarms, type Victim } from './damage';
import { GRAVITY } from './player';

const fallFrom = (height: number): number => Math.sqrt(2 * GRAVITY * height);
const land = (height: number, depth = 0) => damageFrom({ kind: 'fall', surface: 'land', speed: fallFrom(height), depth });
const splash = (height: number, depth: number) => damageFrom({ kind: 'fall', surface: 'splash', speed: fallFrom(height), depth });

describe('tabela de dano', () => {
  it('queda em chão firme: nada até 3,5 m, 15 por metro depois, morte a partir de 10,2 m', () => {
    expect(fallHeight(fallFrom(7))).toBeCloseTo(7);
    expect(land(3.5)).toBeCloseTo(0);
    expect(land(1)).toBe(0);
    expect(land(4.5)).toBeCloseTo(15);
    expect(land(10.1)).toBeLessThan(FULL_HEALTH);
    expect(land(10.2)).toBeGreaterThanOrEqual(FULL_HEALTH);
    // Um nível do navio, mesmo saltando.
    expect(land(2.4 + 0.9)).toBe(0);
  });

  it('queda na água: nada até 10 m, 10 por metro depois, morte a partir de 20 m; com menos de 1,5 m, vale o chão', () => {
    expect(splash(10, 1.5)).toBeCloseTo(0);
    expect(splash(12, 8)).toBeCloseTo(20);
    expect(splash(19.9, Infinity)).toBeLessThan(FULL_HEALTH);
    expect(splash(20.01, Infinity)).toBeGreaterThanOrEqual(FULL_HEALTH);
    expect(splash(5.5, 1.4)).toBeCloseTo(30);
  });

  it('o fundo raso não fere de novo quem já bateu na água', () => {
    expect(land(8, 0.6)).toBe(0);
    expect(land(8, -3)).toBeGreaterThan(60);
  });

  it('bala, lascas e bomba, pela distância e pelo abrigo', () => {
    expect([0, 0.6, 0.61].map((distance) => damageFrom({ kind: 'ball', distance }))).toEqual([70, 70, 0]);
    expect([0, 1.5, 1.51].map((distance) => damageFrom({ kind: 'splinters', distance, sheltered: false }))).toEqual([25, 25, 0]);
    expect([0, 1, 2.5, 4, 9].map((distance) => damageFrom({ kind: 'bomb', distance, sheltered: false }))).toEqual([80, 80, 40, 0, 0]);
    for (const kind of ['bomb', 'splinters'] as const) expect(damageFrom({ kind, distance: 0, sheltered: true })).toBe(0);
  });
});

const T = 31_400_000;
const victim = (over: Partial<Victim> = {}): Victim => ({ crew: 'mine', feet: { x: 100, y: 5, z: 0 }, place: { ship: 'mine', room: null }, ...over });
const shot: Shot = { id: 'other-1', ammo: 'ball', t: T, position: { x: 0, y: 6, z: 0 }, velocity: { x: 70, y: 0, z: 0 }, explodesAt: null };
const none = () => null;

describe('onde o corpo está', () => {
  it('a distância é até o lado do corpo, dos pés à cabeça', () => {
    const feet = { x: 0, y: 0, z: 0 };
    expect(bodyDistance({ x: 1.25, y: 1, z: 0 }, feet)).toBeCloseTo(1);
    expect(bodyDistance({ x: 0, y: 2.8, z: 0 }, feet)).toBeCloseTo(1);
    expect(bodyDistance({ x: 0.1, y: 1, z: 0 }, feet)).toBe(0);
  });
});

describe('bala que passa', () => {
  const at = (off: number, crew = 'mine') => {
    const y = 5;
    return ballHarm(shot, 'other', T, T + 3, victim({ crew, feet: { x: 100, y, z: off } }));
  };
  // Aos 100 m, a bala já caiu uns 10 m: põe-se o corpo na altura dela.
  const low = victim({ feet: { x: 100, y: -6.3, z: 0 } });

  it('fere a até 0,6 m do corpo, no instante em que passa, em qualquer fatia de tempo', () => {
    expect(at(0)).toBeNull();
    const whole = ballHarm(shot, 'other', T, T + 3, low)!;
    expect(whole).toMatchObject({ kind: 'ball', shot: 'other-1' });
    expect(damageFrom(whole)).toBe(70);
    for (const fps of [20, 60, 144]) {
      const hits = Array.from({ length: 3 * fps }, (_, i) => ballHarm(shot, 'other', T + i / fps, T + (i + 1) / fps, low)).filter((h) => h !== null);
      expect(hits.length, `${fps}`).toBeGreaterThanOrEqual(1);
      expect(hits[0]!.t).toBeCloseTo(whole.t, 5);
    }
  });

  it('a da própria tripulação, a bomba e a que passa longe não', () => {
    expect(ballHarm(shot, 'mine', T, T + 3, low)).toBeNull();
    expect(ballHarm({ ...shot, ammo: 'bomb' }, 'other', T, T + 3, low)).toBeNull();
    expect(ballHarm(shot, 'other', T, T + 3, { ...low, feet: { ...low.feet, z: 0.9 } })).toBeNull();
  });
});

const landing = (over: Partial<Impact>, more: Partial<Landing> = {}): Landing => ({
  shot, item: { kind: 'ball', litAt: null }, from: 'other', crew: 'other', by: null, thrown: false,
  impact: { kind: 'hull', t: T + 2, position: { x: 101, y: 6, z: 0 }, explodes: false, ship: 'mine', strike: null, soil: null, ...over }, ...more,
});
const total = (l: Landing, v = victim(), room: string | null = null, ground: Parameters<typeof landingHarms>[3] = none) => landingHarms(l, v, room, ground).reduce((sum, harm) => sum + damageFrom(harm), 0);

describe('fim de um tiro', () => {
  it('no casco, solta lascas; na água e no chão, não', () => {
    expect(total(landing({}))).toBe(25);
    expect(total(landing({ kind: 'water', ship: null }))).toBe(0);
    expect(total(landing({ kind: 'ground', ship: null, soil: 'sand' }))).toBe(0);
    expect(total(landing({ position: { x: 102, y: 6, z: 0 } }))).toBe(0);
  });

  it('a bomba explode em qualquer lugar, e no casco também solta lascas', () => {
    expect(total(landing({ explodes: true }))).toBe(105);
    expect(total(landing({ kind: 'air', ship: null, explodes: true }))).toBe(80);
  });

  it('a da própria tripulação e o arremesso sem pavio não ferem', () => {
    expect(landingHarms(landing({ explodes: true }, { crew: 'mine' }), victim(), null, none)).toEqual([]);
    expect(total(landing({}, { thrown: true }))).toBe(0);
  });

  it('convés e parede protegem: só no mesmo cômodo, ou a céu aberto', () => {
    const inside = victim({ place: { ship: 'mine', room: 'cabin' } });
    const boom = landing({ explodes: true });
    expect(total(boom, inside, null)).toBe(0);
    expect(total(boom, victim(), 'cabin')).toBe(0);
    expect(total(boom, inside, 'cabin')).toBe(105);
    expect(total(boom, inside, 'hold')).toBe(0);
    // Mesmo nome de cômodo, em outro navio.
    expect(total(landing({ explodes: true, ship: 'other' }), inside, 'cabin')).toBe(0);
  });

  it('o terreno alto entre a bomba e o jogador protege', () => {
    const ridge = (top: number) => (from: { x: number; y: number }, to: { x: number; y: number }) => (Math.min(from.x, to.x) <= 101 && Math.max(from.x, to.x) >= 101 && Math.max(from.y, to.y) < top ? { along: 0, soil: 'rock' as const } : null);
    const ashore = victim({ place: { ship: null, room: null } });
    const boom = landing({ kind: 'ground', ship: null, soil: 'sand', explodes: true, position: { x: 102, y: 5, z: 0 } });
    expect(total(boom, ashore, null, ridge(9))).toBe(0);
    expect(total(boom, ashore, null, ridge(5.2))).toBe(80 * (4 - 1.75) / 3);
  });

  it('a bomba na mão e o canhão que estoura usam a mesma conta', () => {
    const v = victim();
    const harm = blastHarm('hand', T, { x: 100.9, y: 6.6, z: 0 }, v.place, v, none);
    expect(damageFrom(harm)).toBe(80);
    expect(harm).toMatchObject({ t: T, shot: 'hand.bomb' });
  });
});
