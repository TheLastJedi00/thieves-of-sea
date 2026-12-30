import { BackSide, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { LIVE_SEA, seaWeather } from '../sea/sea-state';
import { Ocean } from './ocean';
import { createUndersideMaterial } from './underside-material';
import { VERTEX_NORMAL } from './water-material';

const compile = () => {
  const { vertexShader, fragmentShader } = ShaderLib.basic;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  (createUndersideMaterial({}).onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
  return shader;
};

describe('superfície por baixo', () => {
  it('usa as mesmas ondas de cima e passa pela névoa', () => {
    const { vertexShader, fragmentShader } = compile();
    expect(vertexShader).toContain(VERTEX_NORMAL);
    expect(fragmentShader).toContain('atmosphereFogged(gl_FragColor.rgb, vAtmosphereRay)');
    expect(createUndersideMaterial({}).side).toBe(BackSide);
  });

  it('troca de lado sem outra malha: continua um draw call', () => {
    const ocean = new Ocean();
    ocean.update(LIVE_SEA, 31_000_000, { x: 0, z: 0 });
    const { material: above, geometry } = ocean;
    const air = atmosphereAt(shownDay(steadyHour('noon'), 0), seaWeather(LIVE_SEA, 31_000_000, 0, 0).mix);
    ocean.seeFromBelow(air);
    expect(ocean.material).not.toBe(above);
    expect(ocean.material.side).toBe(BackSide);
    expect(ocean.geometry).toBe(geometry);
    expect(ocean.children).toHaveLength(0);
    ocean.seeFromBelow(null);
    expect(ocean.material).toBe(above);
  });
});
