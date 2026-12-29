import { ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { velocityTo } from '../sea/wind';
import { WATER_PERIOD, createWaterMaterial, createWaterUniforms, updateWaterUniforms } from './water-material';

const MIX = { coast: 1, open: 0, storm: 0 };
/** O menor caminho entre dois valores que dão a volta em `WATER_PERIOD`. */
const gap = (a: number, b: number): number => b - a - WATER_PERIOD * Math.round((b - a) / WATER_PERIOD);

describe('marolas', () => {
  it('andam com o vento e não saltam quando ele gira', () => {
    const uniforms = createWaterUniforms();
    const dt = 1 / 60;
    for (let i = 0; i < 2000; i++) {
      const heading = i / 50;
      const [ax, az, bx, bz] = uniforms.waterDrift.value.toArray();
      updateWaterUniforms(uniforms, { heading, mix: MIX, ash: 0 }, dt, 0, 0);
      const now = uniforms.waterDrift.value;
      const { x, z } = velocityTo(heading, 1);
      for (const [dx, dz] of [[gap(ax, now.x), gap(az, now.y)], [gap(bx, now.z), gap(bz, now.w)]]) {
        const speed = Math.hypot(dx, dz) / dt;
        expect(speed).toBeGreaterThan(0.4);
        expect(speed).toBeLessThan(0.6);
        expect((dx * x + dz * z) / dt).toBeGreaterThan(0.9 * speed);
      }
    }
  });

  it('o desenho vai para onde a deriva vai: a leitura recua o que ela andou', () => {
    const { vertexShader, fragmentShader } = ShaderLib.lambert;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    (createWaterMaterial({}).onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader).toContain('meters * scale - floor(drift * density)');
  });
});
