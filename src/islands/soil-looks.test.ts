import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { islandLayer } from '../textures/island-textures';
import { CINDER_COLORS } from '../world/soil';
import { CINDER_CODE, CINDER_LOOKS, CINDER_START, KINDS_PER_REGION, LAVA_CODE, REGION_LOOKS, SAND_CODE, soilLooks } from './soil-looks';

describe('solos das Brasas', () => {
  const looks = soilLooks();

  it('cada classe da região tem a própria superfície', () => {
    expect(looks[LAVA_CODE - 1].w).toBe(islandLayer('basalt'));
    expect(looks[CINDER_CODE].w).toBe(islandLayer('cinder'));
    expect(REGION_LOOKS.embers.soils.sand!.surface).toBe('sand');
  });

  it('as quatro cores da cinza são distintas, na mesma superfície, e nenhuma passa por areia', () => {
    expect(looks.length).toBe(CINDER_START + CINDER_COLORS.length);
    const lab = CINDER_COLORS.map((name, i) => {
      const { x, y, z, w } = looks[CINDER_START + i];
      expect(w, name).toBe(islandLayer('cinder'));
      expect((CINDER_START + i) % KINDS_PER_REGION, name).not.toBe(SAND_CODE);
      const color = new Color(x, y, z);
      expect(`#${color.getHexString()}`, name).toBe(CINDER_LOOKS[name]);
      const { r, g, b } = color.convertLinearToSRGB();
      return [r, g, b];
    });
    for (const [i, a] of lab.entries()) for (const b of lab.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(0.25);
  });
});
