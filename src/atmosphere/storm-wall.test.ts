import { describe, expect, it } from 'vitest';
import type { Storm } from '../climate/storms';
import { STORM_DEPTH_GLSL } from '../lighting/atmosphere-glsl';
import { coverAlong, stormChord, stormDepth, wallsInSight, WALL_HEIGHT, type Wall } from './storm-wall';

const R = 1000;
type Vec = { x: number; y: number; z: number };
const unit = (x: number, y: number, z: number): Vec => {
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
};
/** Centro a `x`, `z` metros do olho. */
const at = (x: number, z: number) => ({ x: x / R, y: z / R });
const depthOf = (storm: { x: number; y: number }, dir: Vec, distance: number, eyeY = 5): number => {
  const span = stormChord(storm, dir, distance / R, (WALL_HEIGHT - eyeY) / R);
  return stormDepth(storm, dir, span.x, span.y);
};
/** A mesma conta, somando passo a passo a nuvem ao longo do olhar. */
function marched(storm: { x: number; y: number }, dir: Vec, distance: number, eyeY = 5): number {
  const STEP = 1;
  let sum = 0;
  for (let s = STEP / 2; s < Math.min(distance, 9000); s += STEP) {
    if (eyeY + dir.y * s > WALL_HEIGHT) break;
    sum += Math.max(0, 1 - ((dir.x * s) / R - storm.x) ** 2 - ((dir.z * s) / R - storm.y) ** 2) * (STEP / R);
  }
  return sum;
}
const storm = (id: number, x: number, z: number, strength = 1): Storm => ({ id, x, z, radius: R, strength, heading: 0, speed: 3.7 });

describe('trecho do olhar dentro da tempestade', () => {
  const north = unit(0, 0, -1);

  it('de fora, começa na beira e termina do outro lado', () => {
    const span = stormChord(at(0, -3000), north, 99, 1);
    expect(span.x).toBeCloseTo(2);
    expect(span.y).toBeCloseTo(4);
    expect(depthOf(at(0, -3000), north, 1e5)).toBeCloseTo(4 / 3);
  });

  it('de dentro, começa no olho', () => {
    const span = stormChord(at(0, 0), north, 99, 1);
    expect(span.x).toBe(0);
    expect(span.y).toBeCloseTo(1);
    expect(depthOf(at(0, 0), north, 1e5)).toBeCloseTo(2 / 3);
  });

  it('de raspão, nasce do zero; ao lado, atrás ou antes dela, não há nada', () => {
    expect(depthOf(at(1000, -3000), north, 1e5)).toBe(0);
    expect(depthOf(at(1200, -3000), north, 1e5)).toBe(0);
    expect(depthOf(at(0, 3000), north, 1e5)).toBe(0);
    expect(depthOf(at(0, -3000), north, 1900)).toBe(0);
    const [thin, thinner] = [990, 999].map((x) => depthOf(at(x, -3000), north, 1e5));
    expect(thinner).toBeGreaterThan(0);
    expect(thin).toBeGreaterThan(thinner);
    expect(thin).toBeLessThan(0.01);
  });

  it('o olhar que sobe sai pelo alto dela, e o que passa por cima não a encontra', () => {
    expect(depthOf(at(0, -3000), unit(0, 0.2, -1), 1e5)).toBeLessThan(depthOf(at(0, -3000), unit(0, 0.1, -1), 1e5));
    expect(depthOf(at(0, -3000), unit(0, 0.4, -1), 1e5)).toBe(0);
    // A pino, o caminho é a altura inteira.
    expect(depthOf(at(0, 0), unit(0, 1, 0), 1e5, 0)).toBeCloseTo(WALL_HEIGHT / R);
  });

  it('dá o mesmo que somar a nuvem passo a passo', () => {
    for (const center of [at(0, -3000), at(700, -2500), at(-300, -900), at(200, 400), at(0, 0)]) {
      for (const dir of [north, unit(0.2, 0.05, -1), unit(-0.1, 0.3, -1), unit(0.4, -0.01, -0.8), unit(0.01, 1, 0.02)]) {
        for (const distance of [150, 2600, 1e5]) expect(depthOf(center, dir, distance)).toBeCloseTo(marched(center, dir, distance), 2);
      }
    }
  });

  it('cresce sem salto conforme o olho atravessa a beira', () => {
    let last = 0;
    for (let x = 1100; x > 400; x -= 5) {
      const depth = depthOf(at(0, -x), unit(1, 0, 0), 1e5);
      expect(Math.abs(depth - last)).toBeLessThan(0.02);
      last = depth;
    }
    expect(last).toBeGreaterThan(0.3);
  });

  it('o GLSL faz a mesma conta', () => {
    // As funções só usam somas, produtos e min/max: o texto delas também é JavaScript.
    const source = STORM_DEPTH_GLSL.replace(/\/\/.*|\/\*[^]*?\*\//g, '')
      .replace(/^(?:float|vec2) (\w+)\(([^)]*)\)/gm, (_, name: string, args: string) => `function ${name}(${args.replace(/\b(?:float|vec\d) /g, '')})`)
      .replace(/\b(?:float|vec2) (\w+) =/g, 'const $1 =');
    const names = ['stormChord', 'stormDepth'];
    const { min, max, sqrt } = Math;
    const shader = new Function('min', 'max', 'sqrt', 'clamp', 'vec2', `${source}\nreturn { ${names.join(', ')} };`)(min, max, sqrt, (v: number, a: number, b: number) => min(max(v, a), b), (x: number, y: number) => ({ x, y }));
    for (const center of [at(0, -3000), at(700, -2500), at(-300, -900), at(0, 0)]) {
      for (const dir of [north, unit(0.2, 0.05, -1), unit(0.4, -0.01, -0.8), unit(0, 1, 0)]) {
        const [ours, theirs] = [stormChord(center, dir, 3, 0.69), shader.stormChord(center, dir, 3, 0.69)];
        expect(theirs).toEqual(ours);
        expect(shader.stormDepth(center, dir, theirs.x, theirs.y)).toBe(stormDepth(center, dir, ours.x, ours.y));
      }
    }
  });
});

describe('tempestades desenhadas', () => {
  const see = (storms: Storm[], share = 1) => wallsInSight(storms, 0, 0, share);
  const placed = (walls: readonly Wall[]) => walls.map(({ x, y }) => [x, y]);

  it('são as duas mais próximas, da mais longe à mais perto', () => {
    expect(placed(see([storm(1, 0, -2400), storm(2, 0, -1500), storm(3, 2000, 0)]))).toEqual([[2, 0], [0, -1.5]]);
    expect(see([])).toEqual([]);
  });

  it('além de 2,5 km do centro, sem força ou com um mar imposto, nenhuma', () => {
    expect(see([storm(1, 0, -2500)])).toEqual([]);
    expect(see([storm(1, 0, -2499)])[0].density).toBeLessThan(0.01);
    expect(see([storm(1, 0, -2300)])[0].density).toBe(see([storm(1, 0, -1500)])[0].density);
    expect(see([storm(1, 0, -2000, 0)])).toEqual([]);
    expect(see([storm(1, 0, -2000)], 0)).toEqual([]);
  });

  it('a troca da segunda pela terceira não se vê', () => {
    const density = (d: number) => see([storm(1, 0, -500), storm(2, 0, -1500), storm(3, 0, d)])[0].density;
    expect(density(1500.1)).toBeLessThan(0.01);
    expect(density(1499.9)).toBeLessThan(0.01);
    expect(density(2100)).toBe(see([storm(1, 0, -1500)])[0].density);
  });

  it('o paredão tapa o que está atrás dele, e não o que está ao lado', () => {
    const walls = see([storm(1, 0, -2200)]);
    expect(coverAlong(walls, unit(0, 0.05, -1), 0.695)).toBeGreaterThan(0.95);
    expect(coverAlong(walls, unit(1, 0.05, -1), 0.695)).toBe(0);
  });
});
