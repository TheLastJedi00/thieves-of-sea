import { describe, expect, it } from 'vitest';
import { describeAnimals, animalProblems } from './animal-suite';
import { ANIMAL_KINDS, animalsAt, residentsIn, type AnimalPose, type Asleep } from './animals';
import { landWith } from './land';
import { plantsAmong, trunksOf } from './plants';
import { SAMPLE } from './sample-island';
import { SAMPLE_SOLIDS } from './sample-solids';
import { solidsOf } from './solids';
import { reliefOf } from './terrain';
import { wrapAngle } from '../sea/wind';

const land = landWith([SAMPLE]);
const solids = solidsOf(reliefOf([SAMPLE]), land, { pieces: SAMPLE_SOLIDS.pieces, obstacles: [(island) => trunksOf(island, plantsAmong(island, SAMPLE_SOLIDS))] });
describeAnimals('ilha de exemplo', [SAMPLE], { land, solids });

const place = { residents: residentsIn(SAMPLE, land, solids), terrainAt: land.terrainAt };
const at = (t: number, asleep: Asleep = 'clock'): AnimalPose[] => animalsAt(SAMPLE, t, asleep, place);
/** Meio-dia e meia-noite do mesmo dia, no relógio de hoje. */
const NOON = Math.floor(31_000_000 / 1440) * 1440 + 12 * 60;
const MIDNIGHT = NOON + 12 * 60;

describe('animais', () => {
  it('são os mesmos em toda carga, e cada instante se calcula sozinho', () => {
    const again = { ...place, residents: residentsIn({ ...SAMPLE }, land, solids) };
    expect(new Set(at(NOON).map(({ kind }) => kind))).toEqual(new Set(ANIMAL_KINDS));
    // Quem chegou agora vê o mesmo que quem acompanha a 60 quadros por segundo.
    for (let t = NOON; t < NOON + 20; t += 1 / 60) at(t);
    expect(animalsAt(SAMPLE, NOON + 20, 'clock', again)).toEqual(at(NOON + 20));
  });

  it('nunca saltam: nem no lugar, nem no rumo, nem na pose, de dia, na virada e à noite', () => {
    const fastest = { gull: 14, crab: 2.2, pig: 1.8, hen: 1.5, fish: 2.5 };
    const dt = 1 / 30;
    for (const from of [NOON, NOON + 6.7 * 60, MIDNIGHT, MIDNIGHT + 4.9 * 60]) {
      let before = at(from);
      for (let t = from + dt; t < from + 80; t += dt) {
        const now = at(t);
        now.forEach((pose, i) => {
          const was = before[i];
          const moved = Math.hypot(pose.x - was.x, pose.z - was.z) / dt;
          if (moved > fastest[pose.kind]) throw new Error(`${pose.kind} ${i} a ${moved.toFixed(1)} m/s, ${(t - from).toFixed(1)} s depois de ${from - NOON}`);
          if (Math.abs(wrapAngle(pose.heading - was.heading)) > 0.35) throw new Error(`${pose.kind} ${i} virou de uma vez, ${(t - from).toFixed(1)} s depois de ${from - NOON}`);
          for (const key of ['effort', 'graze', 'rest', 'pitch', 'roll'] as const) if (Math.abs(pose[key] - was[key]) > 0.35) throw new Error(`${pose.kind} ${i}: ${key} saltou, ${(t - from).toFixed(1)} s depois de ${from - NOON}`);
        });
        before = now;
      }
    }
  });

  it('de dia andam, fuçam e ciscam; o caranguejo corre de lado', () => {
    const seen = Array.from({ length: 1200 }, (_, i) => at(NOON + i * 0.1));
    for (const kind of ['crab', 'pig', 'hen'] as const) {
      const poses = seen.flatMap((list) => list.filter((pose) => pose.kind === kind));
      expect(poses.some(({ effort }) => effort > 0.9), kind).toBe(true);
      expect(poses.some(({ graze }) => graze > 0.8), kind).toBe(true);
      expect(poses.every(({ rest }) => rest === 0), kind).toBe(true);
    }
    for (let i = 1; i < seen.length; i++) {
      seen[i].forEach((pose, k) => {
        const was = seen[i - 1][k];
        const [dx, dz] = [pose.x - was.x, pose.z - was.z];
        if (Math.hypot(dx, dz) < 0.08 || (pose.kind !== 'crab' && pose.kind !== 'pig')) return;
        const ahead = Math.abs(dx * Math.sin(pose.heading) - dz * Math.cos(pose.heading)) / Math.hypot(dx, dz);
        if (pose.kind === 'crab') expect(ahead).toBeLessThan(0.1);
        else expect(ahead).toBeGreaterThan(0.95);
      });
    }
  });

  it('gaivotas voam entre 15 e 43 m de dia e pousam no chão à noite; porcos e galinhas deitam', () => {
    for (const { kind, y } of at(NOON)) if (kind === 'gull') expect(y > 12 && y < 45).toBe(true);
    const night = at(MIDNIGHT);
    for (const pose of night) {
      if (pose.kind === 'fish') continue;
      expect(pose.rest, pose.kind).toBe(1);
      expect(pose.effort, pose.kind).toBe(0);
      expect(pose.y, pose.kind).toBeCloseTo(land.terrainAt(pose.x, pose.z), 5);
    }
    // A noite inteira no mesmo lugar.
    at(MIDNIGHT + 200).forEach(({ x, z, kind }, i) => kind !== 'fish' && expect([x, z]).toEqual([night[i].x, night[i].z]));
  });

  it('a hora imposta pelo painel vale no lugar do relógio', () => {
    for (const { kind, rest } of at(NOON, true)) if (kind !== 'fish') expect(rest).toBe(1);
    for (const { rest } of at(MIDNIGHT, false)) expect(rest).toBe(0);
  });

  it('grupo sem lugar e bando grande demais são acusados', () => {
    const wrong = { ...SAMPLE, id: 'errada', animals: [{ kind: 'pig', x: -200, z: 0, radius: 10, count: 2 }, { kind: 'gull', x: 0, z: 0, radius: 10, count: 13 }] as const };
    const problems = animalProblems(wrong, { land: landWith([wrong]), solids });
    expect(problems).toEqual([expect.stringContaining('gull: 13'), 'pig: só 0 de 2 têm lugar']);
  });
});
