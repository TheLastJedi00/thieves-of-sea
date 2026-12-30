import { describe, expect, it } from 'vitest';
import { smoothstep } from '../core/math';
import { steadySea } from '../sea/sea-state';
import { SEA_STATES, WAVES, seaMoment, surfaceAt, swellFor, TRAINS, shoal } from '../sea/waves';
import { climateAt } from '../climate/climate';
import { focusOf, FOCUS_SHIFT } from './focus';
import { CENTER_STEP, createOceanGrid, waveReach } from './ocean-grid';

const SHIP = { x: 2600, y: 0, z: 3900 };
const away = (d: number, heading: number, y = 0) => ({ x: SHIP.x + d * Math.sin(heading), y, z: SHIP.z - d * Math.cos(heading) });
const gapOf = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('centro do mar e das sombras', () => {
  it('é o navio perto dele e quem nada longe dele', () => {
    for (const d of [0, 10, FOCUS_SHIFT[0]]) expect(focusOf(SHIP, away(d, 1))).toEqual(SHIP);
    for (const d of [FOCUS_SHIFT[1], 100, 4000]) expect(gapOf(focusOf(SHIP, away(d, 2, -5)), away(d, 2))).toBeLessThan(1e-6);
    expect(focusOf(SHIP, away(100, 2, -5)).y).toBe(-5);
  });

  it('passa de um a outro sem saltos: um passo do jogador nunca o move mais que três', () => {
    let last = focusOf(SHIP, away(0, 0.7));
    for (let d = 0.05; d < 90; d += 0.05) {
      const now = focusOf(SHIP, away(d, 0.7));
      expect(gapOf(now, last)).toBeLessThan(0.15);
      // Sempre entre os dois.
      expect(gapOf(now, SHIP)).toBeLessThanOrEqual(d + 1e-9);
      last = now;
    }
  });
});

/** Altura da água como a placa de vídeo a desenha em `player`: os vértices da malha, com as ondas que o foco deixa, e a face sob ele. */
function drawnHeight(seaId: (typeof SEA_STATES)[number]['id'], t: number, focus: { x: number; z: number }, player: { x: number; z: number }): number {
  const [cx, cz] = [focus.x, focus.z].map((v) => Math.round(v / CENTER_STEP) * CENTER_STEP);
  const sea = seaMoment(steadySea(seaId), t, { originX: cx, originZ: cz });
  const vertex = (x: number, z: number): [number, number, number] => {
    const { heading, mix } = climateAt(sea.nodes, x, z);
    const { trains, amplitudes } = swellFor(heading, mix);
    shoal({ trains, amplitudes }, sea.depthAt(cx + x, cz + z));
    const distance = Math.hypot(x - (focus.x - cx), z - (focus.z - cz));
    const p: [number, number, number] = [x, 0, z];
    trains.forEach((n, i) => {
      const { length, k } = WAVES[i >> 1];
      const reach = waveReach(length);
      const amplitude = amplitudes[i] * (1 - smoothstep(0.75 * reach, reach, distance));
      const { dirX, dirZ } = TRAINS[n];
      const f = k * (x * dirX + z * dirZ) + sea.phases[n];
      p[0] -= dirX * amplitude * Math.sin(f);
      p[1] += amplitude * Math.cos(f);
      p[2] -= dirZ * amplitude * Math.sin(f);
    });
    return p;
  };
  const [px, pz] = [player.x - cx, player.z - cz];
  const { positions, index } = GRID;
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]];
    // Nenhuma onda puxa a água mais de 8 m.
    if (corners.every((v) => Math.abs(positions[3 * v] - px) > 8 + CENTER_STEP) || corners.every((v) => Math.abs(positions[3 * v + 2] - pz) > 8 + CENTER_STEP)) continue;
    const [a, b, c] = corners.map((v) => vertex(positions[3 * v], positions[3 * v + 2]));
    const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    const u = ((b[2] - c[2]) * (px - c[0]) + (c[0] - b[0]) * (pz - c[2])) / det;
    const v = ((c[2] - a[2]) * (px - c[0]) + (a[0] - c[0]) * (pz - c[2])) / det;
    if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) return u * a[1] + v * b[1] + (1 - u - v) * c[1];
  }
  throw new Error('Fora da malha');
}
const { geometry } = createOceanGrid();
const GRID = { positions: geometry.getAttribute('position').array, index: geometry.index!.array };

describe('onda desenhada junto do nadador', () => {
  const errorAt = (id: (typeof SEA_STATES)[number]['id'], d: number): number => {
    let worst = 0;
    for (let i = 0; i < 6; i++) {
      const [player, t] = [away(d, i * 1.1), 31_000_000 + 3.7 * i];
      const { height } = surfaceAt(seaMoment(steadySea(id), t, { originX: player.x, originZ: player.z }), 0, 0);
      worst = Math.max(worst, Math.abs(drawnHeight(id, t, focusOf(SHIP, player), player) - height));
    }
    return worst;
  };

  it.each(SEA_STATES.map(({ id }) => id))('%s: a mesma da conta', (id) => {
    for (const d of [0, 5, 10, 14, 18, 22, 26, 30, 35, 40, 50, 100, 400]) expect(errorAt(id, d), `a ${d} m`).toBeLessThan(0.03);
  });
});
