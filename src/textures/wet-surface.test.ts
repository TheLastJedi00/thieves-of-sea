import { MeshLambertMaterial, ShaderLib, Texture, UniformsUtils, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY, type QualityLevel } from '../atmosphere/quality';
import { createShipMaterials } from '../ships/ship-materials';
import { ShipLamps } from '../ships/lamps';
import { createSurfaceMaterial } from './surface-material';
import { createWetUniforms } from './wet-surface';

const compiled = (material: MeshLambertMaterial): WebGLProgramParametersWithUniforms => {
  const { vertexShader, fragmentShader, uniforms } = ShaderLib.lambert;
  const shader = { vertexShader, fragmentShader, uniforms: UniformsUtils.clone(uniforms) } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, null as unknown as WebGLRenderer);
  return shader;
};

describe('superfície molhada', () => {
  const wet = createWetUniforms(18, 6, 2);
  const ship = createShipMaterials(new Texture(), new ShipLamps([]).uniforms, wet);

  it('vale no casco e nas peças móveis, e não no pano nem no vidro', () => {
    for (const name of ['hull', 'moving'] as const) expect(compiled(ship[name] as MeshLambertMaterial).uniforms.wetShares, name).toBe(wet.wetShares);
    for (const name of ['sails', 'glass'] as const) expect(compiled(ship[name] as MeshLambertMaterial).fragmentShader, name).not.toContain('wetShown');
  });

  it('o que não é navio nem paga por ela: outro programa, sem uma linha a mais', () => {
    const dry = createSurfaceMaterial();
    expect(compiled(dry).fragmentShader).not.toContain('wet');
    expect(dry.customProgramCacheKey()).not.toBe((ship.hull as MeshLambertMaterial).customProgramCacheKey());
  });

  it('a cor escurece antes das luzes, e o brilho vem depois delas', () => {
    const source = compiled(ship.hull as MeshLambertMaterial).fragmentShader;
    const at = (text: string) => source.indexOf(text);
    expect(at('varying vec3 vShipPosition')).toBeLessThan(at('float wetAt('));
    expect(at('float wetShown')).toBeLessThan(at('#include <lights_fragment_begin>'));
    expect(at('float reached')).toBeGreaterThan(at('#include <lights_fragment_end>'));
    expect(at('float reached')).toBeLessThan(at('vec3 outgoingLight'));
  });

  it('pesa mais quanto mais alto o nível, e no Baixo só escurece', () => {
    const looks = (['low', 'medium', 'high'] as QualityLevel[]).map((id) => QUALITY[id].wet);
    expect(looks[0]).toMatchObject({ sun: 0, sky: 0 });
    for (const key of ['dark', 'sun'] as const) expect(looks[0][key] < looks[1][key] && looks[1][key] < looks[2][key]).toBe(true);
    expect(looks[2].dark).toBeLessThan(0.5);
  });
});
