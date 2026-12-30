import { describe, expect, it } from 'vitest';
import { describeAnimals, animalProblems } from './animal-suite';
import { ANIMAL_KINDS, animalsAt, residentsIn, type AnimalPose, type Asleep } from './animals';
import { landWith } from './land';
import { needleAt } from './needles';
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
    const fastest = { gull: 14, crab: 2.2, pig: 1.8, hen: 1.5, fish: 2.5, lizard: 1.3, frigate: 22, bat: 14, cormorant: 1, seal: 1.3 };
    const dt = 1 / 30;
    for (const from of [NOON, NOON + 5.7 * 60, NOON + 6.7 * 60, MIDNIGHT, MIDNIGHT + 4.9 * 60]) {
      let before = at(from);
      for (let t = from + dt; t < from + 80; t += dt) {
        const now = at(t);
        now.forEach((pose, i) => {
          const was = before[i];
          if (pose.hidden) return;
          const moved = Math.hypot(pose.x - was.x, pose.z - was.z) / dt;
          if (moved > fastest[pose.kind]) throw new Error(`${pose.kind} ${i} a ${moved.toFixed(1)} m/s, ${(t - from).toFixed(1)} s depois de ${from - NOON}`);
          if (!was.hidden && Math.abs(wrapAngle(pose.heading - was.heading)) > (pose.kind === 'bat' ? 0.5 : 0.35)) throw new Error(`${pose.kind} ${i} virou de uma vez, ${(t - from).toFixed(1)} s depois de ${from - NOON}`);
          for (const key of ['effort', 'graze', 'rest', 'pitch', 'roll'] as const) if (Math.abs(pose[key] - was[key]) > 0.35) throw new Error(`${pose.kind} ${i}: ${key} saltou, ${(t - from).toFixed(1)} s depois de ${from - NOON}`);
        });
        before = now;
      }
    }
  }, 60_000);

  it('de dia andam, fuçam e ciscam; o caranguejo corre de lado', () => {
    const seen = Array.from({ length: 1200 }, (_, i) => at(NOON + i * 0.1));
    for (const kind of ['crab', 'pig', 'hen', 'lizard', 'cormorant', 'seal'] as const) {
      const poses = seen.flatMap((list) => list.filter((pose) => pose.kind === kind));
      expect(poses.some(({ effort }) => effort > 0.9), kind).toBe(true);
      expect(poses.some(({ graze }) => graze > 0.8), kind).toBe(true);
      expect(poses.every(({ rest }) => rest === 0), kind).toBe(true);
    }
    for (let i = 1; i < seen.length; i++) {
      seen[i].forEach((pose, k) => {
        const was = seen[i - 1][k];
        const [dx, dz] = [pose.x - was.x, pose.z - was.z];
        if (Math.hypot(dx, dz) < 0.05 || (pose.kind !== 'crab' && pose.kind !== 'pig' && pose.kind !== 'lizard')) return;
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
      if (pose.kind === 'fish' || pose.kind === 'bat') continue;
      expect(pose.rest, pose.kind).toBe(1);
      expect(pose.effort, pose.kind).toBe(0);
      expect(pose.y, pose.kind).toBeCloseTo(land.terrainAt(pose.x, pose.z), 5);
    }
    // A noite inteira no mesmo lugar.
    at(MIDNIGHT + 200).forEach(({ x, z, kind }, i) => kind !== 'fish' && expect([x, z]).toEqual([night[i].x, night[i].z]));
  });

  it('com agulhas por perto, a gaivota dorme no alto delas e voa por cima', () => {
    const needle = { x: 60, z: 60, radius: 6, height: 45, lean: 6, toward: 90 };
    const rocky = { ...SAMPLE, id: 'com-agulha', needles: [needle], animals: [{ kind: 'gull', x: 60, z: 60, radius: 20, count: 5 }] as const };
    const residents = residentsIn(rocky, land, solids);
    const top = needleAt(needle, needle.height);
    for (const { x, y, z } of animalsAt(rocky, MIDNIGHT, 'clock', { residents, terrainAt: land.terrainAt })) {
      expect(y).toBe(45);
      expect(Math.hypot(x - SAMPLE.x - top.x, z - SAMPLE.z - top.z)).toBeLessThan(top.radius);
    }
    for (const { y } of animalsAt(rocky, NOON, 'clock', { residents, terrainAt: land.terrainAt })) expect(y).toBeGreaterThan(50);
  });

  it('morcegos saem da gruta em bando no fim da tarde e voltam antes da noite fechar', () => {
    const outside = (hour: number): number => at(NOON + (hour - 12) * 60).filter(({ kind, hidden }) => kind === 'bat' && !hidden).length;
    expect([12, 17.7, 19.8, 23, 28].map(outside)).toEqual([0, 0, 0, 0, 0]);
    // Não saem todos de uma vez, e no meio da hora deles estão todos fora.
    expect(outside(17.9)).toBeGreaterThan(0);
    expect(outside(17.9)).toBeLessThan(8);
    expect(outside(18.6)).toBe(8);
    const [mouthX, mouthZ] = [SAMPLE.x + 10, SAMPLE.z - 10];
    for (const { kind, x, z, y } of at(NOON + 6.6 * 60)) {
      if (kind !== 'bat') continue;
      expect(Math.hypot(x - mouthX, z - mouthZ)).toBeGreaterThan(4);
      expect(Math.hypot(x - mouthX, z - mouthZ)).toBeLessThan(40);
      expect(y - land.terrainAt(x, z)).toBeGreaterThan(1.5);
    }
  });

  it('a hora imposta pelo painel vale no lugar do relógio', () => {
    for (const { kind, rest } of at(NOON, true)) if (kind !== 'fish' && kind !== 'bat') expect(rest).toBe(1);
    for (const { rest } of at(MIDNIGHT, false)) expect(rest).toBe(0);
  });

  it('grupo sem lugar e bando grande demais são acusados', () => {
    const wrong = { ...SAMPLE, id: 'errada', animals: [{ kind: 'pig', x: -200, z: 0, radius: 10, count: 2 }, { kind: 'gull', x: 0, z: 0, radius: 10, count: 13 }] as const };
    const problems = animalProblems(wrong, { land: landWith([wrong]), solids });
    expect(problems).toEqual([expect.stringContaining('gull: 13'), 'pig: só 0 de 2 têm lugar']);
  });
});
