import { describe, expect, it } from 'vitest';
import { wallDistance, massifsOf } from './cliffs';
import { landWith } from './land';
import { CRAG_ISLE } from './sample-crags';
import { SAMPLE } from './sample-island';

describe('solos dos Rochedos', () => {
  const land = landWith([CRAG_ISLE]);
  const kindAt = (dx: number, dz: number) => land.soilAt(CRAG_ISLE.x + dx, CRAG_ISLE.z + dz).kind;

  it('o alto é de urze e laje, a beira do platô é laje, e a praia continua de areia', () => {
    const high = massifsOf(CRAG_ISLE)[0].masses[1];
    const found = new Set<string>();
    for (let dx = -40; dx <= 60; dx += 2) {
      for (let dz = -110; dz <= 25; dz += 2) {
        const inside = wallDistance(high, dx, dz);
        if (inside > 14) found.add(kindAt(dx, dz));
        // A beirada cobre os primeiros 6 m: dali em diante, nada de rocha íngreme.
        else if (inside >= 6 && inside < 7) expect(kindAt(dx, dz), `${dx}, ${dz}`).toBe('slab');
      }
    }
    expect([...found].sort()).toEqual(['heath', 'slab']);
    expect(kindAt(-10, 77)).toBe('sand');
    expect(kindAt(0, 45)).toBe('grass');
  });

  it('as outras regiões não têm as classes deles', () => {
    const palms = landWith([SAMPLE]);
    for (let dx = -170; dx <= 170; dx += 9) for (let dz = -170; dz <= 170; dz += 9) expect(['cliff', 'slab', 'heath']).not.toContain(palms.soilAt(SAMPLE.x + dx, SAMPLE.z + dz).kind);
  });
});
