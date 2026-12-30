import { describe, expect, it } from 'vitest';
import { coastDistance } from './coast';
import { ISLANDS } from './islands';
import { landOf, terrainAt } from './land';
import { SAMPLE } from './sample-island';
import { clearanceAt, depthAt, shoreDistance, SHORE_REACH, shoreOf } from './shore';
import { heightAt, reliefOf } from './terrain';

const sample = reliefOf([SAMPLE]);
const shore = shoreOf([SAMPLE], sample, landOf(sample));

describe('profundidade', () => {
  it('é a da malha desenhada: positiva na água, negativa em terra e 40 m em mar aberto', () => {
    expect(depthAt(0, 4900)).toBe(40);
    for (const { x, z, radius } of ISLANDS) {
      for (let dx = -radius - 40; dx <= radius + 40; dx += 31) expect(depthAt(x + dx, z + 7)).toBeCloseTo(-terrainAt(x + dx, z + 7), 9);
    }
    expect(shore.depthAt(SAMPLE.x + 20, SAMPLE.z - 85)).toBeLessThan(-25);
    expect(shore.depthAt(SAMPLE.x - 110, SAMPLE.z - 40)).toBeCloseTo(5, 1);
  });
});

describe('distância à costa', () => {
  it('é a do contorno, com sinal trocado e limite de 32 m, onde não há lagoa', () => {
    for (const { x, z, radius, coast, islets = [], forms, channels } of ISLANDS) {
      if (channels || forms.some(({ height }) => height < 0)) continue;
      for (let dx = -radius - 50; dx <= radius + 50; dx += 17) {
        for (let dz = -radius - 50; dz <= radius + 50; dz += 17) {
          const own = Math.min(SHORE_REACH, Math.max(-SHORE_REACH, -Math.max(...[coast, ...islets.map((islet) => islet.coast)].map((line) => coastDistance(line, dx, dz)))));
          expect(shoreDistance(x + dx, z + dz)).toBeCloseTo(own, 9);
        }
      }
    }
    expect(shoreDistance(0, 4900)).toBe(SHORE_REACH);
  });

  it('tem o sinal da água, também nas lagoas', () => {
    for (const { name, x, z, radius, needles = [] } of ISLANDS) {
      for (let dx = -radius; dx <= radius; dx += 7) {
        for (let dz = -radius; dz <= radius; dz += 7) {
          // Agulha de pé na água não tem beira: para o casco, é um obstáculo.
          if (needles.some((needle) => Math.hypot(dx - needle.x, dz - needle.z) < needle.radius)) continue;
          const height = heightAt(x + dx, z + dz);
          // A margem de uma lagoa é um polígono: perto dela, o sinal pode errar por centímetros.
          if (Math.abs(height) > 0.1) expect(Math.sign(shoreDistance(x + dx, z + dz)), `${name}, em ${dx}, ${dz}`).toBe(-Math.sign(height));
        }
      }
    }
  });

  it('cresce da margem ao meio da lagoa, e não salta', () => {
    const at = (dx: number) => shore.shoreDistance(SAMPLE.x + dx, SAMPLE.z - 40);
    expect(at(-110)).toBeGreaterThan(8);
    for (let dx = -178; dx < -20; dx += 0.5) expect(Math.abs(at(dx + 0.5) - at(dx))).toBeLessThanOrEqual(0.5 + 1e-9);
  });
});

describe('distância livre', () => {
  it('nunca passa da distância à costa mais próxima, e fora dela há água para os cascos menores', () => {
    for (let x = -5200; x <= 5200; x += 173) {
      for (let z = -5200; z <= 5200; z += 191) {
        const free = clearanceAt(x, z);
        const coast = Math.min(...ISLANDS.map((island) => -coastDistance(island.coast, x - island.x, z - island.z)));
        expect(free).toBeLessThanOrEqual(Math.max(0, coast));
        if (free === 0) continue;
        for (let i = 0; i < 8; i++) expect(depthAt(x + free * Math.sin(i), z + free * Math.cos(i))).toBeGreaterThanOrEqual(2.99);
      }
    }
  });

  it('é grande em mar aberto e zero sobre as ilhas', () => {
    expect(clearanceAt(0, 4900)).toBeGreaterThan(300);
    for (const { x, z } of ISLANDS) expect(clearanceAt(x, z)).toBe(0);
  });
});
