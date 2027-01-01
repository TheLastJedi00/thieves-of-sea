import { describe, expect, it } from 'vitest';
import { VOYAGE_TICK } from '../controls/voyage';
import { lerp } from '../core/math';
import type { Vec3 } from '../player/nav';
import { MOVE_SPEED } from '../player/player';
import { BORDER_WIDTH } from '../world/border';
import { bail, intact, isSunk, levelAt, patch, sinksAt, strike, waterAt, type Blow, type ShipDamage } from './damage';
import { slotsAlong, type DamagedHull } from './hull';
import { blackBlow } from './sources';
import { HULLS } from './test-hulls';
import { woundsOf } from './wounds';

/**
 * O equilíbrio que sai de `balance.ts`, contra as tabelas da spec. Quem repara anda, em cada navio, da pilha de tábuas ao
 * furo e volta.
 */

/** Quanto o resultado pode se afastar das tabelas. */
const TOLERANCE = 0.25;
/** Percursos, em segundos: perceber e chegar à pilha de tábuas, arrancar e parar, e um balde do porão ao mar. */
const WALK = { alert: 9.6, start: 0.3, bucket: 5 } as const;
const near = (value: number, target: number, label: string): void => expect(Math.abs(value / target - 1), `${label}: ${value.toFixed(2)}, e a tabela diz ${target}`).toBeLessThanOrEqual(TOLERANCE);

function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1];

interface Hand {
  /** Até quando está ocupado, o furo que prega ou o balde que leva. */
  until: number;
  slot: number | null;
  bucket: boolean;
}

/** Acertos em ritmo constante num bordo até o navio afundar: 50% baixos, 35% altos e 15% sem furo. */
function siege(hull: DamagedHull, pile: Vec3, perMinute: number, people: number, seed: number): { hits: number; time: number } {
  const roll = dice(seed);
  const walk = (slot: number): number => WALK.start + Math.hypot(hull.slots[slot].position.x - pile.x, hull.slots[slot].position.z - pile.z) / MOVE_SPEED;
  const every = 60 / perMinute;
  // Os tiros que furam caem ao longo de todo o porão.
  const zs = hull.slots.map(({ position }) => position.z);
  const [aft, fore] = [Math.max(...zs), Math.min(...zs)];
  let damage = intact(hull, 0);
  let { planks } = hull;
  let hits = 0;
  const hands = Array.from({ length: people }, (): Hand => ({ until: every + WALK.alert, slot: null, bucket: false }));
  for (let tick = 1; ; tick++) {
    const t = tick / 10;
    if (isSunk(damage, hull, t)) return { hits, time: sinksAt(damage, hull)! };
    if (tick % Math.round(every * 10) === 0) {
      hits++;
      const fate = roll();
      const [slot] = fate < 0.85 ? slotsAlong(hull, damage, 1, fate < 0.5, lerp(aft, fore, roll())) : [];
      if (slot !== undefined) damage = strike(damage, { id: `${hits}`, source: 'ball', t, holes: [slot], masts: [], yards: [], helm: false, side: 1 } satisfies Blow, hull);
    }
    for (const hand of hands) {
      if (t < hand.until) continue;
      if (hand.slot !== null) damage = patch(damage, hull, hand.slot, t);
      if (hand.bucket) damage = bail(damage, hull, 1, t);
      [hand.slot, hand.bucket] = [null, false];
      // Tapar vem antes de esvaziar, e os furos baixos antes dos altos.
      const open = damage.holes.filter(({ slot }) => !hands.some((other) => other.slot === slot)).sort((a, b) => Number(hull.slots[b.slot].low) - Number(hull.slots[a.slot].low));
      if (open.length > 0 && planks > 0) {
        planks--;
        hand.slot = open[0].slot;
        hand.until = t + 2 * walk(open[0].slot) + hull.holeTime;
      } else if (waterAt(damage, hull, t) >= 1 && hands.filter((other) => other.bucket).length < hull.buckets) {
        hand.bucket = true;
        hand.until = t + WALK.bucket;
      }
    }
  }
}

/** Acertos por minuto e, com 0 a 3 pessoas reparando, os acertos e os minutos até afundar. */
const TABLE = [
  { rate: 3, rows: [[5, 1.8], [17, 6], [20, 7]] },
  { rate: 5, rows: [[7, 1.5], [24, 5], [27, 5.5], [28, 5.7]] },
  { rate: 8, rows: [[10, 1.3], [17, 2], [33, 4.3], [38, 4.8]] },
];

describe.each(HULLS.map((it, i) => ({ ...it, ...TABLE[i] })))('Equilíbrio do combate: $name', ({ hull, layout, rate, rows }) => {
  it.each(rows.map(([hits, minutes], people) => ({ people, hits, minutes })))('com $people reparando, afunda com cerca de $hits acertos, em $minutes min', ({ people, hits, minutes }) => {
    const runs = Array.from({ length: 101 }, (_, seed) => siege(hull, layout.holdProps.find(({ kind }) => kind === 'planks')!.position, rate, people, seed * 7919 + 1));
    near(median(runs.map((run) => run.hits)), hits, 'acertos');
    near(median(runs.map((run) => run.time)) / 60, minutes, 'minutos');
  });
});

/** Segundos até afundar, metros além da borda, e a água de quem sai depois de dar meia-volta a 100 m. */
const BLACK_TABLE = [[41, 246, 0.48], [44, 226, 0.59], [49, 210, 0.75]];

describe.each(HULLS.map((it, i) => ({ ...it, black: BLACK_TABLE[i] })))('Águas Negras: $name', ({ hull, config, black: [time, reach, water] }) => {
  /** Em cruzeiro, para fora, a partir da borda. Com `turnAt`, volta dali. */
  const cross = (turnAt = Infinity) => {
    let damage: ShipDamage = intact(hull, 0);
    let [away, out] = [0, 1];
    for (let tick = 0; ; tick++) {
      const t = tick * VOYAGE_TICK;
      if (isSunk(damage, hull, t) || away < 0) return { away, time: t, level: levelAt(damage, hull, t) };
      const blow = blackBlow(hull, damage, Math.min(away / BORDER_WIDTH, 1), tick, 0);
      if (blow) damage = strike(damage, blow, hull);
      away += out * config.motion.speed * woundsOf(damage, hull).speedAt(t) * VOYAGE_TICK;
      if (away >= turnAt) out = -1;
    }
  };

  it('afunda no tempo e na distância da tabela', () => {
    const run = cross();
    near(run.time, time, 'segundos');
    near(run.away, reach, 'metros');
  });

  it('a meia-volta a 100 m salva, e a 150 m, não', () => {
    const back = cross(100);
    expect(back.away).toBeLessThan(0);
    near(back.level, water, 'água');
    expect(cross(150).away).toBeGreaterThan(0);
  });
});
