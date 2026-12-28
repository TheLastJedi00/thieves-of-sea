import { describe, expect, it } from 'vitest';
import { lerp } from '../core/math';
import { HullShape } from './hull-shape';
import { SHIPS } from './index';
import { ShipLayout } from './layout';
import { roomAt, shipNav } from './nav';
import { MAX_COVER_SPANS, rainCover, sheltered } from './rain-cover';

describe.each(SHIPS.map((c) => [c.name, c] as const))('abrigo da chuva: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const nav = shipNav(config, shape, layout);
  const cover = rainCover(config, shape, layout);

  it('cabe no shader e cobre o navio sem vãos', () => {
    expect(cover.length).toBeLessThanOrEqual(MAX_COVER_SPANS);
    for (let i = 1; i < cover.length; i++) expect(cover[i].z0).toBe(cover[i - 1].z1);
  });

  it('abriga todo ponto de todo cômodo, do piso ao teto e de uma parede à outra', () => {
    let points = 0;
    for (const room of layout.rooms) {
      for (let i = 0; i <= 40; i++) {
        // Um fio para dentro das anteparas: o plano delas já pertence ao trecho vizinho.
        const s = lerp(room.from + 1e-6, room.to - 1e-6, i / 40);
        const [floor, ceiling] = [room.floor(s), room.ceiling(s)];
        for (let k = 0; k <= 10; k++) {
          const y = floor + ((ceiling - 0.05 - floor) * k) / 10;
          const half = shape.halfWidthAt(s, y);
          for (const x of [-1, -0.5, 0, 0.5, 1]) {
            expect(sheltered(cover, x * half, y, shape.zAt(s, y)), `${room.id} s=${s} y=${y} x=${x}`).toBe(true);
            points++;
          }
        }
      }
    }
    expect(points).toBeGreaterThan(1000);
  });

  it('abriga todo ponto que o jogo considera dentro de um cômodo', () => {
    const { length, beam, freeboard } = config.hull;
    for (let z = -length / 2; z <= length / 2; z += 0.25) {
      for (let y = -2; y < freeboard + 8; y += 0.25) {
        for (let x = 0; x < beam / 2; x += 0.5) {
          const s = 0.5 - z / length;
          if (x < shape.halfWidthAt(s, y) && roomAt(layout, shape, x, y, z)) expect(sheltered(cover, x, y, z), `(${x}, ${y}, ${z})`).toBe(true);
        }
      }
    }
  });

  it('abriga as varandas', () => {
    const { gallery } = layout;
    if (!gallery) return;
    for (const side of [1, -1]) expect(sheltered(cover, side * (gallery.outer - 0.05), gallery.y1 - 0.05, (gallery.zAft + gallery.zFore) / 2)).toBe(true);
  });

  it('chove no convés e nos castelos, a um palmo do piso', () => {
    let wet = 0;
    for (const floor of nav.floors.filter(({ id }) => id === 'main' || id.startsWith('castle'))) {
      for (let i = 1; i < 40; i++) {
        const z = floor.z0 + ((floor.z1 - floor.z0) * i) / 40;
        const y = floor.height(z) + 0.2;
        // O piso de um castelo sob outro mais alto é um cômodo, que na popa vai até o espelho curvo.
        if (z > shape.length / 2 || roomAt(layout, shape, 0, y, z)) continue;
        expect(sheltered(cover, 0, y, z), `${floor.id} z=${z}`).toBe(false);
        wet++;
      }
    }
    expect(wet).toBeGreaterThan(40);
  });

  it('a chuva é vista das janelas e portas: cai logo do lado de fora', () => {
    const outside = layout.wallOpenings.filter((o) => o.kind === 'window' || (o.kind === 'door' && o.name !== 'hold'));
    expect(outside.length).toBeGreaterThan(1);
    for (const { name, center, normal, kind } of outside) {
      // No poço da sala rebaixada, a chuva é vista acima do convés.
      const y = kind === 'door' ? Math.max(center.y, shape.mainDeckY(0.5 - center.z / shape.length) + 0.2) : center.y;
      const p = { x: center.x + normal.x * 1.3, z: center.z + normal.z * 1.3 };
      expect(sheltered(cover, p.x, y, p.z), name).toBe(false);
    }
  });
});
