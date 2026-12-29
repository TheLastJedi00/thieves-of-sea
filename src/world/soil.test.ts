import { describe, expect, it } from 'vitest';
import type { RegionId } from './map';
import { packHeight, unpackHeight } from './sheet';
import { CINDER_COLORS, CINDER_TONES, cinderNode, shaded, SOIL_KINDS, soilFrom, soilNode } from './soil';

describe('altura guardada', () => {
  it('vai de -60 a 267 m, em passos de 5 mm, e guarda exatos a costa e o fundo', () => {
    for (let height = -60; height <= 267; height += 0.0371) expect(Math.abs(unpackHeight(packHeight(height)) - height)).toBeLessThanOrEqual(0.0025 + 1e-9);
    for (const height of [-60, -40, 0, 2.5, 267]) expect(unpackHeight(packHeight(height))).toBe(height);
    expect(unpackHeight(1) - unpackHeight(0)).toBeCloseTo(0.005, 9);
    expect(new Int16Array([packHeight(-500), packHeight(500)])).toEqual(new Int16Array([-32768, 32767]));
  });
});

describe('nó do solo', () => {
  it('guarda a classe em 3 bits, com até oito por região', () => {
    for (const region of Object.keys(SOIL_KINDS) as RegionId[]) {
      expect(SOIL_KINDS[region].length).toBeLessThanOrEqual(8);
      for (const kind of SOIL_KINDS[region]) {
        for (const level of [0, 0.5, 1]) {
          const node = soilNode(region, kind, level);
          expect(node).toBeLessThan(256);
          expect(soilFrom(region, node).kind).toBe(kind);
        }
      }
    }
    expect(() => soilNode('palms', 'lava')).toThrow();
  });

  it('o calor vai de 0 a 1 em 31 passos, e a sombra não o muda', () => {
    for (let step = 0; step <= 31; step++) expect(soilFrom('embers', soilNode('embers', 'lava', step / 31)).heat).toBe(step / 31);
    const lava = soilNode('embers', 'lava', 0.2);
    expect(shaded('embers', lava, 1)).toBe(lava);
  });

  it('a cinza guarda uma de quatro cores e o tom, e a sombra não os muda', () => {
    const nodes = new Set<number>();
    for (const color of CINDER_COLORS) {
      for (let tone = CINDER_TONES.darkest; tone <= CINDER_TONES.lightest; tone++) {
        const node = cinderNode(color, tone);
        nodes.add(node);
        expect(soilFrom('embers', node)).toEqual({ kind: 'cinder', heat: 0 });
        expect(CINDER_COLORS[(node >> 3) & 3]).toBe(color);
        // A mesma conta do shader do terreno.
        expect(((node & 7) ^ 4) - 4).toBe(tone);
        expect(shaded('embers', node, 1)).toBe(node);
      }
    }
    expect(nodes.size).toBe(32);
    expect(cinderNode('ash')).toBe(soilNode('embers', 'cinder'));
    expect(cinderNode('ash', 9)).toBe(cinderNode('ash', CINDER_TONES.lightest));
  });

  it('a sombra escurece sem mudar a classe, e fica a mais forte', () => {
    const dark = shaded('palms', soilNode('palms', 'grass'), 0.8);
    expect(dark).toBe(soilNode('palms', 'grass', 0.8));
    expect(shaded('palms', dark, 0.3)).toBe(dark);
    expect(soilFrom('palms', dark)).toEqual({ kind: 'grass', heat: 0 });
  });
});
